# AI Response Quality and Inbound Reply Policy — Ocha v1.10.72

## Purpose

Prevent unsolicited replies to standalone acknowledgements, repeated model invocations for duplicate turns, and generic provider output that does not answer the user's message.

## Inbound intent gate

`src/ai/response-quality.js:isAcknowledgementOnlyInput()` recognizes standalone acknowledgements and delivery confirmations such as “terima kasih”, “oke”, “siap”, “noted”, and “sudah saya kirim”. `src/ai/engine.js:isAITrigger()` excludes these before dispatching the AI lane in private chats and group mentions. A concrete request appended to the acknowledgement remains eligible. Pure greetings retain the deterministic local greeting path. “Lanjutkan” remains an explicit continuation and is not suppressed.

## Duplicate model-turn guard

`src/ai/turn-guard.js` exports `AIInboundTurnGuard`. It keeps a bounded in-memory map (5,000 entries) for a 30-second window. The fingerprint combines chat, sender, quoted parent ID, and normalized text. The guard is applied only after deterministic local intents have been handled, so repeated identity, greeting, memory and command-directory requests remain available. No message content is persisted by the guard.

## Model output repair

Known generic outputs include “Tidak ada permintaan yang terdeteksi”, “Silakan beri pertanyaan atau permintaan Anda”, “Siap membantu”, and receipt-style messages such as “Terima kasih, saya mencatat pesan Anda”. For a substantive or quoted user turn, Ocha performs one repair attempt on the same provider where possible, at lower temperature, within the original job deadline. If the repaired output is still generic or the repair fails, Ocha uses a contextual fallback. Provider errors remain silent to the user while maintenance handling is active.

## NADI integration boundary

Only eligible model-bound turns reach NADI perception. Ocha sends a sender-scoped stimulus to `/v1/perceive` with `consent_granted: true` for the explicit inbound request and `persist_stimulus: false`. The NADI endpoint enforces non-persistence of raw stimulus text. NADI returns affect/operational state used as bounded response-style context; it is not the inbound intent classifier, command dispatcher, permission authority, or outbound message scheduler. NADI unavailability is non-fatal.

## Validation

- `test/ai-trigger.test.js`: acknowledgement gate, normal request pass-through and existing private/group trigger rules.
- `test/ai-response-quality.test.js`: acknowledgement classification and generic-output detection.
- `test/ai-turn-guard.test.js`: duplicate suppression, sender/quote isolation and expiry.
- `test/ai-response-repair-integration.test.js`: one repair attempt and local fallback.
- `test/nadi-runtime.integration.test.js`: Ocha-to-NADI HTTP API v1 integration.

## Limitations

The acknowledgement vocabulary and generic-output patterns are deterministic heuristics, not a general semantic classifier. They are intentionally conservative and should be expanded only with representative false-positive/false-negative tests. The duplicate guard is process-local and does not coordinate across multiple Ocha processes; production must continue to run a single bot process against one WhatsApp auth directory.
