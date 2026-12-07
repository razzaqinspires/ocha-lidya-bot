# Source Component Index — Ocha v1.10.73

This release adds a bounded WhatsApp Web revision recovery path for Baileys `405` disconnects. Existing command, alias, AI provider, serializer, database and NADI API registries are unchanged.

| Component ID        | Component                                  | Source                                                                                | Relevant function / symbol                                                                                            | Related source                             | Test                                                                         | Status                                                  |
| ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------- |
| WA-VERSION-01       | Live WhatsApp Web revision validation      | `src/core/whatsapp-web-version-policy.js`                                             | `normalizeLatestWhatsAppWebVersion()`, `formatWhatsAppWebVersion()`                                                   | Baileys `fetchLatestWaWebVersion()`        | `test/whatsapp-web-version-policy.test.js`                                   | TESTED                                                  |
| WA-405-RECOVERY-01  | Bounded 405 revision recovery              | `src/index.js`                                                                        | `fetchCompatibleWhatsAppWebVersion()`, `refreshCompatibleWhatsAppWebVersion()`, `recoverWhatsAppWebVersionAfter405()` | `scheduleReconnect()`, `connection.update` | `test/whatsapp-web-version-policy.test.js`, `test/connection-policy.test.js` | TESTED at policy level; live VPS handshake NOT_VERIFIED |
| WA-AUTH-BOUNDARY-01 | Preserve session for 405                   | `src/index.js`, `src/core/connection-policy.js`, `src/core/whatsapp-auth-recovery.js` | 401-only `shouldRecoverInvalidSession()` and 405-specific recovery branch                                             | Full multi-file auth directory             | `test/whatsapp-auth-recovery.test.js`                                        | TESTED                                                  |
| AC-NADI-02          | Independent consciousness runtime boundary | `src/runtime/consciousness-runtime.js`, `src/runtime/nadi-component.js`               | `perceiveConsciousness()` and sidecar lifecycle                                                                       | sibling AC `ac/server.py:/v1/perceive`     | `test/nadi-runtime.integration.test.js`                                      | Preserved; source unchanged                             |

## Runtime decision path

```mermaid
flowchart TD
  A[Baileys connection.update close] --> B{statusCode 405?}
  B -- No --> C[Existing disconnect/auth policy]
  B -- Yes --> D[Single-flight live WA Web metadata refresh]
  D --> E{isLatest true and valid 3-part revision?}
  E -- No --> H[Stop automatic reconnect; preserve auth]
  E -- Yes --> F{Different from rejected live revision and within bound?}
  F -- No --> H
  F -- Yes --> G[Cache revision, log source, schedule one bounded reconnect]
  G --> I[Create next Baileys socket using validated version]
```

## Compatibility and unchanged registries

- WhatsApp command names, aliases, permissions and command registry: unchanged.
- AI provider order and provider registry: unchanged.
- Serializer, database schema, conversation-vault format and NADI HTTP API v1: unchanged.
- AC v2.1.2 Python implementation and equations: unchanged; paired compatibility metadata is updated to Ocha v1.10.73.
- `405`, `403`, `408`, `428`, `440`, and `503` do not authorize auth-file deletion. Only the pre-existing bounded explicit-401 quarantine policy remains available.
