# WhatsApp Traffic Governance and Runtime Observability — Ocha v1.10.69

## Status and intent

This release adds local outbound governance and operational visibility. It is designed to reduce accidental duplicate/burst traffic, expose background work, and stop outbound activity when a provider returns a restriction signal. It does **not** disguise automation, rotate identities, change protocol fingerprints, evade WhatsApp enforcement, or guarantee that an account will not be restricted.

The uploaded source baseline is Ocha v1.10.68. This is a source-level implementation and test result. A live WhatsApp session, account quality state, or VPS deployment has not been verified by this package build.

## Implemented components

| Component ID | Source                                                                                                                                                                                                                                                                   | Responsibility                                                                                                                      | Status                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| WTG-001      | `src/core/whatsapp-traffic-guard.js`                                                                                                                                                                                                                                     | Socket outbound gate, dedupe, rate counters, pause/circuit persistence, redacted audit, fetch observer, task monitor                | TESTED                  |
| WTG-002      | `src/config.js`                                                                                                                                                                                                                                                          | Schema v40 policy defaults, migration and range validation                                                                          | TESTED                  |
| WTG-003      | `src/index.js`                                                                                                                                                                                                                                                           | Install guard/fetch observer at boot; wrap Baileys socket; persist pause on terminal/auth-like disconnects; flush audit on shutdown | TESTED (static/focused) |
| WTG-004      | `src/core/plugin-execution.js`                                                                                                                                                                                                                                           | Attribute outbound commands to plugin, command, owner and inbound context                                                           | TESTED (focused)        |
| WTG-005      | `src/plugins/owner/guard.js`                                                                                                                                                                                                                                             | Owner-only `.guard traffic` control and combined WhatsApp/NADI/worker telemetry                                                     | TESTED (import/syntax)  |
| WTG-006      | `src/plugins/general/broadcast.js`                                                                                                                                                                                                                                       | Fail-closed broadcast until recipient opt-in registry exists                                                                        | TESTED                  |
| WTG-007      | `src/runtime/background-startup.js`, `src/rental/runtime.js`, `src/runtime/consciousness-runtime.js`, `src/ai/model-catalog.js`, `src/ai/model-catalog-worker-manager.js`, `src/ai/model-catalog-worker.js`, `src/core/auto-git-sync.js`, `src/core/ac-auto-git-sync.js` | Named background-task attribution and detached-worker fetch observation                                                             | TESTED (focused/static) |

## Outbound policy defaults

Defaults in `DEFAULTS.whatsappTrafficGuard` are local safety controls, not WhatsApp-published limits or safe-send quotas:

| Setting                     |   Default | Meaning                                                                   |
| --------------------------- | --------: | ------------------------------------------------------------------------- |
| `enabled`                   |    `true` | Enable outbound guard                                                     |
| `maxGlobalPerMinute`        |        45 | Local cap across all outbound attempts in a rolling minute                |
| `maxPerChatPerMinute`       |         8 | Local cap for one pseudonymized destination in a rolling minute           |
| `maxUnattributedPerMinute`  |         4 | Local cap for sends without a known command/task context                  |
| `duplicateWindowMs`         |    20,000 | Suppress same destination + payload fingerprint within this interval      |
| `autoPauseOnRateLimit`      |    `true` | Open a circuit on recognized provider rate-limit / access-denied failures |
| `rateLimitCooldownMs`       | 1,800,000 | Thirty-minute cooldown after a recognized rate-limit response             |
| `fetchWarnPerHostPerMinute` |        45 | Alert on external fetch volume to one host                                |
| `fetchWarnGlobalPerMinute`  |       180 | Alert on total observed fetch volume                                      |

These values are conservative local defaults only. They are not guarantees of compliance and must not be increased to work around platform controls. Validated bounds are enforced in `src/config.js`.

## Outbound behavior

