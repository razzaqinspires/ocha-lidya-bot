# WhatsApp pairing and AC watcher recovery — Ocha v1.10.70

## Incident evidence

The supplied VPS log showed this sequence:

1. Ocha v1.10.68 created a Baileys socket.
2. WhatsApp closed the stored session with status `401`.
3. The configured one-time invalid-session recovery preserved the old session directory under a timestamped `.invalid-*` name and scheduled one reconnect.
4. The independent AC filesystem watcher became ready.
5. An AC source event reached `schedule()` in `src/core/ac-auto-git-sync.js` and threw `ReferenceError: QUIET_WINDOW_MS is not defined`.
6. The process-level uncaught-exception handler shut down the whole Ocha runtime before the scheduled WhatsApp reconnect could finish.

The 401 and the fatal watcher exception are separate events. The fatal exception is the direct process-exit cause in the supplied log. Fixing it allows the next fresh-session pairing attempt to run, but does not guarantee that WhatsApp will accept the account, network, or client handshake.

## Source changes

- `src/core/ac-auto-git-sync.js` defines and exports `AC_WATCH_QUIET_WINDOW_MS = 2200`; the debounce uses that constant rather than the undefined `QUIET_WINDOW_MS` identifier.
- Async filesystem watcher callbacks attach a terminal `.catch()` handler. Event-listener failures are logged as AC sync diagnostics and do not become unhandled rejections that can terminate the WhatsApp runtime.
- `src/core/connection-policy.js` accepts either Baileys `connection: 'connecting'` or a QR update as a pairing readiness signal, provided the auth state is not registered and no request is already active.
- `src/index.js` makes a bounded pairing-code request. A failed pairing-code request no longer ends the socket or immediately starts a reconnect loop. If Baileys provided a QR payload, Ocha prints that QR once as a fallback.
- The pairing code and QR remain short-lived authentication secrets. Do not share them in logs or screenshots.

## Operator checks

1. Stop any duplicate Ocha process that could be using the same session folder.
2. Preserve the existing `sessions/ocha-lidya/` directory and any `.invalid-*` backups. Do not delete all session material just to force repeated attempts.
3. Confirm `whatsapp.authMode` is `pairing` and `whatsapp.pairingNumber` is an international phone number containing digits only (country code included, no `+`). The config currently falls back to `bot.expectedNumber` when the pairing number is empty.
4. Start one process with `npm start` and wait for `OCHA LIDYA PAIRING CODE`. In the phone app select WhatsApp → Linked devices → Link a device → Link with phone number instead.
5. If the pairing request fails but a QR appears, use Linked devices → Link a device to scan it.
6. If the socket closes with `403`, do not delete credentials or repeatedly restart. Preserve the session and review account/device/network status. A `401` session recovery is bounded to one automatic quarantine/reconnect attempt when the stored auth state is marked registered.

## Scope and test evidence

This release addresses the observed JavaScript reference error and makes the pairing readiness handling consistent with Baileys' documented `connecting`/QR event contract. It does not bypass WhatsApp restrictions, alter protocol fingerprints, rotate account identities, guarantee ban prevention, or prove a successful live VPS pairing. The independent AC Python component is unchanged.

Local checks are listed in `docs/RELEASE_REPORT_1.10.70.md` and `docs/releases/patches/1.10.70/PATCH_NOTES.md`.
