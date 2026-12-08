# WhatsApp Connection and Recovery

## Login modes

The transport supports two login modes selected in persistent application configuration (`src/config.js` and the JSONL configuration database). Pairing code is the shipped default:

```js
// Persisted application settings (src/config.js / JSONL configuration)
whatsapp: {
  authMode: 'pairing', // default; or 'qr'
  pairingNumber: '6282177461231',
  browserName: 'Chrome', // identitas browser Baileys; jangan isi nama bot
  sessionDir: 'sessions/ocha-lidya',
  connectTimeoutMs: 60000,
  queryTimeoutMs: 60000,
  keepAliveIntervalMs: 25000,
  recoverInvalidSession: true
}
```

- `pairing` (default): requests the phone-number pairing code when Baileys first reports `connection: 'connecting'` or emits its initial `qr` readiness event. The QR is normally not printed in this mode. The bot makes at most two bounded pairing-code attempts per socket (the second only when a QR event arrives after the first request failed); if both code generation paths fail and a QR payload exists, the temporary QR is printed as a fallback. `whatsapp.pairingNumber` must be the target phone number.
- `qr`: prints the current QR payload in the terminal. Set `whatsapp.authMode` to `qr` in `src/config.js` to use it. The number must be international digits only, including country code and without `+`.
- `whatsapp.pairingNumber` defaults to the configured `bot.expectedNumber` if omitted.
- `whatsapp.browserName` defaults to `Chrome`. It must be one of `Chrome`, `Firefox`, `IE`, `Opera`, `Safari`, or `Edge`. This is the browser identity sent to WhatsApp, not the bot name. On the Linux deployment profile, `Chrome` produces the canonical `Chrome (Ubuntu)` pairing platform; using a custom name such as `Ocha Lidya` here can make WhatsApp reject the code request. Baileys defines `Browsers.ubuntu(browser)` as `['Ubuntu', browser, '22.04.4']`, so the argument must be a browser identifier, not the bot's name.
- `whatsapp.sessionDir` defaults to `sessions/ocha-lidya`.

On the phone, open WhatsApp → Linked devices → Link a device → Link with phone number, then enter the code printed by the bot. Pairing code is not an SMS OTP. Do not share it with anyone. If the fallback QR is printed, scan it using Linked devices → Link a device instead. Never paste pairing codes or QR payloads into issue reports or public logs.

## Session behavior

Baileys credentials are persisted in the session directory. A valid session is reused on the next start when Baileys `creds.registered` is true. `creds.me.id` alone is not treated as proof of registration because `requestPairingCode()` writes a provisional `creds.me` before its network request completes. If WhatsApp then rejects that session with `401`, the v1.4.4 recovery policy may preserve it as a backup and start one new pairing flow. Switching `whatsapp.authMode` does not unlink the active WhatsApp device.

To pair a different account, stop the bot first and back up the session directory. Only remove or rename the configured session directory if you intentionally want to unlink the local credentials and start a fresh pairing. Never commit session files.

## WhatsApp Web revision and 403/405 handshake diagnostics

The first socket attempt does not wait for remote WhatsApp Web metadata, preserving core-first startup. Ocha starts a bounded background lookup through Baileys 7.0.0-rc14 `fetchLatestWaWebVersion()`; a validated live revision is applied to subsequent sockets. The lookup has an 8-second timeout. Ocha accepts only `isLatest: true` with exactly three positive safe-integer version parts; a fallback revision marked non-latest is not promoted as current.

In v1.10.73, a `405` close triggers a dedicated single-flight refresh of the live revision before reconnect. The rejected socket's revision/source and the candidate revision/source are logged. At most two changed revisions may be tried per process. If metadata cannot be verified, the candidate is unchanged from an already-verified live revision, or the attempt budget is exhausted, automatic reconnect stops with a diagnostic rather than repeating the same handshake. This is a bounded compatibility recovery, not a guarantee that every 405 is caused by an expired revision or that every such failure will be fixed by a version refresh.

