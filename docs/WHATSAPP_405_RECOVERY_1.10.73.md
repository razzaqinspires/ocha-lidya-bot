# WhatsApp 405 Recovery — Ocha v1.10.73

## Incident signature

The observed VPS event was a Baileys disconnect with `statusCode: 405`, `disconnectReason: '405'`, `payloadMessage: 'Connection Failure'`, and a server location value (`vll`). This is treated as a possible WhatsApp Web client-revision rejection, not as evidence that the saved login credentials are damaged.

Baileys' socket layer surfaces server `<failure>` nodes as a disconnect with the server-provided reason. Multiple Baileys reports document 405 handshake failures caused by a stale WhatsApp Web `client_revision`, and a live revision lookup from `https://web.whatsapp.com/sw.js` has been reported to restore connections. This is a plausible cause for the supplied log, not proof that every 405 has the same root cause.

## v1.10.72 gap

The first socket was deliberately created without waiting for remote WhatsApp Web metadata, preserving the core-first startup requirement. The live revision lookup ran in the background and was applied to later sockets only. If WhatsApp rejected the first socket before that lookup completed—or if a cached/default revision had become stale—the generic reconnect path could try again without first forcing a fresh revision lookup.

## v1.10.73 behavior

1. The first socket remains non-blocking and uses the pinned Baileys package default unless an already-validated live revision is available.
2. On `405`, Ocha starts a dedicated single-flight recovery path and fetches the current revision through Baileys `fetchLatestWaWebVersion()` (which reads WhatsApp Web's live `sw.js` metadata).
3. A result is accepted only when `isLatest === true` and `version` is exactly three positive safe integers. A fallback/default revision returned with `isLatest: false` is not promoted as current.
4. The next socket records the exact revision and source (`whatsapp-web-sw` or `baileys-package-default`) in logs.
5. At most two revision changes are attempted per process. If the same verified live revision is rejected again, metadata is unavailable, or the bound is reached, Ocha stops automatic reconnect and emits a diagnostic instead of looping on the same version.
6. The entire authentication directory remains untouched for 405. No `creds.json` deletion, key rotation, auth quarantine, or forced re-pairing is performed.

A successful version lookup does not prove account standing or guarantee a successful handshake. The 405 response may have another server-side or network-side cause; if the validated live revision is rejected again, investigate the account's Linked Devices state, network/proxy behavior, and upstream compatibility rather than deleting the session.

## Source map

- `src/core/whatsapp-web-version-policy.js` — validates live revision metadata and enforces the bounded 405 recovery decision.
- `src/index.js:getCompatibleWhatsAppWebVersion()` — non-blocking initial metadata discovery.
- `src/index.js:refreshCompatibleWhatsAppWebVersion()` — forced live lookup after 405.
- `src/index.js:recoverWhatsAppWebVersionAfter405()` — single-flight refresh, comparison, attempt limit, and reconnect scheduling.
- `test/whatsapp-web-version-policy.test.js` — metadata validation, revision comparison, non-405 rejection and bounded-attempt tests.
- `test/whatsapp-auth-recovery.test.js` — verifies that 405 never quarantines auth files.

## Operational verification

After deployment, inspect the socket creation and disconnect logs. A successful recovery should show a `waWebVersion` with source `whatsapp-web-sw`, followed by a new connection generation. If the same live version is rejected again, the log should state that automatic reconnect stopped and credentials were preserved. Do not send `.env`, `creds.json`, QR payloads, pairing codes, or private session files for diagnosis.

## External technical references

- [Baileys issue #2733 — 405 (`client_too_old`) and live revision resolution](https://github.com/WhiskeySockets/Baileys/issues/2733)
- [Baileys current socket implementation — server failure node mapping](https://github.com/WhiskeySockets/Baileys/blob/master/src/Socket/socket.ts)
- [Baileys current WA Web revision helper](https://github.com/WhiskeySockets/Baileys/blob/master/src/Utils/generics.ts)
