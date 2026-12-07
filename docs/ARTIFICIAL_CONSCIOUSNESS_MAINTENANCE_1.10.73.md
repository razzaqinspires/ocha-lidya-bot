# Artificial Consciousness Maintenance — Ocha v1.10.73 / AC v2.1.2

## Subsystems reviewed

- NADI HTTP client and runtime boundary: `src/runtime/consciousness-runtime.js`, `src/runtime/nadi-component.js`.
- WhatsApp connection lifecycle and aggregate telemetry: `src/index.js`, `src/runtime/kernel-telemetry.js`.
- AC v2.1.2 heartbeat, interoception, affect appraisal, neuromodulation, deliberation and memory implementation in the independent `artificial-consciousness-component` source base.

## Finding and scope

The supplied incident is a WhatsApp transport close (`405`), not a NADI heartbeat or affect-state failure. NADI is not the WhatsApp reconnect authority and must not be coupled to session deletion or outbound delivery decisions. No evidence from the supplied log establishes a fault in NADI's heartbeat oscillator, affect appraisal, memory ledger, or HTTP API.

The smallest safe change is therefore at the Ocha transport adapter: resolve and validate the current WhatsApp Web revision after the 405 signal, record the transport's revision/source, and bound recovery. AC Python algorithms, mathematical formulas, memory ledgers, heartbeat cadence and NADI HTTP API v1 remain unchanged. Only `OCHA_COMPONENT_RELEASE.json#/compatibleOchaVersion` is paired to Ocha v1.10.73.

## Implemented changes

- Ocha's 405 recovery path logs the exact WhatsApp Web revision and its source without transmitting raw messages, JIDs or private user memory to NADI.
- The existing explicit `persist_stimulus: false` behavior remains unchanged.
- A same-revision 405 or unavailable live metadata halts the automatic recovery attempt; NADI does not participate in this decision.

## Status and limits

- Ocha transport version policy: TESTED at unit/policy level.
- Existing Ocha-to-NADI HTTP API v1 contract: preserved; integration is part of the regression suite.
- AC v2.1.2 source: PRESERVED; Python source and numerical algorithms are unchanged.
- AC self-test, privacy/scope, extended tests and Python compilation: re-run for this release; see `docs/RELEASE_REPORT_1.10.73.md` for recorded outcomes.
- Live WhatsApp handshake, VPS deployment, live NADI heartbeat and provider health: NOT_VERIFIED.

This report describes a computational subsystem and transport-integration review. It does not claim subjective experience or scientifically established consciousness.
