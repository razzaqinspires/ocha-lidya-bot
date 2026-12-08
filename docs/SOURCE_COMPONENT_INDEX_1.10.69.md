# Source Component Index — Ocha v1.10.69 / AC v2.1.2

## Paired source state

- Ocha package: `1.10.68`.
- Private Ocha runtime metadata: `1.10.68`; its four immutable implementation files remain byte-identical.
- Independent sibling AC/NADI component: `2.1.2`, HTTP API v1; only `compatibleOchaVersion` metadata is paired to `1.10.68`. AC Python source is excluded from the Ocha operator ZIP.
- Workspace has no `.git`; commit identity and upstream synchronization are not established.

## WhatsApp outbound governance and observability

| Component ID | Responsibility | Exact source | Main exported function / class | Related source | Tests | Status |
|---|---|---|---|---|---|---|
| WTG-001 | Outbound policy, duplicate suppression, pause/circuit state and redacted audit | `src/core/whatsapp-traffic-guard.js` | `initializeWhatsAppTrafficGuard()`, `wrapWhatsAppSocket()`, `pauseWhatsAppOutbound()`, `resumeWhatsAppOutbound()`, `getWhatsAppTrafficSnapshot()` | `src/config.js`, `src/index.js`, `src/core/plugin-execution.js` | `test/whatsapp-traffic-guard.test.js` | TESTED |
| WTG-002 | Global fetch source/host monitoring and named background task accounting | `src/core/whatsapp-traffic-guard.js` | `installFetchObserver()`, `runMonitoredBackgroundTask()` | `src/runtime/background-startup.js`, `src/runtime/consciousness-runtime.js`, `src/ai/model-catalog-worker-manager.js`, `src/core/auto-git-sync.js`, `src/core/ac-auto-git-sync.js`, `src/rental/runtime.js` | `test/whatsapp-traffic-guard.test.js` | TESTED (instrumented paths only) |
| WTG-003 | Owner controls and correlated WhatsApp/AC health view | `src/plugins/owner/guard.js` | plugin `execute()` for `.guard traffic status|pause|resume` | `src/runtime/kernel-telemetry.js`, `src/runtime/consciousness-runtime.js` | import/syntax check; traffic guard tests | OWNER_PRIVATE / TESTED (source import) |
| WTG-004 | Broadcast fail-closed without recipient opt-in ledger | `src/plugins/general/broadcast.js` | plugin `execute()` | existing entitlement gate | `test/broadcast-command.test.js` | TESTED; sends disabled |

## Menu and button implementation map

| Component ID | Responsibility | Exact source | Main exported function / class | Related source | Tests | Status |
|---|---|---|---|---|---|---|
| MENU-001 | Active command discovery and main/category UI | `src/plugins/general/menu.js` | `buildMenuButtonModel()`, `sendInteractiveMenu()`, `sendMenuPage()` | `src/core/plugin-loader.js`, `src/core/menu-renderer.js` | `test/menu-buttons.test.js`, `test/menu-serializer-builder.test.js` | TESTED |
| MENU-002 | Lumóra catalog shortcut | `src/plugins/general/order-lumora.js` | default plugin `execute()` | WhatsApp catalog URL, official website URL | `test/menu-buttons.test.js` | REGISTERED in source |
| UI-001 | Native Flow payload adapter | `src/core/native-flow-ui.js` | `sendNativeFlowCard()`, `sendWithButtonBuilder()` | private `helpers.js` ButtonBuilder; `src/private-runtime/public-serializer.js` | `test/native-flow-ui.test.js` | ADAPTER_READY / mocked contract tested |
| UI-002 | Public text-only fallback with secret-value redaction | `src/private-runtime/public-serializer.js` | `TextButtonBuilder`, `summarizeInteractive()` | `src/lib/message-text.js` | `test/public-serializer-buttons.test.js`, `test/private-runtime.test.js` | TESTED |
| MENU-003 | Pseudonymous menu usage tracking | `src/core/menu-workload-tracker.js` | `recordMenuCommandUsage()`, `recordMenuView()`, `setMenuAnalyticsPrivacy()`, `getMenuAnalyticsSnapshot()` | `src/core/storage-paths.js`, `src/core/plugin-execution.js` | `test/menu-workload-tracker.test.js` | TESTED |
| MENU-004 | Background recommendation scorer | `src/core/menu-recommendation-worker.js` | `rankMenuRecommendations()` | `node:worker_threads` | `test/menu-workload-tracker.test.js` | TESTED |
| MENU-005 | Command-usage event hook | `src/core/plugin-execution.js` | `executeRegisteredPlugin()` | `src/core/menu-workload-tracker.js` | `test/menu-workload-tracker.test.js` and `test/plugin-execution-workload.test.js` | TESTED |
| MENU-006 | Owner global analytics control | `src/plugins/owner/setmenu.js` | `execute()`, `settingsSummary()` | `src/config.js` config menu | `test/menu-settings.test.js`, `test/menu-design-settings.test.js` | OWNER_PRIVATE |
| TEST-001 | Public Message Test Lab directory bridge | `src/plugins/owner/message-test-catalog.js` | `buildMessageTestMenuModel()`, `sendMessageTestMenu()` | `.private/ocha-private-runtime/src/plugins/owner/message-lab.js` (immutable) | `test/message-lab-menu.test.js` | 16 tests preserved |
| RENDER-001 | Command text renderer | `src/core/menu-renderer.js` | `buildMenuText()`, `getMenuStats()` | active plugin descriptors | `test/menu-renderer.test.js`, `test/menu-settings.test.js` | TESTED |


