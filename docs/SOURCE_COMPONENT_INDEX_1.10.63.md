# Source Component Index — Ocha v1.10.63 / AC v2.1.2

## Paired source state

- Ocha package: `1.10.63`.
- Private Ocha runtime metadata: `1.10.63`; its four immutable implementation files remain byte-identical.
- Independent AC/NADI component: `2.1.2`, HTTP API v1; only `compatibleOchaVersion` metadata is paired to `1.10.63`.
- Workspace has no `.git`; commit identity and upstream synchronization are not established.

## Menu and button implementation map

| Component ID | Responsibility                                        | Exact source                                | Main exported function / class                                                                            | Related source                                                                 | Tests                                                                             | Status                                 |
| ------------ | ----------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | -------------------------------------- |
| MENU-001     | Active command discovery and main/category UI         | `src/plugins/general/menu.js`               | `buildMenuButtonModel()`, `sendInteractiveMenu()`, `sendMenuPage()`                                       | `src/core/plugin-loader.js`, `src/core/menu-renderer.js`                       | `test/menu-buttons.test.js`, `test/menu-serializer-builder.test.js`               | TESTED                                 |
| MENU-002     | Lumóra catalog shortcut                               | `src/plugins/general/order-lumora.js`       | default plugin `execute()`                                                                                | WhatsApp catalog URL, official website URL                                     | `test/menu-buttons.test.js`                                                       | REGISTERED in source                   |
| UI-001       | Native Flow payload adapter                           | `src/core/native-flow-ui.js`                | `sendNativeFlowCard()`, `sendWithButtonBuilder()`                                                         | private `helpers.js` ButtonBuilder; `src/private-runtime/public-serializer.js` | `test/native-flow-ui.test.js`                                                     | ADAPTER_READY / mocked contract tested |
| UI-002       | Public text-only fallback with secret-value redaction | `src/private-runtime/public-serializer.js`  | `TextButtonBuilder`, `summarizeInteractive()`                                                             | `src/lib/message-text.js`                                                      | `test/public-serializer-buttons.test.js`, `test/private-runtime.test.js`          | TESTED                                 |
| MENU-003     | Pseudonymous menu usage tracking                      | `src/core/menu-workload-tracker.js`         | `recordMenuCommandUsage()`, `recordMenuView()`, `setMenuAnalyticsPrivacy()`, `getMenuAnalyticsSnapshot()` | `src/core/storage-paths.js`, `src/core/plugin-execution.js`                    | `test/menu-workload-tracker.test.js`                                              | TESTED                                 |
| MENU-004     | Background recommendation scorer                      | `src/core/menu-recommendation-worker.js`    | `rankMenuRecommendations()`                                                                               | `node:worker_threads`                                                          | `test/menu-workload-tracker.test.js`                                              | TESTED                                 |
| MENU-005     | Command-usage event hook                              | `src/core/plugin-execution.js`              | `executeRegisteredPlugin()`                                                                               | `src/core/menu-workload-tracker.js`                                            | `test/menu-workload-tracker.test.js` and `test/plugin-execution-workload.test.js` | TESTED                                 |
| MENU-006     | Owner global analytics control                        | `src/plugins/owner/setmenu.js`              | `execute()`, `settingsSummary()`                                                                          | `src/config.js` config menu                                                    | `test/menu-settings.test.js`, `test/menu-design-settings.test.js`                 | OWNER_PRIVATE                          |
| TEST-001     | Public Message Test Lab directory bridge              | `src/plugins/owner/message-test-catalog.js` | `buildMessageTestMenuModel()`, `sendMessageTestMenu()`                                                    | `.private/ocha-private-runtime/src/plugins/owner/message-lab.js` (immutable)   | `test/message-lab-menu.test.js`                                                   | 16 tests preserved                     |
| RENDER-001   | Command text renderer                                 | `src/core/menu-renderer.js`                 | `buildMenuText()`, `getMenuStats()`                                                                       | active plugin descriptors                                                      | `test/menu-renderer.test.js`, `test/menu-settings.test.js`                        | TESTED                                 |

## Private source integrity

The following original/runtime pairs are retained byte-identically. Do not edit or format them:

| Private source                                                   | SHA-256                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| `.private/ocha-private-runtime/src/lib/helpers.js`               | `f653ff54a4936fb3615b0df29a6001ed651270d737c15300aebb860888224c40` |
| `.private/ocha-private-runtime/src/lib/freply.js`                | `6874b5655c3f194dc7ceea1d6512ae2b5a32bf14af5481ce63647f8ffbe733a2` |
| `.private/ocha-private-runtime/src/lib/serializ_simple.js`       | `dea18b22b6cfe635e222750b4742f4c43f1e483e36a018045d4142f1ede98ef8` |
| `.private/ocha-private-runtime/src/plugins/owner/message-lab.js` | `c47883b8cf6d6c3de18085d4e43a82c543768edd0df6782f52a97770fdd068c6` |

## AC maintenance boundary

Ocha v1.10.63 only changes UI, local aggregate usage data and recommendation scoring. No AC Python/NADI source was modified. Mood, affect, neuromodulation, deliberation, memory, heartbeat, workspace and NADI HTTP route behavior remain v2.1.2 unchanged. See `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.63.md`.
