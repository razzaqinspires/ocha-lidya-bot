# Source Component Index — Ocha v1.10.70

This release index maps the files changed for the WhatsApp pairing and AC watcher recovery patch. The full module hierarchy remains in `docs/architecture/PROJECT_STRUCTURE.md`; the full command catalog remains in `docs/MENU_AND_COMMAND_REGISTRY.md` and `docs/COMMAND_REGISTRY_AUDIT_1.10.69.md`. No command descriptor, alias or provider was added by v1.10.70.

| Component ID | Component                           | Source                                                                     | Relevant function / symbol                                            | Related source                                                                         | Test                                    | Status                                     |
| ------------ | ----------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------ |
| WA-CONN-01   | Connection policy                   | `src/core/connection-policy.js`                                            | `shouldRequestPairingCode()`                                          | `src/index.js`                                                                         | `test/connection-policy.test.js`        | TESTED                                     |
| WA-CONN-02   | WhatsApp socket lifecycle           | `src/index.js`                                                             | `start()`, `connection.update` listener                               | `src/core/connection-policy.js`, `src/core/whatsapp-traffic-guard.js`                  | `test/connection-policy.test.js`        | SOURCE-REVIEWED; live pairing NOT_VERIFIED |
| AC-GIT-01    | Independent AC Git sync watcher     | `src/core/ac-auto-git-sync.js`                                             | `startAcAutoGitSync()`, watcher callbacks, `AC_WATCH_QUIET_WINDOW_MS` | `src/core/ac-git-policy.js`, `src/core/git-auth-policy.js`, `src/core/file-watcher.js` | `test/ac-auto-git-sync.test.js`         | TESTED                                     |
| AC-NADI-01   | External NADI component integration | `src/runtime/nadi-component.js` and `src/runtime/consciousness-runtime.js` | External HTTP API v1 client and lifecycle                             | sibling `../artificial-consciousness-component`                                        | `test/nadi-runtime.integration.test.js` | UNCHANGED; live heartbeat NOT_VERIFIED     |
| PRIVATE-01   | Immutable private runtime           | `.private/ocha-private-runtime/`                                           | manifest verification and host bridge                                 | `scripts/install-private-runtime.js`                                                   | private runtime integrity check         | PRESERVED 4/4 immutable modules            |

## Detailed behavior map

### Pairing request

`connection.update` → `shouldRequestPairingCode()` → bounded `sock.requestPairingCode()` → terminal output. If request fails and a current QR payload was received, Ocha renders a QR fallback. A successful pairing code is not an SMS OTP and must be treated as a temporary login secret.

### AC source sync isolation

Chokidar watcher event → async Git ignore inspection → bounded debounce (`AC_WATCH_QUIET_WINDOW_MS`) → AC sync attempt. Any rejected watcher callback is handled locally and logged; it cannot intentionally bubble to the process-level exception handler.

## Registry and compatibility

- Command descriptor registry: unchanged; no collision changes expected.
- Provider registry and order: unchanged.
- Database schema and serializer: unchanged.
- AC component: v2.1.2, NADI HTTP API v1, external sibling source base; Python source unchanged.