- `sendMessage` and `relayMessage` on the active Baileys socket pass through the same authorization path. Nested `sendMessage` → `relayMessage` delegation is counted once.
- Duplicate payloads, global/per-chat excesses, unattributed bursts and paused state fail closed. A blocked send returns `null`; the guard does not enqueue or replay it later.
- A recognized HTTP 429/rate-limit response opens a persisted cooldown. Recognized 401/403/access-denied signals persist a manual pause that needs owner review and explicit resume.
- WhatsApp connection-close codes 401, 403 and 440 also persist an outbound pause. Existing authentication/reconnect policy remains authoritative; this is not an attempt to reconnect around a ban.
- The owner's `.guard traffic pause|resume` control remains allowed to report/control the guard when paused. Resume should only follow investigation and correction of the cause.

## Fetch and background-task visibility

`installFetchObserver()` instruments Node's global `fetch`. Events include hostname, method, response status, latency, error class, source and process ID. Destination and payload correlation references are HMAC-pseudonymized with a process-ephemeral key; the audit does not record query strings, headers, credentials, response bodies, message text, or raw WhatsApp JIDs. These references are not stable across process restarts.

Named task instrumentation records run count, current concurrency, failures, last start/finish, duration and stable error class for wrapped tasks. Current wrapped areas include deferred startup, NADI status polling, rental maintenance, model-catalog refresh/supervision, Ocha Git sync and AC Git sync. The detached model-catalog worker also installs the fetch observer and writes to the same protected audit path.

The observer is not a universal syscall/network monitor. It does not automatically intercept raw `http.request`/`https.request`, custom transports, native bindings, dependency-private network clients, or Baileys' own WebSocket protocol frames. A future module that uses a different transport must be explicitly instrumented. Static source searches are useful but cannot prove that arbitrary runtime code never opens a connection.

## Owner controls

Use from the owner's private chat:

```text
.guard traffic status
.guard traffic pause
.guard traffic resume
```

`status` combines:

- WhatsApp connection and reconnect counts from the kernel telemetry;
- aggregate inbound/outbound message and AI request/failure counters;
- NADI readiness, component version/source, heartbeat count, last beat and last error;
- outbound attempts, sends, suppressions, failures and pause/circuit state;
- observed fetch counts by host and attributed source;
- named background task lifecycle and detached model-catalog worker health;
- recent alerts and redacted persisted audit events.

The command does not expose conversation text, JIDs, bearer tokens, API keys, or fetch URLs.

## Persistent files

- `data/operations/whatsapp-outbound-guard.json` — manual pause/circuit state.
- `data/operations/whatsapp-traffic.jsonl` — redacted append-only traffic/task audit; rotates to `.1` when the active file exceeds its configured size.
- `data/kernel/telemetry.json` — aggregate kernel counters; this is separate from the traffic audit.

Directories are created with restrictive permissions where supported; audit/state files are written with mode `0600`. Back up operational state securely. Do not publish these files.

## AC/NADI synchronization boundary

The owner status view correlates aggregate WhatsApp transport counters with NADI heartbeat/readiness metadata. This is an observability join in Ocha, not a new NADI protocol route. The traffic guard does not forward message text, JIDs, contact details, or per-user memory to AC/NADI. Existing sender-scoped `/v1/perceive` behavior remains separate and retains its existing consent/privacy contract. AC Python source, equations, state transitions, memory chain, and NADI HTTP API v1 are unchanged in this release.

All NADI values are computational operational telemetry. They are not evidence of subjective consciousness or sentience.

## Runtime process management

A detached service manager is appropriate to keep the Node process alive after an SSH terminal closes and to restart it after an unexpected process crash. It must not be scheduled as a tactic to evade platform limits. Do not create periodic restart jobs for anti-ban purposes.

Example `systemd` unit (adjust paths and Node binary for the VPS):

