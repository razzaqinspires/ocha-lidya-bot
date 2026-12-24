# Source Component Index — Ocha v1.10.80 candidate / AC v2.1.2

## Release delta

Ocha v1.10.80 candidate adds guarded process supervision and offline source-update transaction on top of the v1.10.79 candidate tree. The package version remains 1.10.77 until reconciliation. Ocha v1.10.77 adds a native Baileys transport watchdog, atomic runtime heartbeat with verified process identity, live WhatsApp status diagnostics, stale model-catalog worker lifecycle projection, and a Linux parent-death wrapper for the local NADI sidecar. A single-instance PM2 profile is supplied for external process supervision. The Owner-private fast-forward Git pull and its dual auto-push maintenance locks from v1.10.76 remain. AC Python source and NADI HTTP API v1 remain unchanged; only compatibility metadata is paired to Ocha v1.10.77.

| Component ID | Component | Source | Relevant functions | Related modules | Tests | Status |
|---|---|---|---|---|---|---|
| GIT-PULL-CMD-01 | Owner Git update command | `src/plugins/owner/gitpull.js` | `execute`, `formatAutoPush`, `formatFailure` | plugin loader, `src/core/git-pull-update.js` | `test/gitpull-command-security.test.js` | `TESTED`; Owner/private/hidden |
| GIT-PULL-SVC-01 | Ocha Git pull service | `src/core/git-pull-update.js` | `createOchaGitPullService`, `inspectRepository`, `readWorktree`, `runGit`, `createAskPass`, `pull`, `status` | `git-auth-policy.js`, `git-utils.js`, `auto-push-runtime.js` | `test/git-pull-update.test.js` | `TESTED` |
| GIT-PUSH-GATE-01 | Shared auto-push policy and maintenance coordinator | `src/core/git-sync-policy.js` | `canScheduleAutoGitSync`, `canRunAutoGitSync`, `lockAndDrainAutoGitServices`, `releaseAutoGitMaintenanceLock` | `auto-git-sync.js`, `ac-auto-git-sync.js` | `test/git-sync-policy.test.js` | `TESTED` |
| GIT-PUSH-ORCH-01 | Dual-lane maintenance coordinator | `src/core/auto-push-runtime.js` | `pauseForRemoteUpdate`, `resumeAfterRemoteUpdate`, `getStatus` | Ocha + AC sync services | `test/git-pull-update.test.js`, auto-push tests | `TESTED` |
| GIT-PUSH-OCHA-01 | Ocha auto-push lane lock | `src/core/auto-git-sync.js` | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume` | source watcher, Git publication firewall | `test/git-sync-policy.test.js`, auto Git Sync suite | `TESTED` |
| GIT-PUSH-AC-01 | AC auto-push lane lock | `src/core/ac-auto-git-sync.js` | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume` | sibling AC Git root | AC auto-sync tests and policy tests | `TESTED` |
| GIT-SOURCE-LOCK-01 | Transactional source-watcher maintenance gate | `src/core/source-update-lock.js`, `src/core/plugin-loader.js` | `createSourceWatcherMaintenanceGate`, `acquireSourceWatcherMaintenanceLock`, pending/flushing checks, delayed batch flush | Git pull service | `test/source-update-lock.test.js`, `test/git-pull-update.test.js` | `TESTED` |
| GIT-PUSH-CTRL-01 | Auto-push status visibility | `src/plugins/owner/autopush.js` | `formatStatus`, `execute` | `auto-push-runtime.js` | `test/menu-real-plugin-inventory.test.js`, auto-push tests | `TESTED` |
| WA-WATCHDOG-01 | WhatsApp transport watchdog | `src/core/whatsapp-runtime-policy.js`, `src/index.js` | `evaluateWhatsAppSocketHealth`, `shouldRecoverMissingWhatsAppSocket`, `runWhatsAppRuntimeWatchdog`, `recoverUnhealthyWhatsAppSocket` | Baileys socket state, reconnect policy, intervention marker | `test/whatsapp-runtime-policy.test.js` | `TESTED`; bounded transport-only recovery; explicit native close takes precedence over stale CONNECTING state |
| WA-INCIDENT-01 | WhatsApp incident journal | `src/runtime/whatsapp-incident-journal.js`, `src/index.js` | `appendWhatsAppIncident`, `readRecentWhatsAppIncidents`, `recordWhatsAppIncident` | Baileys connection lifecycle, auth recovery | `test/whatsapp-incident-journal.test.js` | `TESTED` locally; bounded JSONL, allow-listed fields, read-only CLI |
| WA-AUTH-PATH-01 | Recovery ledger path validation | `src/core/whatsapp-auth-recovery.js` | `quarantineWhatsAppAuthDirectory`, ledger path validation | Auth recovery ledger, auth directory containment | `test/whatsapp-auth-recovery.test.js` | `TESTED` locally; rejects final ledger symlink and path overlap |
| WA-LIVENESS-01 | Runtime heartbeat and live status reader | `src/runtime/whatsapp-runtime-status.js` | `writeWhatsAppRuntimeStatus`, `readWhatsAppRuntimeStatus` | process identity, status file, `wa:diagnose`, runtime-status CLI | `test/whatsapp-runtime-status.test.js` | `TESTED`; process-identity verified |
| NADI-PARENT-01 | Local NADI parent-death adapter | `scripts/nadi-parent-guard.py`, `src/runtime/consciousness-runtime.js` | `_arm_parent_death_signal`, `launchSidecar`, `buildNadiEnvironment` | Linux `prctl`, Ocha PID/start ticks, separate AC CLI | `test/nadi-parent-guard.test.js` | `TESTED` on Linux; AC Python source unchanged |
| PROCESS-SUPERVISOR-01 | Single-instance PM2 supervisor | `ecosystem.config.cjs`, `scripts/pm2-start.sh` | `startOrReload`, `pm2 save` | PM2 fork mode, one runtime lock, host startup hook | PM2 profile inspection and syntax check | `TESTED` as configuration; live PM2 activation `NOT_VERIFIED` |
| WORKER-STATUS-01 | Model catalog stale lifecycle projection | `src/ai/model-catalog-worker-manager.js`, `src/ai/model-catalog.js` | `evaluateModelCatalogWorkerStatus`, `getModelCatalogWorkerRuntimeStatus`, `readDetachedWorkerStatus` | worker PID identity and heartbeat | `test/ai-model-catalog-worker-lifecycle.test.js` | `TESTED`; stale JSON no longer reports effective HEALTHY |
| AC-KERNEL-01 | Independent NADI kernel | `../artificial-consciousness-component/ac/kernel.py` | `Kernel` lifecycle, state locking and persistence | `ac/util.py`, `ac/ingat.py`, `ac/nadi.py` | sibling self-test and lifecycle tests | `PRESERVED`; source unchanged |

