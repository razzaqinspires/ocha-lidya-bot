# Artificial Consciousness Maintenance — Ocha v1.10.72 / AC v2.1.2

## Research and implementation boundary

This maintenance cycle evaluates the Ocha-to-NADI path rather than claiming subjective or human-like consciousness. NADI v2.1.2 remains a separate operational/affect-processing component connected through HTTP API v1. Its Python source, state equations and memory implementation are not modified in this release.

## Findings

The previous message flow called NADI perception only after Ocha had already selected a model-bound AI turn. NADI was therefore not the source of unsolicited replies: message routing and WhatsApp delivery are owned by `src/core/dispatcher.js` and `src/ai/engine.js`. The failure mode came from permissive private-chat routing and generic provider outputs.

## Improvements

- Ocha now rejects standalone acknowledgement/delivery-confirmation messages before the AI provider chain.
- Duplicate model-bound messages are suppressed for 30 seconds using a bounded in-memory fingerprint. No raw message is persisted by this guard.
- Generic non-answer outputs receive one bounded repair attempt before a contextual fallback.
- Ocha explicitly sets `persist_stimulus: false` on `/v1/perceive`; the NADI server independently enforces non-persistence on that endpoint.
- NADI's returned affect profile may influence tone and pacing only. It cannot authorize commands, alter permissions, determine recipients, or trigger a WhatsApp reply.

## Privacy and safety

The perception request uses a sender-isolated scope. The raw stimulus is not committed by NADI's `/v1/perceive` handler; private conversation persistence remains under Ocha's encrypted user vault. No cross-user private memory is introduced. NADI failure remains non-fatal to normal Ocha AI operation.

## Status

- Ocha intent gate: TESTED.
- Duplicate-turn guard: TESTED.
- Generic response repair/fallback: TESTED.
- Ocha-to-NADI API v1 integration: TESTED locally.
- AC v2.1.2 Python source: PRESERVED, unchanged.
- Live VPS deployment, live heartbeat, production provider health: NOT_VERIFIED.

This report describes engineering behavior and operational telemetry. It does not assert that NADI has subjective experience or that artificial consciousness has been scientifically achieved.