## Registration, Premium and broadcast implementation map

| Component ID | Responsibility | Exact source | Main exported function / class | Related source | Tests | Status |
|---|---|---|---|---|---|---|
| USER-000 | Explicit pre-registration command allow-list | `src/core/registration-policy.js` | `isRegistrationCommandAllowed()`, `registrationRequiredMessage()` | `src/core/dispatcher.js` | `test/registration-policy.test.js` | TESTED |
| USER-001 | Registration gate before plugin/AI routing | `src/core/dispatcher.js` | `dispatch()` registration preflight | `src/ai/user-profiles.js`, `src/plugins/general/menu.js` | `test/registration-premium.test.js` (profile), command inventory | IMPLEMENTED; host runtime test pending |
| USER-002 | Self-service registration | `src/plugins/general/register.js` | default plugin `execute()` | `src/ai/user-profiles.js`, `src/core/identity.js`, `src/core/native-flow-ui.js` | `test/registration-premium.test.js` | REGISTERED / service tested |
| USER-003 | Single encrypted account and entitlement profile | `src/ai/user-profiles.js` | `isUserRegistered()`, `registerUserProfile()`, `getPremiumStatus()`, `grantPremiumEntitlement()`, `revokePremiumEntitlement()`, `consumePremiumTokens()`, `consumePremiumWebsiteSlot()` | `src/ai/user-vault.js`, `src/core/repository.js` | `test/registration-premium.test.js` | TESTED |
| PREM-000 | Generic command-level Premium gate and token-cost metadata | `src/core/premium-command-policy.js` | `authorizePremiumCommand()`, `refundPremiumCommandCost()` | `src/core/plugin-execution.js` | `test/registration-premium.test.js` | TESTED |
| PREM-001 | Package plans, invoice lifecycle, evidence persistence, approvals | `src/premium/service.js` | `getPremiumPlans()`, `updatePremiumPlan()`, `createPremiumOrder()`, `reportPremiumPayment()`, `savePremiumEvidence()`, `approvePremiumOrder()`, `rejectPremiumOrder()` | `src/core/repository.js`, `src/core/storage-paths.js`, `src/rental/payment-methods.js` | `test/registration-premium.test.js` | TESTED at service level |
| PREM-002 | Premium carousel, payment picker, CTA-copy, Owner controls | `src/plugins/general/premium.js` | default plugin `execute()`, `sendPlanCarousel()`, `sendPaymentMethodPicker()`, `sendPaymentInstructions()` | `src/core/native-flow-ui.js`, `assets/premium/*.png`, existing QRIS asset | `test/registration-premium.test.js`; live UI NOT_VERIFIED | REGISTERED; price config pending |
| PREM-003 | Broadcast descriptor retained but execution fails closed pending recipient opt-in ledger | `src/plugins/general/broadcast.js` | default plugin `execute()` | `src/ai/user-profiles.js` (existing entitlement gate) | `test/broadcast-command.test.js` | TESTED; message delivery disabled |
| WEB-001 | Premium Website Builder slot and feature-credit gate | `src/rental/website-sites.js` | `resolveWebsiteAccess()`, `createWebsiteSite()`, `updateWebsiteSite()`, `createWebsitePost()`, `publishWebsiteSite()`, `createWebsiteEditorSession()`, `createWebsiteShareCard()` | `src/ai/user-profiles.js`, existing rental and verification services | `test/website-premium-access.test.js`, existing website tests | TESTED |