| RT-SUPERVISOR-CLI-01 | Guarded finite runtime supervisor CLI | `scripts/runtime-supervisor.js` | `inspect`, `summarize`, `waitForStartedProcess` | `process-inspection.js`, `supervisor-policy.js`, `pm2-start.sh` | `test/runtime-supervisor-policy.test.js` | `TESTED` as policy/CLI source; PM2 host activation `NOT_VERIFIED` |
| RT-PROC-INSPECT-01 | Ocha host process and runtime lock inspection | `src/runtime/process-inspection.js` | `inspectOchaHostProcesses`, `inspectOchaRuntimeLock`, `readPm2OchaEntries` | Linux `/proc`, `data/runtime/ocha-main.lock`, PM2 jlist | `test/runtime-supervisor-policy.test.js` (policy); host inventory runtime-only | `TESTED` for syntax; live host inventory `NOT_VERIFIED` |
| RT-SUPERVISOR-POLICY-01 | Pure supervisor state classification | `src/runtime/supervisor-policy.js` | `classifyRuntimeSupervisor` | process inventory, PM2 state, runtime lock | `test/runtime-supervisor-policy.test.js` | `TESTED` 8/8 |
| RT-UPDATE-POLICY-01 | Canonical source update gate | `src/runtime/update-policy.js` | `normalizeCanonicalRemote`, `parseStableVersion`, `compareStableVersions`, `dependencyContractChanged`, `evaluateUpdateGate` | canonical GitHub Ocha origin/main, package manifest | `test/update-policy.test.js` | `TESTED` 8/8 |
| RT-UPDATE-CLI-01 | Offline fast-forward update transaction | `scripts/update-transaction.js` | `readRepositoryState`, `inspectRuntimeStopped`, `validateUpdatedTree`, `writeUpdateLock`, CLI transaction | Git, temporary askpass, Git bundle, validation scripts | `test/update-policy.test.js` (gate); real Git transaction `NOT_VERIFIED` | `IMPLEMENTED`; GitHub/VPS integration `NOT_VERIFIED` |

