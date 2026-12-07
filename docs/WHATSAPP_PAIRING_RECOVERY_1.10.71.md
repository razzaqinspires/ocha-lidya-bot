# WhatsApp pairing recovery — Ocha v1.10.71

## Incident interpretation

The VPS log contains three distinct protocol outcomes:

- `428` from `requestPairingCode()` means Baileys attempted to send the pairing IQ while its connection was closed/not ready. It is not proof that the stored credentials are corrupt.
- `405` is a separate handshake/protocol rejection. Preserve the auth directory and inspect the negotiated WhatsApp Web revision, client compatibility, network/proxy behavior, and Baileys logs.
- `401` is Baileys `DisconnectReason.loggedOut`. It is the only status in this release that may authorize automatic auth-state recovery.

The phrase `Connection Failure` is a generic message and is never used alone as a deletion trigger.

## Pairing readiness

`connection: 'connecting'` and an emitted QR are triggers only. Ocha polls the underlying Bailey WebSocket and requires it to remain OPEN for five seconds. A pairing request is made only after that stability window. A socket replacement, close, or timeout aborts the request without deleting auth state.

At most two pairing requests are allowed per socket. A second attempt is allowed only after a `428`, a five-second delay, and confirmation that the same socket remains OPEN. If the socket has closed, Ocha waits for the normal reconnect lifecycle instead of repeatedly requesting codes. Pairing codes and QR payloads are short-lived authentication secrets; never publish them.

## Credential handling

Baileys `requestPairingCode()` writes provisional `creds.me` and `creds.pairingCode` before the network request resolves. Therefore:

- `creds.me.id` alone does not prove a registered session.
- On a failed `428`, Ocha clears only those provisional fields when they match the configured pairing number and `creds.registered !== true`.
- Signal identity keys and unrelated auth files remain untouched.
- On explicit `401`, if `whatsapp.recoverInvalidSession` is enabled and the state is registered or contains partial auth material, Ocha atomically renames the entire multi-file auth directory to a timestamped `.invalid-*` backup, then creates a fresh empty auth directory.
- The recovery ledger is stored at `data/operations/whatsapp-auth-recovery.json`, protected by the application directory boundary and file mode `0600`. One recovery is allowed per process; a persisted 15-minute cooldown prevents restart loops.
- Invalid recovery-ledger JSON, symlink auth paths, paths outside the application root, and unsafe root targets fail closed. No backup is automatically deleted.

`403`, `405`, `408`, `428`, `440`, and `503` never authorize auth-directory quarantine. In particular, do not delete `creds.json` simply because a log contains `Connection Failure`.

## Runtime source updates

A source update cannot replace the Node process while WhatsApp is unauthenticated, pairing, reconnecting, or recovering auth. A small core update is eligible for controlled handoff only after an authenticated connection has remained stable for 90 seconds. Batches larger than 12 files are manual-restart-only. Script-only changes and JavaScript plugin changes retain their existing reload classifications.

This prevents a bulk Git synchronization from repeatedly replacing the process while the pairing flow is incomplete. A manual operator restart remains possible after reviewing the source diff and ensuring only one Ocha process uses the auth directory.

## Operator procedure

1. Stop duplicate Ocha instances. Keep all existing `sessions/ocha-lidya/` and `.invalid-*` directories.
2. Confirm `whatsapp.authMode: 'pairing'`, `whatsapp.browserName: 'Chrome'`, `whatsapp.recoverInvalidSession: true`, and an international `whatsapp.pairingNumber` with country code and digits only.
3. Run `npm run wa:diagnose` and `npm run check` before `npm start`.
4. Start one process. Wait for `OCHA LIDYA PAIRING CODE` or a fallback QR. Do not paste either into support messages.
5. On the phone, open WhatsApp → Linked devices → Link a device → Link with phone number. Confirm the link and wait for Ocha's `connection: open` log.
6. If `405` or `403` persists, stop retrying. Preserve the auth directory and inspect WhatsApp account/device status, proxy/firewall and Baileys revision. A fresh pairing code cannot override a WhatsApp-side refusal.
7. If `401` repeats after the one allowed recovery, stop and inspect the backup and account state manually. Do not delete backups to force another automatic attempt.

## Compatibility boundary

The release continues to pin `@whiskeysockets/baileys` `7.0.0-rc14`. Upstream pairing-code behavior may return a locally generated code before all server-side companion-registration outcomes are known. A printed code is not proof of a successful link; only phone confirmation followed by `connection: open` verifies the session. This release does not alter protocol fingerprints, rotate identities, or attempt to evade WhatsApp enforcement.