## Premium artwork and persistence

- Three carousel artwork files: `assets/premium/pratama.png`, `assets/premium/profesional.png`, `assets/premium/ultimate.png`.
- Private proof files are written under the application data root at `private/premium-evidence/` with restrictive directory/file modes; invoice metadata stores file names, not raw payment credentials.
- Premium plan settings and invoices use the existing append-only JSONL repository namespaces `premium.settings`, `premium.order`, and `premium.audit`. User entitlement fields stay in the encrypted per-user profile.
- Default package prices are `null` until Owner sets a 30-day price. Package defaults: 100/300/600 feature credits, 1/2/3 website slots, 5/15/30 broadcast tokens, all 30-day default duration.

## Private source integrity

The following original/runtime pairs are retained byte-identically. Do not edit or format them:

| Private source | SHA-256 |
|---|---|
| `.private/ocha-private-runtime/src/lib/helpers.js` | `f653ff54a4936fb3615b0df29a6001ed651270d737c15300aebb860888224c40` |
| `.private/ocha-private-runtime/src/lib/freply.js` | `6874b5655c3f194dc7ceea1d6512ae2b5a32bf14af5481ce63647f8ffbe733a2` |
| `.private/ocha-private-runtime/src/lib/serializ_simple.js` | `dea18b22b6cfe635e222750b4742f4c43f1e483e36a018045d4142f1ede98ef8` |
| `.private/ocha-private-runtime/src/plugins/owner/message-lab.js` | `c47883b8cf6d6c3de18085d4e43a82c543768edd0df6782f52a97770fdd068c6` |

## AC maintenance boundary

Ocha v1.10.69 adds user registration, Premium billing and quotas; no AC Python/NADI source was modified. Mood, affect, neuromodulation, deliberation, memory, heartbeat, workspace and NADI HTTP route behavior remain v2.1.2 unchanged. See `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.68.md`.


## Startup and synchronization reliability map

| Component ID | Responsibility | Exact source | Main contract | Tests | Status |
|---|---|---|---|---|---|
| BOOT-001 | Manual-only Ollama installation/check | `scripts/bootstrap/llama-runtime.js` | Explicit `llama:install` / `llama:check`; never called at startup | `test/llama-runtime.test.js` | TESTED |
| GIT-001 | Shared GitHub auth classification and bounded retry policy | `src/core/git-auth-policy.js` | `classifyGitAccessFailure()`, `isGitCredentialFailure()`, `getGitSyncRetryDelayMs()` | `test/git-auth-policy.test.js` | TESTED |
| GIT-002 | Ocha Auto Git Sync remote preflight and auth circuit breaker | `src/core/auto-git-sync.js` | root/branch/remote/PAT check before watcher/staging | `test/git-auth-policy.test.js` plus source checks | IMPLEMENTED; host credential test pending |
| GIT-003 | Independent AC source Auto Git Sync preflight | `src/core/ac-auto-git-sync.js` | nested root and PAT checked independently of NADI | `test/ac-auto-git-sync.test.js` | IMPLEMENTED; nested clone optional |
| WA-001 | One-time current WhatsApp Web revision negotiation and diagnostics | `src/index.js`, `src/core/connection-policy.js` | `fetchLatestWaWebVersion()` bounded lookup; first socket uses pinned Baileys revision; sanitized 403 metadata | `test/connection-policy.test.js` | TESTED at policy/contract level; VPS handshake pending |
| BOOT-002 | Isolated optional startup task runner | `src/runtime/background-startup.js` | `launchBackgroundStartupTasks(tasks, { logger })`; starts each task independently and redacts arbitrary error messages | `test/background-startup.test.js`, `test/bootstrap-agent.test.js` | TESTED |
| BOOT-003 | Deferred runtime lifecycle facade for optional integrations | `src/runtime/deferred-runtime.js` | `createDeferredRuntime(startRuntime)`; lazy single-flight start; buffers pause/resume; forwards flush/close | `test/deferred-runtime.test.js`, `test/bootstrap-agent.test.js` | TESTED |
| BOOT-004 | WhatsApp reconnect timer liveness | `src/index.js` | `scheduleReconnect(code)`; referenced backoff timer; same-process retry | `test/connection-policy.test.js` | TESTED at policy/contract level; live socket pending |
| BOOT-005 | Non-blocking Nexora host, NADI, Code Lab, Auto Git Sync, and rental services | `src/index.js` | `launchBackgroundStartupTasks()` invokes optional initializers after first socket attempt | `test/bootstrap-agent.test.js`, `test/background-startup.test.js`, `test/deferred-runtime.test.js` | TESTED statically / mocked; host VPS startup NOT_VERIFIED |

