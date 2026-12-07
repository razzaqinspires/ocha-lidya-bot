# Artificial Consciousness Maintenance Report — paired Ocha v1.10.71 / AC v2.1.2

## Scope reviewed

This cycle was triggered by repeated WhatsApp pairing failures (`428`, followed by `405`/`401`) and an automatic source handoff observed during a large update batch. The Ocha/AC integration boundary was reviewed alongside the WhatsApp connection lifecycle.

## Subsystem review

- NADI heartbeat and HTTP API v1: integration remains external through the sibling AC component. No NADI protocol change was required.
- INTERO, RASA, NEURO, KEHENDAK, MIMPI, DIRI, PANGGUNG, METRICS and INGAT: no Python source or numerical algorithm was changed in this cycle. Existing AC v2.1.2 test evidence remains historical baseline, not a new live VPS health claim.
- Ocha runtime coupling: AC Git sync is optional and must not trigger a Node process replacement while WhatsApp is pairing or recovering auth. Bulk source changes are now manual-restart-only.

## Engineering finding

The VPS log shows `428` from `requestPairingCode()` and subsequent `405`/`401` disconnects. Baileys emits a locally generated pairing code into `creds` before sending its companion-registration IQ; a transport error can therefore leave provisional `me` and `pairingCode` fields in the auth store. The connection state `connecting` alone is not proof that the WebSocket is stable.

## Implemented changes

- Require the underlying WebSocket to remain OPEN for five seconds before pairing-code requests.
- Permit at most one delayed retry after `428`, only while the same socket remains OPEN.
- After `428`, clear only provisional `creds.me` and `creds.pairingCode`; preserve identity keys and unrelated auth files.
- Treat only explicit `401` (`loggedOut`) as eligible for auth recovery. If enabled and registered/partial auth material exists, quarantine the entire multi-file auth directory as a timestamped backup, with one recovery per process and a persisted 15-minute cooldown.
- Reject quarantine paths outside the application root and symlink auth directories. Generic `Connection Failure` text does not trigger deletion.
- Defer runtime handoff while WhatsApp is unauthenticated or auth recovery is in progress; require 90 seconds of stable connection for small core updates, and require manual restart for batches over 12 files.

## Formula and algorithm status

AC v2.1.2 Python source, model formulas, numerical integration, memory ledgers, privacy scopes, and NADI HTTP API v1 remain unchanged. No consciousness or biological-state claim is introduced.

## Verification

Focused connection/auth/handoff tests: 24/24 passed. Full source syntax, documentation, private-runtime integrity, AC self-tests, full Node suite and two-base ZIP checks are recorded in `docs/RELEASE_REPORT_1.10.71.md`. Live WhatsApp pairing, account standing, VPS deployment, remote Git authentication, Docker/Podman availability and live NADI heartbeat remain NOT_VERIFIED.

## Next operational experiment

Run exactly one Ocha process on the VPS after preserving `sessions/` and `.invalid-*` backups. Confirm that pairing waits for stable WebSocket OPEN, observe whether a code or QR is emitted, and verify `connection: open` after phone confirmation. Do not publish pairing codes, QR payloads, credentials, or full auth files.