## Update lifecycle and boundaries

Both auto-push writers and the transactional source watcher have distinct in-memory maintenance locks. Existing pending/flushing source batches block the pull; file events arriving during Git checkout are retained until the completed tree is verified.

```mermaid
flowchart LR
  O[Owner private chat] --> P[src/plugins/owner/gitpull.js]
  P --> S[src/core/git-pull-update.js]
  S --> R[src/core/auto-push-runtime.js]
  R --> G1[src/core/auto-git-sync.js]
  R --> G2[src/core/ac-auto-git-sync.js]
  G1 --> Q[src/core/git-sync-policy.js]
  G2 --> Q
  S --> A[Canonical Ocha origin/main]
  A --> S
  S --> R
  R --> G1
  R --> G2
```

The pull service changes only the Ocha Git root. The AC lane is temporarily locked because it shares the process-level auto-push runtime; AC repository files and Git history are not pulled or changed by `.gitpull`.

## Compatibility and source integrity

- No WhatsApp socket API, auth/session directory, serializer, database schema, provider registry, NADI endpoint, or AC numerical model is changed.
- Existing `.autopush` names and aliases remain unchanged. Its status output gains a `Git pull lock` field.
- Four private runtime source modules remain immutable and pass their manifest SHA-256/size validation. Only their package pairing metadata version is updated.
- Ocha and AC source roots remain separate. The Ocha release archive must not contain AC Python files.

## Related documents

- `docs/GIT_PULL_OWNER_UPDATE.md`
- `docs/AUTO_GIT_SYNC.md`
- `docs/AUTO_PUSH_TWO_REPOSITORIES.md`
- `docs/COMMAND_REGISTRY_AUDIT_1.10.77.md`
- `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.77.md`
- `docs/UPGRADE_TO_1.10.77.md`
- `docs/RELEASE_REPORT_1.10.77.md`

## Runtime reliability flow

```mermaid
flowchart TD
  PM2[PM2 single fork instance] --> NODE[Ocha Node runtime]
  NODE --> LOCK[Single-instance process lock]
  NODE --> WA[Baileys WhatsApp socket]
  WATCH[15s socket watchdog] --> WA
  NODE --> STATUS[10s atomic runtime heartbeat]
  STATUS --> LIVE[PID identity + heartbeat reader]
  NODE --> NADIWRAP[Linux NADI parent guard]
  NADIWRAP --> NADI[Independent AC/NADI Python process]
  NODE --> WORKER[AI model-catalog worker manager]
  WORKER --> WORKERSTATUS[Verified PID + heartbeat status]
```

The watchdog never uses an empty inbound-message interval as evidence of failure. A verified native WebSocket is the health source. Terminal authentication/account/session disconnect codes remain Owner-intervention states. The model-catalog worker is a separate detached Node process by design; its status is verified independently and does not prove the main WhatsApp process is alive. NADI status-poll log entries are Ocha background-task completions, not proof that a NADI worker is still alive after Ocha exits.

## v1.10.79 candidate delta

The incident journal is an Ocha-side operational evidence adapter. It does not modify AC/NADI state or receive message content. The companion AC source remains v2.1.2; no Python implementation or numerical model changed.


## v1.10.80 candidate release boundary

The new terminal updater must not be confused with the existing online `.gitpull` service. The terminal path is offline-only and rejects active runtime/PM2 processes because it cannot acquire their in-memory source watcher and dual auto-push locks. The supervisor CLI uses the existing PM2 profile and does not create a competing resident supervisor. AC remains a separate sibling component; no AC source is included here.

| GROUP-HACK-CMD-01 | Owner-only group takeover simulation | `src/plugins/general/grouphack.js` | `execute`, `fetchFreshMetadata`, `executeTakeover`, `updateGroupPicture` | Baileys group metadata, participant role updates, invite code, group settings, profile picture, Owner identity | `test/group-hack-command.test.js` | `TESTED` policy/command contract; live WhatsApp execution `NOT_VERIFIED` |
| GROUP-HACK-POLICY-01 | Group identity/admin plan and public announcement policy | `src/core/group-hack-policy.js` | `normalizeGroupJid`, `participantMatches`, `buildGroupHackPlan`, `makeGroupHackSubject`, `makeGroupHackDescription`, `makeGroupHackAnnouncement` | Baileys participant metadata and configured Owner identity | `test/group-hack-command.test.js` | `TESTED` unit policy |

