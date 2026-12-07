# Source Component Index — Ocha v1.10.74

Baseline is the supplied v1.10.73 operator source archive, not a verified GitHub/VPS HEAD.

| Component ID   | Component                                  | Source                                                                    | Relevant function / symbol                                                                            | Related source                             | Test                                                                             | Status                                                       |
| -------------- | ------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| WTG-DIAG-01    | Structured pause provenance                | `src/core/whatsapp-traffic-guard.js`                                      | `applyPauseState()`, `expireCircuitIfNeeded()`, `pauseWhatsAppOutbound()`, `resumeWhatsAppOutbound()` | `src/index.js` connection-close policy     | `test/whatsapp-traffic-guard.test.js`                                            | TESTED                                                       |
| WTG-DIAG-02    | Bounded diagnostic audit projection        | `src/core/whatsapp-traffic-guard.js`                                      | `readRecentWhatsAppTrafficAudit()`, `getWhatsAppTrafficSnapshot()`                                    | `data/operations/whatsapp-traffic.jsonl`   | `test/whatsapp-traffic-guard.test.js`                                            | TESTED                                                       |
| WTG-DIAG-03    | Owner command presentation                 | `src/plugins/owner/guard.js`                                              | `execute()` traffic `diagnose` / `history` branches; `formatJakartaTime()`                            | existing `.guard` descriptor               | `test/menu-real-plugin-inventory.test.js`; `test/whatsapp-traffic-guard.test.js` | TESTED at source/core level; live command NOT_VERIFIED       |
| WTG-DIAG-04    | Connection rejection source classification | `src/index.js`                                                            | `connection.update` close handler invoking `pauseWhatsAppOutbound()`                                  | `src/core/whatsapp-traffic-guard.js`       | `test/connection-policy.test.js`; traffic guard tests                            | TESTED at syntax/source level; live 401/403/440 NOT_VERIFIED |
| AC-BOUNDARY-01 | NADI/AC privacy and operational boundary   | `src/runtime/consciousness-runtime.js`, `src/runtime/kernel-telemetry.js` | `getConsciousnessStatus()`, `getKernelTelemetrySnapshot()`                                            | independent AC v2.1.2 via NADI HTTP API v1 | `test/nadi-runtime.integration.test.js`                                          | PRESERVED; no AC source/API change                           |

## Runtime data flow

```mermaid
flowchart TD
  A[Baileys connection.update or send failure] --> B[Traffic guard pause classification]
  C[Owner .guard traffic pause] --> B
  B --> D[Atomic state JSON write]
  B --> E[Redacted JSONL audit]
  F[.guard traffic diagnose/history] --> G[Read state snapshot]
  F --> H[Flush and read bounded audit projection]
  G --> I[Owner-facing diagnostics]
  H --> I
  J[Rate-limit deadline reached] --> K[auto_resumed transition]
  K --> D
  K --> E
```

## Command registry result

The plugin remains canonical command `guard`, aliases `commandguard` and `antispam`, with `ownerOnly: true` and `privateOnly: true`. The new terms `diagnose` and `history` are nested subcommands, not canonical commands or aliases. No command registry entry or menu entry is added. A standalone `.doctor` command is not registered.

## State contract

The persisted state adds optional pause provenance fields while preserving previous field names. Old state files are accepted without an explicit destructive migration. The snapshot exposes the metadata to the Owner control only. The audit projection remains an allow-list and excludes `chatRef` and payload details.
