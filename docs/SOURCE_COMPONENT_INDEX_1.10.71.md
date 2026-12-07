# Source Component Index — Ocha v1.10.71

This release index maps the source touched by stable WhatsApp pairing, authentication recovery, and runtime handoff protection. The complete module hierarchy remains in `docs/architecture/PROJECT_STRUCTURE.md`; the command and provider registries remain unchanged.

| Component ID  | Component                           | Source                                                                  | Relevant function / symbol                                               | Related source                                                | Test                                    | Status                                 |
| ------------- | ----------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------- | --------------------------------------- | -------------------------------------- |
| WA-AUTH-01    | Pairing transport readiness         | `src/core/whatsapp-auth-recovery.js`                                    | `waitForWhatsAppWebSocketStable()`, `clearUncommittedPairingArtifacts()` | `src/index.js`, `src/core/connection-policy.js`               | `test/whatsapp-auth-recovery.test.js`   | TESTED                                 |
| WA-AUTH-02    | Invalid auth recovery policy        | `src/core/connection-policy.js`                                         | `shouldRecoverInvalidSession()`                                          | `src/index.js`                                                | `test/connection-policy.test.js`        | TESTED                                 |
| WA-AUTH-03    | Safe session quarantine             | `src/core/whatsapp-auth-recovery.js`                                    | `quarantineWhatsAppAuthDirectory()`                                      | `src/index.js`, `data/operations/whatsapp-auth-recovery.json` | `test/whatsapp-auth-recovery.test.js`   | TESTED                                 |
| WA-RUNTIME-01 | Source handoff gate                 | `src/core/runtime-handoff-policy.js`                                    | `evaluateAutomaticRuntimeHandoff()`                                      | `src/index.js`, `src/core/plugin-loader.js`                   | `test/runtime-handoff-policy.test.js`   | TESTED                                 |
| AC-GIT-01     | Independent AC Git sync watcher     | `src/core/ac-auto-git-sync.js`                                          | `startAcAutoGitSync()`, `AC_WATCH_QUIET_WINDOW_MS`                       | `src/core/ac-git-policy.js`, `src/core/file-watcher.js`       | `test/ac-auto-git-sync.test.js`         | TESTED; remote Git auth NOT_VERIFIED   |
| AC-NADI-01    | External NADI component integration | `src/runtime/nadi-component.js`, `src/runtime/consciousness-runtime.js` | NADI HTTP API v1 client/lifecycle                                        | sibling `../artificial-consciousness-component`               | `test/nadi-runtime.integration.test.js` | UNCHANGED; live heartbeat NOT_VERIFIED |
| PRIVATE-01    | Immutable private runtime           | `.private/ocha-private-runtime/`                                        | manifest verification and host bridge                                    | `scripts/install-private-runtime.js`                          | private runtime integrity test          | PRESERVED; metadata paired to 1.10.71  |

## Pairing and recovery flow

```mermaid
flowchart TD
  A[Baileys connecting or QR event] --> B[Wait for native WebSocket OPEN]
  B --> C{OPEN stable for 5 seconds?}
  C -- No --> D[Defer; preserve auth state]
  C -- Yes --> E[requestPairingCode once]
  E --> F{Request result}
  F -- Success --> G[Print temporary code]
  F -- 428 --> H[Clear provisional me/pairingCode only]
  H --> I{Same socket still OPEN?}
  I -- Yes --> J[Wait 5 seconds; one retry]
  I -- No --> K[Wait for socket lifecycle/reconnect]
  J --> E
  F -- Other error --> L[Log bounded diagnostic; preserve auth]
  G --> M[Phone confirms linked device]
  M --> N[connection open verifies pairing]
```

## Authentication recovery policy

- `401` is the only disconnect status that can authorize auth-directory quarantine. Recovery must be enabled and there must be registered or partial auth material.
- The entire multi-file auth directory is renamed to `sessions/ocha-lidya.invalid-*`; it is not deleted. A clean directory is created only after the rename succeeds.
- The recovery ledger enforces a 15-minute cooldown and the process allows one automatic recovery. Invalid/corrupt ledger state fails closed.
- `403`, `405`, `408`, `428`, `440`, and `503` preserve the session. The string `Connection Failure` alone is not a reset criterion.
- Quarantine refuses filesystem roots, application root, paths outside the app root, symlink auth paths, and an external ledger path.

## Source handoff protection

A source batch cannot replace the Node process while the socket is unauthenticated, pairing, reconnecting, or in auth recovery. Batches above 12 files are manual-restart-only. A small core batch is eligible only after the socket has been authenticated and stable for 90 seconds.

## Registry and compatibility

- Command registry: unchanged; no new command or alias.
- Provider registry/order: unchanged.
- Serializer, database schema, and outbound traffic guard: unchanged.
- AC component: v2.1.2, NADI HTTP API v1; Python source/equations unchanged. Only paired compatibility metadata advances to Ocha v1.10.71.
