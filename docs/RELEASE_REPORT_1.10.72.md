# Release Report — Ocha v1.10.72 / AC v2.1.2

Date: 2026-12-04

## Scope

Reduce unsolicited and repetitive AI replies by gating standalone acknowledgements, suppressing duplicate model-bound turns, detecting generic non-answers, and making NADI non-persistence explicit at the client boundary.

## Implemented

- `src/ai/response-quality.js`: acknowledgement-only classifier and expanded generic non-answer signatures.
- `src/ai/turn-guard.js`: bounded 30-second duplicate-content guard scoped by chat, sender and quoted parent.
- `src/ai/engine.js`: acknowledgement gate, guard after deterministic local routes, and one bounded repair attempt for generic quoted responses.
- `src/runtime/consciousness-runtime.js`: explicit `persist_stimulus: false` in NADI perception request.
- Tests and AI architecture/response-quality documentation updated.

## Compatibility

No command, alias, provider order, serializer, database schema, auth/session format, or NADI HTTP API version changes. AC v2.1.2 Python source remains unchanged; only `compatibleOchaVersion` metadata is paired to 1.10.72.

## Validation status

- Full Node suite: 512 total, 505 passed, 0 failed, 7 skipped.
- Focused AI/NADI suite: 25/25 passed.
- JavaScript syntax: 354 files passed.
- Documentation: 165 Markdown files; all local links valid.
- Publication audit: 575 scanned, 549 public candidates, 26 private excluded; no private-source/credential leak detected.
- Private runtime integrity: 4/4 immutable modules verified.
- AC v2.1.2: self-test 8/8, privacy/scope 5/5, extended lifecycle/stability 10/10.

Seven Node tests were skipped for known workspace limitations: six strict environment-inventory tests because `acorn` is declared but not installed in this source-only workspace, and one private-runtime import test because the Baileys peer dependency is not installed. No test failed. Live VPS behavior, actual WhatsApp account state, production NADI heartbeat, and production provider health remain NOT_VERIFIED until deployment and operator-side observation.