Baileys issue reports document stale WhatsApp Web revisions as one cause of 405 (`client_too_old`) and show the live `sw.js` resolver as a recovery path ([issue #2733](https://github.com/WhiskeySockets/Baileys/issues/2733)). The 405 status alone is not proof of credential corruption. Ocha preserves all auth files for 405; never remove `creds.json`, Signal key shards or the session directory for this status.

For a `403` (`forbidden`), Ocha records a bounded diagnostic snapshot (status, sanitized reason/location/message) and stops reconnect attempts. It does **not** delete, rewrite, or quarantine the credentials. Check that the account still lists this linked device, that no second process is using the same session directory, and that outbound HTTPS/WebSocket traffic is not being filtered. If a fresh link is required, stop Ocha, back up `sessions/ocha-lidya/`, then intentionally create a new pairing session only after confirming the account-side device state. Do not repeatedly restart the same rejected session.

## Reconnection policy

- A successful connection resets the retry counter.
- Baileys `restartRequired` (515), which can occur after a successful pairing handshake, triggers a short-delay socket recreation.
- Other transient disconnects (`408`, `428`, `503`, and unknown transient errors) use exponential backoff with jitter, capped at 30 seconds. `405` uses the dedicated live-revision recovery branch described above and does not enter generic reconnect.
- `515` (`restartRequired`) is an expected post-pairing restart signal and recreates the socket after a 500 ms delay, in the same Node.js process. The next socket waits for pending credential writes before loading the auth state.
- In pairing mode, a registered or partially written auth state rejected with explicit `401` is moved intact to a timestamped `.invalid-*` backup and one fresh pairing attempt is started when `whatsapp.recoverInvalidSession` is enabled. The original is never hard-deleted; a persistent 15-minute recovery ledger and one-recovery-per-process limit prevent reset loops. A second 401 in that process stops, preventing an infinite reset loop.
- `401` (logged out), `403` (forbidden), `411` (multi-device mismatch), `440` (connection replaced), and `500` (bad session) stop automatic reconnect. In particular, `440` is treated as a conflict: inspect and stop any other bot process using this WhatsApp account/session before starting this process again. This stricter local rule avoids two instances repeatedly replacing one another.
- A single reconnect timer, an active-socket check, a start-in-flight guard, and stale-socket callback checks prevent duplicate socket creation. A late pairing-code response/rejection from a retired socket is ignored.
- Credential writes are serialized, and reconnect waits for the queue to settle before reloading multi-file auth state.

## Troubleshooting

1. Confirm the phone has internet access and the number includes the country code (for Indonesia, `62`, not the leading `0`).
2. Make sure only one Ocha Lidya process is using the same session directory. Two processes sharing one Baileys session can corrupt or replace each other's connection.
3. If the code is rejected or expires, verify `whatsapp.browserName: 'Chrome'` in `src/config.js`, then stop the process and restart it to request a fresh code. Do not repeatedly request codes on the same socket.
4. Do not set `browserName` to the bot's name (for example `Ocha Lidya`). Baileys uses this value as a protocol browser identifier; use one of the supported canonical browser names.
5. If the terminal prints a code but WhatsApp rejects it, capture the Baileys error log immediately. The upstream rc14 API can return the locally generated code before a later server-side IQ error is surfaced; the code appearing in the terminal alone is not proof that WhatsApp accepted the request.
6. If logs report logged-out/bad-session, stop the process, back up the old session directory, rename it, then start again and pair a new session.
7. Keep `data/` and `sessions/` on persistent writable storage. Do not delete the session directory during routine restarts. After automatic invalid-session recovery, inspect the timestamped `.invalid-*` backup before deciding whether it can be removed.
8. Run `npm run check` and `npm test` after changing connection code.

## Stability boundary

Upstream Baileys `7.0.0-rc14` has a known pairing-code limitation: `requestPairingCode()` may return a locally generated code before the server's companion-registration IQ response is evaluated. Upstream PR [#2559](https://github.com/WhiskeySockets/Baileys/pull/2559) proposes waiting for that response and rejecting server-side errors; it is still open and not part of the pinned release as of 2026-11-19. v1.4.3 corrected this project's invalid browser identity and early request timing; v1.4.4 adds one-time quarantine recovery for an existing rejected session, but it does not vendor that unmerged Baileys patch. Therefore, a printed code is not proof of server acceptance; verify that the phone completes linking and the bot reaches `connection: open`.

The project pins the Baileys dependency version in `package.json` and resolves the current WhatsApp Web revision once per process through Baileys' own helper when available. Update Baileys deliberately, then test QR login, pairing login with an accepted browser identity, rejection handling, reconnect after 515, message receive, and session reuse. The project currently uses the upstream rc14 release, so pairing behavior can still be affected by upstream protocol changes. Baileys is an unofficial client for WhatsApp Web; no client-side code can guarantee uninterrupted service or prevent account-side unlinking and protocol changes.


## The `401` shown before pairing code

A saved auth directory with `creds.me` is treated by Baileys as an existing login session, even when a partial/corrupt auth state has `registered: false`. In that case Baileys sends a login handshake (`logging in...`) rather than creating a new registration flow, so no pairing code is requested. If WhatsApp rejects that stored session with `401`, v1.4.4 can quarantine the old directory (preserving it) and make one clean pairing attempt. A generic `Connection Failure` message is not sufficient to reset auth state. Only explicit `401` can quarantine it. `403`, `405`, `408`, `428`, `440`, and `503` preserve credentials; a `428` pairing request clears only provisional `me`/`pairingCode` markers, leaving identity keys intact.

Pairing success still needs to be confirmed on the phone and by `connection: open`. Upstream Baileys `7.0.0-rc14` has the documented outstanding issue where the pairing-code method may return a generated code before a server-side error is fully surfaced. The main application therefore does not claim that printing the code proves the server accepted it.

## Socket reconnect versus operating-system process restart

A `connection.update` with `connection: 'close'` does **not** spawn another Node.js process. It detaches the closed socket and schedules `start()` in the existing process; the PID remains the same. The application logs the PID on the connected/closed events so this can be verified.

A second Ocha Lidya bot process (`node src/index.js`) is created only by the controlled source-restart path in `src/index.js`. `watchSourceFiles()` invokes it when a non-plugin JavaScript file under `src/` changes; plugin files are hot-reloaded in place. Auto Git Sync previously rebased `origin/main` automatically when the remote was ahead, which could replace a watched core JavaScript file and trigger that process restart without a manual edit. Auto Git Sync is now push-only: when the remote is ahead, it stops and asks for a manual `git pull --rebase` while the bot is stopped.

The `connection.update` event remains attached with `sock.ev.on(...)`, which is supported by Baileys. The current Baileys event guide recommends `sock.ev.process(...)` for batching multiple event types in one tick, but it is not a requirement for handling `connection.update`; the dedicated listener is valid.


## Core-first startup — v1.10.67

The first Baileys socket attempt no longer waits for Nexora host provisioning, NADI sidecar health, or Code Lab gateway startup. Those optional tasks launch independently after the first socket attempt. The first socket remains non-blocking while live WhatsApp Web metadata is fetched in the background; successful metadata is applied to subsequent sockets. Since v1.10.73, a 405 invokes a forced live revision refresh with a bounded reconnect budget. The 8-second metadata timeout remains bounded.

The reconnect timer remains referenced by the Node event loop. A transient socket-start error does not set a permanent non-zero exit code before the bounded retry policy gets a chance to reconnect. Terminal codes and credential-preservation behavior are unchanged. See [`WHATSAPP_STARTUP_RECOVERY_1.10.67.md`](WHATSAPP_STARTUP_RECOVERY_1.10.67.md) for operator install and diagnostic steps.


## Core-first startup — v1.10.67

The first Baileys socket attempt no longer waits for Nexora host provisioning, NADI sidecar health, Code Lab gateway startup, GitHub Auto Sync remote authentication, or the optional rental API/scheduler. These tasks launch independently after the first socket attempt. Auto Git Sync uses a deferred lifecycle facade so hot-reload `pause`/`resume`, controlled-handoff `flush`, and shutdown `close` calls remain safe even when they arrive before the optional service has initialized. The first socket remains non-blocking while live WhatsApp Web metadata is fetched in the background; successful metadata is applied to subsequent sockets. Since v1.10.73, a 405 invokes a forced live revision refresh with a bounded reconnect budget. The 8-second metadata timeout remains bounded.

The reconnect timer remains referenced by the Node event loop. A transient socket-start error does not set a permanent non-zero exit code before the bounded retry policy gets a chance to reconnect. Terminal codes and credential-preservation behavior are unchanged. See [`WHATSAPP_STARTUP_RECOVERY_1.10.67.md`](WHATSAPP_STARTUP_RECOVERY_1.10.67.md) for operator install and diagnostic steps.


## Traffic Guard diagnostics (Ocha v1.10.74)

When WhatsApp is connected but commands do not produce replies, distinguish socket lifecycle from outbound suppression. In the Owner's private chat run `.guard traffic diagnose`, followed by `.guard traffic history` for the recent audit timeline. A `manual_pause` alert indicates an outbound attempt was rejected by the guard; it does not by itself identify the original pause cause. Newer state records include pause kind, source and status. Legacy pause records are explicitly marked `legacy_unknown`. Never delete WhatsApp credentials because a traffic guard pause is reported.