AC component remains v2.1.2 / NADI HTTP API v1. No Python component source or model algorithm changed. See `docs/STARTUP_DIAGNOSTICS_AND_RECOVERY_1.10.68.md`.

## v1.10.69 startup ordering

Normal npm startup and `src/index.js` do not invoke Ollama. The local Llama provider remains the final provider after remote providers and ChatNivo; model weights must be preinstalled. See `LLAMA_LAZY_FALLBACK_1.10.68.md`.


## AI Model Catalog worker lifecycle — local candidate patch

| Component ID | Responsibility | Exact source | Main contract | Tests | Status |
|---|---|---|---|---|---|
| AI-WORKER-001 | Shared exclusive process lock, process-start identity, safe stale recovery | `src/ai/process-lock.js` | `readProcessIdentity()`, `acquireProcessLock()`, `isProcessIdentityAlive()`, `isProcessIdentityVerifiedAlive()` | `test/ai-model-catalog-worker-lifecycle.test.js` | Candidate; focused tests passed |
| AI-WORKER-002 | Detached worker lifecycle, early heartbeat, startup timeout, graceful cleanup | `src/ai/model-catalog-worker.js` | `main()`, `writeStatus()`, `heartbeat()`, `cleanup()` | `test/ai-model-catalog-worker-lifecycle.test.js` (contract tests); live worker integration pending | Candidate; runtime integration not verified |
| AI-WORKER-003 | IPC startup handshake and crash supervision | `src/ai/model-catalog-worker-manager.js` | `ensureModelCatalogWorkerStarted()`, `evaluateModelCatalogWorkerStatus()`, `startModelCatalogWorkerSupervisor()`, `stopModelCatalogWorkerSupervisor()` | `test/ai-model-catalog-worker-lifecycle.test.js` | Candidate; focused health-gating tests passed |
| AI-WORKER-004 | Refresh lock ownership validation and health telemetry | `src/ai/model-catalog.js` | `acquireCatalogLock()`, `refreshModelCatalog()`, `readDetachedWorkerStatus()`, `getModelCatalogStatus()` | `test/ai-model-catalog.test.js`, `test/ai-model-catalog-worker-lifecycle.test.js` | Candidate; catalog regression passed |
| AI-WORKER-005 | Owner-facing lifecycle and health status formatting | `src/ai/model-catalog-worker-status.js` | `formatModelCatalogWorkerStatus()` | `src/plugins/owner/aimodels.js`, `src/plugins/owner/aistatus.js`; lifecycle test | Candidate; formatter tested |

No command, plugin, provider, alias, or command-registry entry is added. No AC/NADI source is changed. The candidate is based on v1.10.69 and must be rebased to the current VPS source before release.


## WhatsApp transport startup — v1.10.69

The startup implementation is mapped in BOOT-002 through BOOT-005 above. In addition, `scripts/diagnose-whatsapp.js` exposes `npm run wa:diagnose` for local prerequisite checks; it does not create a socket or mutate credentials. Local diagnostic syntax and execution were checked in this workspace, while the actual target host still needs the operator run. The main socket is not awaited on optional GitHub, rental, Nexora, NADI, or Code Lab services. Reconnect retries retain a referenced timer and the existing terminal disconnect policy.
