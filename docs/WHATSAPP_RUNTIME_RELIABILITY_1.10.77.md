# WhatsApp Runtime Reliability & Self-Recovery — Ocha v1.10.77

Date: 2026-12-06

## Incident evidence and scope

The operator VPS showed periodic rental maintenance logs while command and AI replies had stopped. The process was still executing JavaScript timers until the operator sent `Ctrl+C` and Ocha logged `signal: SIGINT`. The model-catalog worker status file later reported `HEALTHY` for PID `14902`, but `/proc/14902` no longer existed and the host uptime was about two minutes. The recorded worker heartbeat was from the previous day. This is stale persisted metadata, not evidence that the worker remained alive. The PM2 process list was empty and systemd was not PID 1. The file `data/ai-model-catalog-worker.json` belongs to the detached AI Model Catalog Worker, not NADI. The `nadi-status-poll` entries in `whatsapp-traffic.jsonl` are Ocha-side background task records; they do not prove that the Python NADI process survived after Ocha shutdown.

This release addresses observable gaps and adds bounded recovery. It does not claim to diagnose the exact prior WhatsApp disconnect code; the original `connection.update` log for that interval was not supplied.

## WhatsApp socket liveness watchdog

- `src/core/whatsapp-runtime-policy.js` classifies transport facts exposed by the pinned Baileys socket.
- `src/index.js` records socket generation, connection-state age, transport readiness, last inbound timestamp, reconnect state, intervention state, and sanitized last disconnect code. No message body, JID, credentials or provider token is persisted.
- The watchdog runs every 15 seconds. A stuck `connecting` state is recoverable after 75 seconds; an application-level `open` state with a non-open native WebSocket is recoverable after 20 seconds; a closed/closing transport still attached to the active socket is recoverable after a five-second grace.
- If no active socket, start attempt, reconnect timer or recovery is present for ten seconds, a bounded reconnect is scheduled.
- A watchdog-initiated socket close must be confirmed through Baileys' close event. If close cannot be confirmed within the bounded socket-end operation, Ocha fails closed and marks Owner intervention rather than opening a second potentially concurrent socket.
- No inbound messages is not a failure signal: a quiet chat can be healthy. Missing transport facts are `UNVERIFIABLE` and do not trigger an automatic socket termination.
- Terminal 401/403/411/440/500 policies remain in force. Owner intervention is recorded and watchdog does not bypass them. The existing explicit-401-only bounded auth quarantine and 405 live-revision recovery remain unchanged. Credentials are never deleted by this watchdog.

## Runtime status and diagnosis

- Runtime heartbeat is written every 10 seconds to `data/runtime/whatsapp-runtime.json`; atomic write and file mode `0600` are used. It includes event-loop delay mean/p95/max (milliseconds) from Node `monitorEventLoopDelay`, allowing operators to distinguish transport state from a heavily delayed event loop. This metric is observational and does not trigger a restart by itself.
- A reader verifies `/proc` process identity (PID, start ticks and command fingerprint) and a heartbeat age of at most 45 seconds before accepting a live status.
- Derived states include `PROCESS_STOPPED`, `PROCESS_HEARTBEAT_STALE`, `INTERVENTION_REQUIRED`, `SOCKET_OPEN`, `RECONNECTING` and `PROCESS_RUNNING_SOCKET_NOT_OPEN`. Persisted text `HEALTHY` is never treated as live proof on its own.
- `npm run runtime:status` prints the live WhatsApp process/socket projection and model-catalog worker health.
- `npm run wa:diagnose` explicitly separates host preflight from live runtime. A clean configuration/session preflight while Ocha is stopped is no longer summarized as the bot being online. The diagnostic is read-only for WhatsApp auth files.

## Model-catalog worker stale-state correction

`src/ai/model-catalog-worker-manager.js` and `src/ai/model-catalog.js` derive an effective lifecycle from process identity and heartbeat: `STALE_PROCESS_GONE`, `STALE_HEARTBEAT`, `DEGRADED`, `HEALTHY`, or `NOT_STARTED`. The old JSON record is retained for forensic context; its raw `lifecycle` field is exposed separately as `recordedLifecycle`. When Ocha starts, the existing worker manager can create a replacement only after checking the previous worker's verified identity.

## NADI parent lifecycle

