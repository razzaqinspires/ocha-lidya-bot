# WhatsApp Pairing Diagnostics — Ocha Lidya

Date: 2026-12-24  
Status: current investigation; live pairing has not yet been verified.

## Observed sequence

The operator log shows this sequence:

1. `requestPairingCode()` returned an eight-character code.
2. About 23 seconds later the Baileys connection closed with status 428, `Precondition Required`, message `Connection Terminated`.
3. Ocha scheduled a reconnect a few seconds later and created a replacement socket.
4. The replacement socket then closed with 401, `Connection Failure`, `registered: false`, location `atn`.
5. Ocha stopped reconnecting because the session was not registered and required owner review.

The pairing code itself must be treated as exposed once copied into a shared log/chat. Do not reuse it; only use a new code generated during a controlled attempt.

## What those statuses establish

- The initial code request succeeded. That only establishes that Baileys returned a pairing code; it does not prove the companion registration completed.
- Baileys RC14 maps an underlying WebSocket close to generic 428 `Connection Terminated`. The status alone does not reveal whether the close frame was normal, abnormal, or network-related. Upstream issue: https://github.com/fazer-ai/baileys-api/issues/415.
- A confirmed pairing success is expected to produce the restart-required 515 lifecycle, followed by a reconnect with registered credentials; see the current Baileys pairing guide: https://baileys.wiki/authentication/pairing-code.
- 401 while `creds.registered === false` means the replacement socket was not authenticated as a registered companion. It is not evidence, by itself, that the WhatsApp account is banned.
- Similar RC13 reports describe codes being issued and later rejected with 401 during link registration: https://github.com/WhiskeySockets/Baileys/issues/2832. RC14 also has an open/backlog report of 401 during the Android companion login path: https://github.com/WhiskeySockets/Baileys/issues/3010. These reports show that an upstream registration failure remains possible; they do not establish the exact cause of this Ocha attempt.

## Ocha-side corrections

1. Pairing requests are now gated by the first Baileys `qr` event rather than accepting `connection: connecting` as sufficient application-level readiness. The existing WebSocket OPEN stability window remains.
2. The raw WebSocket `close` event is observed and its numeric close code plus a bounded sanitized close reason are logged. This supplies the detail lost by the generic 428.
3. If the socket closes with 428 after a code was issued but before the session becomes registered, Ocha clears only the matching provisional `creds.me` and `creds.pairingCode` fields before retrying. Identity keys and Signal key shards are retained.
4. If those provisional markers cannot be matched and safely cleared, Ocha fails closed and blocks automatic reuse of that incomplete auth state.

## Unrelated log entries

- `AC Auto Git Sync ... reason: 128` is a separate Git synchronization failure. It did not cause the Baileys WebSocket close in the sequence shown.
- Docker/Podman/NEXORA runtime warnings refer to optional container execution on the host. They do not establish a WhatsApp pairing cause.
- The WhatsApp pairing diagnosis should be kept separate from Nexora container runtime troubleshooting.

## Controlled validation

After pulling the pairing fix:

1. Run the focused tests for connection policy and WhatsApp auth recovery.
2. Ensure there is only one Ocha process using the session directory.
3. Start Ocha once and wait for the `qr` readiness event and a new pairing code.
4. Enter the newly generated code immediately on the same primary WhatsApp account that owns the target number.
5. Observe whether the session receives 515 and then reaches `connection: open` with `creds.registered === true`.

If it fails again, retain these sanitized fields: WebSocket close code/reason, Baileys status code, disconnect reason/location, `registered` boolean, generation, and timestamp. Never share the pairing code, `creds.json`, Signal keys, or complete auth directory.

Do not repeatedly delete sessions, force logout, switch companion identity, or rotate Browser fingerprints while diagnosis is incomplete.


## Pairing transport closes before registration

If the phone-number pairing WebSocket closes before `creds.registered` becomes true, Ocha clears only the provisional `me`/`pairingCode` markers, persists an Owner-intervention state, and does not automatically create a replacement socket or rotate the displayed code. The Owner must inspect the connection and explicitly restart pairing. This prevents rapid code rotation; it does not claim that a code remains usable after its transport has closed.