```ini
[Unit]
Description=Ocha Lidya WhatsApp Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/ocha-lidya-bot
EnvironmentFile=/opt/ocha-lidya-bot/.env
ExecStart=/usr/bin/node /opt/ocha-lidya-bot/src/index.js
Restart=on-failure
RestartSec=10
KillSignal=SIGTERM
TimeoutStopSec=30
UMask=0077

[Install]
WantedBy=multi-user.target
```

After reviewing the unit and path locally, an operator can run `systemctl daemon-reload`, `systemctl enable --now ocha-lidya`, then inspect `systemctl status ocha-lidya` and `journalctl -u ocha-lidya -f`. Do not run two bot instances against the same WhatsApp session.

## WhatsApp account and policy response

If WhatsApp has already restricted or banned the number, stop automated sends and use WhatsApp's in-app account review/appeal flow. WhatsApp says an account may be banned for activity involving spam, scams or user-safety risks; only WhatsApp can remove the ban. For WhatsApp Business use, the Business Messaging Policy requires permission before contacting people and respect for opt-out requests. Do not rotate numbers, spoof clients, alter fingerprints or repeatedly re-pair to bypass enforcement. Review the account's actual message patterns, recipient consent, complaints/blocks, duplicate broadcasts, command loops, retries and background work. For permitted business automation at scale, evaluate the official WhatsApp Business Platform/Cloud API and its opt-in, template, quality and opt-out requirements.

## Official policy references

- [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/) — opt-in/permission, opt-out handling, quality and enforcement requirements.
- [WhatsApp Help Center: About account bans](https://faq.whatsapp.com/465883178708358/) — account review process and reasons such as spam or user-safety risks.

## Test and verification boundary

The completed focused Node regression set passed **69/69**, including per-chat/global limits, duplicate suppression, unattributed send caps, 429 cooldown persistence, 403 fail-closed pause, nested socket delegation, fetch attribution/threshold alerts, background task accounting, broadcast fail-closed behavior, configuration migration, NADI HTTP integration, worker lifecycle, and command inventory. Additional private-runtime/release-policy tests passed **15**, with **1** skipped because the Baileys peer dependency is not installed in this source-only workspace. The unfiltered Node suite did not complete within the execution window. These tests prove the local guard contract only; they do not establish that WhatsApp will classify a given traffic pattern as acceptable or that a real account is unbanned.

## v1.10.74 diagnostic extension

The existing Owner/private `.guard` command adds two subcommands without changing the command registry: `.guard traffic diagnose` and `.guard traffic history`. `diagnose` displays the current connection status, current guard mode, pause kind/reason/time, last pause provenance, last state transition, outbound counters, and recent relevant audit events from the preceding 24 hours. `history` displays a bounded recent timeline of alert/failure/pause/resume events. The alias token `doctor` is accepted only as `.guard traffic doctor`; it is not a standalone `.doctor` command and is not a registered command alias.

The persisted `whatsapp-outbound-guard.json` schema is extended additively. New fields include current `pauseKind`/`pausedAt`, last pause reason/kind/time/source/status code, and last transition/time. Older persisted records remain loadable; if a pause is still active but its origin was never recorded, status uses `legacy_unknown`. No source, user, or cause is retroactively invented.

Pause kinds currently recorded are `owner_manual`, `connection_rejected`, `access_denied`, and `rate_limit`; old unclassified records use `legacy_unknown` or `legacy_cooldown`. The 401/403/440 connection rejection policy continues to preserve credentials and requires review; no reconnect or credential reset behavior was added. HTTP 429 retains the existing bounded cooldown and now emits `outbound_auto_resumed` when it expires. Only temporary rate-limit cooldown is auto-cleared; manual/access-denied pause still requires explicit Owner action.

The audit reader exposes only allow-listed diagnostic fields (`reason`, `transport`, `pauseKind`, `pauseUntil`, status code and source) and continues to omit chat pseudonyms and all message content. The event file remains protected under `data/operations/whatsapp-traffic.jsonl` with the existing restrictive file mode and rotation behavior.