For the local Linux sidecar only, `src/runtime/consciousness-runtime.js` now launches the independent AC CLI through `scripts/nadi-parent-guard.py`. The wrapper verifies the expected Ocha PID/start ticks and arms `prctl(PR_SET_PDEATHSIG, SIGTERM)` before executing the AC CLI. A parent-exit race is checked immediately after arming. The Python AC package, algorithms and NADI HTTP API v1 are not modified. A remotely configured NADI service is outside this process-parent guarantee. Non-Linux hosts retain the existing behavior and must not be reported as having the Linux parent-death guarantee.

## Process supervision

- `ecosystem.config.cjs` declares exactly one PM2 fork-mode Ocha instance with `watch: false`, `autorestart: true`, restart backoff and bounded restart attempts. One instance is required by Ocha's single-instance lock and WhatsApp auth directory.
- `scripts/pm2-start.sh` and `npm run start:supervised` run preflight, verify the private runtime, start/reload the named PM2 process, save its process list and display status.
- `pm2 save` persists the list, but does not itself start the PM2 daemon after a host reboot. The hosting provider must invoke `sh /root/ocha-lidya-bot/scripts/pm2-start.sh` from its startup hook. On hosts without systemd, do not assume `pm2 startup` or `systemctl` is available; use the provider's supported init/startup mechanism.
- Do not run `npm start` and PM2 simultaneously. Stop the manual terminal process first, then use only the supervised process.
- A clean PM2 state in the source-only build environment is not evidence of production activation.

## Tests and status

- WhatsApp policy: healthy idle socket, stuck connecting, open/transport mismatch, closed socket, unverifiable transport and missing-socket gates.
- Runtime status: verified live identity, dead PID, stale heartbeat and explicit intervention state.
- NADI parent guard: Linux integration test verifies the wrapper exits after its owning parent process exits.
- Existing connection/auth policy remains covered by `test/connection-policy.test.js`.

Source status: `IMPLEMENTED` / `TESTED` in the release workspace. VPS installation, PM2 host startup hook, live WhatsApp socket, host-reboot recovery and real NADI sidecar behavior remain `NOT_VERIFIED` until applied and observed on the operator host.


## Watchdog close confirmation regression fix

Baileys `sock.end()` is event-driven and its return value is not treated as a Promise for socket closure. Before asking Baileys to end an unhealthy socket, the watchdog registers a temporary `connection.update` listener and waits up to five seconds for the actual `close` event. If the event is observed, the existing close handler owns detachment and reconnect policy. If it is not observed, the runtime enters Owner intervention and does not create a second socket. Regression tests cover both an `undefined` return from `sock.end()` followed by `close`, and a missing close event.


## Watchdog closed-state precedence correction — candidate v1.10.78

A regression review found that the policy previously evaluated a stale application-level `connecting` state before explicit native WebSocket `closing/closed` flags. In that mismatch, the transport could wait for the 75-second CONNECTING timeout instead of the intended five-second closed-transport grace. The policy now prioritizes native `isClosing`/`isClosed` evidence, then evaluates CONNECTING and OPEN-state mismatch. It still requires the close-event confirmation before a replacement socket is created.

The disconnect-status projection now retains the existing sanitized Baileys diagnostic fields (`disconnectReason`, `location`, `errorName`, and `payloadMessage`) in addition to the status code and bounded message. Null status codes remain null rather than being coerced to zero. These fields do not include credentials, JIDs or message bodies.

Focused regression validation on the source snapshot: `node --test test/whatsapp-runtime-policy.test.js test/whatsapp-runtime-status.test.js test/whatsapp-auth-recovery.test.js test/connection-policy.test.js` — 34 tests expected after this candidate patch. Live VPS transport, PM2 and WhatsApp account state remain NOT_VERIFIED.


## Rental scheduler observability correction — candidate v1.10.81

The existing rental maintenance scheduler now projects the same in-process WhatsApp runtime snapshot into its completion log. This distinguishes `process.status=RUNNING` from `whatsapp.botStatus=ACTIVE|CONNECTING|INACTIVE|DEGRADED|UNKNOWN`. `ACTIVE` requires application `open`, a present active socket and native WebSocket `OPEN`. No inbound-message threshold is used. The scheduler still performs local rental reconciliation offline, but sends no rental reminder and performs no membership mutation until the transport is verified active. Membership queue size and explicit skip reason are included in the log. The existing Owner `.rentals status` view exposes the same last-cycle projection. No new command, alias, provider, serializer or database schema is added. Focused candidate tests: 10/10 pass; production behavior remains `NOT_VERIFIED`. See [`RENTAL_RUNTIME_OBSERVABILITY_1.10.81_CANDIDATE.md`](RENTAL_RUNTIME_OBSERVABILITY_1.10.81_CANDIDATE.md).
