# Artificial Consciousness Maintenance Report — paired Ocha v1.10.70 / AC v2.1.2

## Scope reviewed

This maintenance cycle was triggered by an Ocha runtime crash in the optional AC Auto Git Sync filesystem watcher. The reviewed Ocha integration points are `src/core/ac-auto-git-sync.js`, `src/core/connection-policy.js`, and `src/index.js`. The independent AC component is paired at v2.1.2 through NADI HTTP API v1.

## Subsystems reviewed

- NADI heartbeat and HTTP API readiness contract: reviewed as the external sidecar boundary; no Python implementation change was necessary for this incident.
- INTERO, RASA, NEURO, KEHENDAK, MIMPI, DIRI, PANGGUNG, METRICS and INGAT: source was not changed in this maintenance cycle. Their prior v2.1.2 test baselines remain the available evidence; no new biological or subjective-consciousness claim is made.
- Ocha/AC lifecycle integration: the optional AC source watcher was found capable of terminating the parent Node process through an uncaught `ReferenceError`.

## Finding and change

`src/core/ac-auto-git-sync.js` referenced `QUIET_WINDOW_MS` without defining it. The supplied VPS trace shows that this exception occurred after the old WhatsApp session received 401 and an automatic one-time quarantine/reconnect was scheduled. The watcher exception entered Ocha's fatal exception handler and shut down the process before a new socket could finish reconnecting.

Implemented correction: define `AC_WATCH_QUIET_WINDOW_MS = 2200`, use that constant for AC Git debounce, and add rejection boundaries to asynchronous watcher callbacks. This is a runtime isolation fix, not a change to AC's mathematical models.

Pairing readiness in Ocha was also aligned with the Baileys contract: an unregistered pairing session can request a phone-number pairing code on `connection: 'connecting'` or QR readiness. Requests are bounded per socket; failure does not intentionally close the socket, and a supplied QR can be printed as a one-time fallback.

## Formula and algorithm status

No AC model formula, numerical integration, memory ledger, privacy scope, or NADI HTTP API algorithm changed. No new consciousness theory was introduced. The changed debounce is an operational scheduling constant, not a cognitive or biological parameter.

## Expected impact

- AC watcher activity or callback errors should no longer crash the WhatsApp runtime through the observed missing-constant path.
- Pairing-code generation can start on either supported Baileys readiness signal.
- Pairing failure remains observable; fallback QR is available only when Baileys supplies a current QR payload.

## Verification

See `docs/RELEASE_REPORT_1.10.70.md` and `TWO_BASE_QA_REPORT.json`. Live WhatsApp login, account standing, VPS rollout, and current NADI heartbeat remain NOT_VERIFIED.

## Remaining limitations and next experiment

The watcher event isolation is validated locally; it has not yet been exercised against the actual VPS filesystem event stream. The next operational test is one controlled `npm start` on the VPS with exactly one Ocha process and an empty or intentionally unregistered pairing session. Record whether the process reaches pairing code or QR output, without publishing the code/QR. Then verify `connection: 'open'` and NADI heartbeat independently.
