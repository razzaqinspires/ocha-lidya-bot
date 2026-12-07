# Source Component Index — Ocha v1.10.72

This release maps the AI inbound-reply policy and NADI boundary changes. Existing command/provider registries are unchanged.

| Component ID  | Component                           | Source                                                                       | Relevant function / symbol                                 | Related source                                         | Test                                                          | Status                                          |
| ------------- | ----------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- | ----------------------------------------------- |
| AI-INTENT-01  | AI trigger and acknowledgement gate | `src/ai/engine.js`, `src/ai/response-quality.js`                             | `isAITrigger()`, `isAcknowledgementOnlyInput()`            | `src/core/dispatcher.js`, `src/core/auto-reactions.js` | `test/ai-trigger.test.js`, `test/ai-response-quality.test.js` | TESTED                                          |
| AI-DEDUP-01   | Duplicate model-turn guard          | `src/ai/turn-guard.js`                                                       | `AIInboundTurnGuard.inspect()`                             | `src/ai/engine.js:answerMessageUnlockedCore()`         | `test/ai-turn-guard.test.js`                                  | TESTED                                          |
| AI-QUALITY-01 | Generic output repair               | `src/ai/response-quality.js`, `src/ai/quoted-context.js`, `src/ai/engine.js` | `isGenericNonAnswerResponse()`, `repairGenericNonAnswer()` | provider chain and quoted reply chain                  | `test/ai-response-repair-integration.test.js`                 | TESTED                                          |
| AC-NADI-02    | Explicit non-persistent perception  | `src/runtime/consciousness-runtime.js`                                       | `perceiveConsciousness()`                                  | sibling AC `ac/server.py:/v1/perceive`                 | `test/nadi-runtime.integration.test.js`                       | TESTED locally; live VPS heartbeat NOT_VERIFIED |

## AI inbound lifecycle

```mermaid
flowchart TD
  A[WhatsApp messages.upsert] --> B[Dispatcher: registration, command and group policy]
  B --> C{Explicit AI trigger?}
  C -- No --> Z[No AI response]
  C -- Yes --> D{Standalone acknowledgement?}
  D -- Yes --> Z
  D -- No --> E[Coalesce adjacent messages]
  E --> F[Per-user conversation queue]
  F --> G[Deterministic local intents]
  G --> H{Model-bound turn?}
  H -- No --> I[Deliver local answer]
  H -- Yes --> J[30-second duplicate fingerprint]
  J --> K{Duplicate?}
  K -- Yes --> Z
  K -- No --> L[NADI /v1/perceive: sender scope, persist_stimulus=false]
  L --> M[Ocha provider chain]
  M --> N[Generic non-answer validation]
  N --> O{Repair needed?}
  O -- Yes --> P[One bounded repair attempt]
  O -- No --> Q[Deliver validated response]
  P --> R{Repair valid?}
  R -- Yes --> Q
  R -- No --> S[Contextual local fallback]
  S --> Q
```

## Compatibility and unchanged registries

- WhatsApp command names, aliases, permissions and command registry: unchanged.
- AI provider order and provider registry: unchanged.
- Serializer, database schema, conversation-vault format and NADI HTTP API v1: unchanged.
- AC v2.1.2 Python implementation and equations: unchanged; paired compatibility metadata is updated to Ocha v1.10.72.