## Group Hack administration lifecycle

```mermaid
flowchart TD
  A[Owner runs .g.h] --> B[Verify Owner and group chat]
  B --> C[Fetch fresh group metadata]
  C --> D[Check bot admin and build action preview]
  D --> E[90-second confirmation code]
  E --> F[Owner confirms code]
  F --> G[Promote configured Owner when present]
  G --> H[Demote other eligible admins; retain bot and actual group creator]
  H --> I[Revoke old invite and obtain new code]
  I --> J[Update subject, description and admin-only settings]
  J --> K[Update group picture]
  K --> L[Post transparent prank notice and new link]
  L --> M[Report per-step outcomes]
```

The command calls the existing Baileys group APIs only. WhatsApp may reject individual changes; the handler records each success, failure and skip separately. It cannot transfer the group creator role. The generated JPEG artwork is an optional local override at `assets/group-hacked-rv.jpg`; `assets/group-hacked-rv.svg` is the committed repository fallback.


## Unreleased candidate — group cards and menu banners

| Component ID | File | Capability | Tests | Status |
|---|---|---|---|---|
| GROUP-CARD-RENDER-01 | `src/core/group-card-renderer.js` | `renderGroupCard`; 1344×756 template, avatar/initial overlay, optional sharp and null fallback | `test/group-card-renderer.test.js` | ADAPTER_READY |
| GROUP-TOOLS-01 | `src/core/group-tools.js` | Per-group welcome/leave settings and notifications | `test/group-tools.test.js` | IMPLEMENTED; runtime pending |
| MENU-BANNER-01 | `src/core/menu-banner.js` | `resolveMenuBannerSelection`, `getMenuBanner` | `test/menu-banner.test.js` | IMPLEMENTED |
| GROUP-ADMIN-01 | `src/plugins/general/groupadmin.js` | Existing groupadmin controls extended | `test/groupadmin-access.test.js` | IMPLEMENTED |
| MENU-SETTINGS-01 | `src/plugins/owner/setmenu.js` | Existing Owner banner controls extended | `test/menu-design-settings.test.js` | IMPLEMENTED |
| GROUP-EVENT-01 | `src/index.js` | Existing Baileys participant event dispatches add/remove notices | `test/group-tools.test.js` | IMPLEMENTED |

The visual asset package is separately installed under `assets/group-cards/` and `assets/menu-cards/`. No ACIE or NADI source is changed.

| WA-PAIR-VERSION-GATE-01 | Fresh phone-number pairing live-revision gate | `src/core/whatsapp-web-version-policy.js` and `src/index.js` | `requiresVerifiedLiveVersionBeforePairing`, `fetchCompatibleWhatsAppWebVersion`, `getCompatibleWhatsAppWebVersion`, `start` | Baileys `fetchLatestWaWebVersion`, socket creation and pairing lifecycle | `test/whatsapp-web-version-policy.test.js` | POLICY TESTED; live WhatsApp verification pending |



| WA-PAIR-RECOVERY-02 | Pairing readiness and interrupted provisional-state recovery | `src/core/connection-policy.js`, `src/core/whatsapp-auth-recovery.js`, `src/index.js` | QR-only readiness; raw WebSocket close detail; `persistCleanPairingState` before replacement socket | Baileys RC14 phone-number pairing and existing auth-state store | `test/connection-policy.test.js`, `test/whatsapp-auth-recovery.test.js` | TESTS ADDED; Termux and live WhatsApp validation pending |


| WA-BAILEYS-LIFECYCLE-03 | Baileys 7.3 persistent single-socket lifecycle | `src/index.js`, `src/core/connection-policy.js` | `autoConnect:false`, `sock.connect()`, `getBaileysManagedReconnectDecision`, fixed `Browsers.ubuntu('Chrome')` | Baileys 7.3 managed reconnect; Ocha watchdog and auth recovery | `test/connection-policy.test.js`, `test/whatsapp-auth-recovery.test.js` | IMPLEMENTED; Termux tests and live pairing pending |
