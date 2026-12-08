# Source Component Index — Ocha v1.10.77 / AC v2.1.2

## Release delta

Ocha v1.10.77 adds a native Baileys transport watchdog, atomic runtime heartbeat with verified process identity, live WhatsApp status diagnostics, stale model-catalog worker lifecycle projection, and a Linux parent-death wrapper for the local NADI sidecar. A single-instance PM2 profile is supplied for external process supervision. The Owner-private fast-forward Git pull and its dual auto-push maintenance locks from v1.10.76 remain. AC Python source and NADI HTTP API v1 remain unchanged; only compatibility metadata is paired to Ocha v1.10.77.

| Component ID          | Component                                           | Source                                                                 | Relevant functions                                                                                                                   | Related modules                                                  | Tests                                                             | Status                                                                                                        |
| --------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| GIT-PULL-CMD-01       | Owner Git update command                            | `src/plugins/owner/gitpull.js`                                         | `execute`, `formatAutoPush`, `formatFailure`                                                                                         | plugin loader, `src/core/git-pull-update.js`                     | `test/gitpull-command-security.test.js`                           | `TESTED`; Owner/private/hidden                                                                                |
| GIT-PULL-SVC-01       | Ocha Git pull service                               | `src/core/git-pull-update.js`                                          | `createOchaGitPullService`, `inspectRepository`, `readWorktree`, `runGit`, `createAskPass`, `pull`, `status`                         | `git-auth-policy.js`, `git-utils.js`, `auto-push-runtime.js`     | `test/git-pull-update.test.js`                                    | `TESTED`                                                                                                      |
| GIT-PUSH-GATE-01      | Shared auto-push policy and maintenance coordinator | `src/core/git-sync-policy.js`                                          | `canScheduleAutoGitSync`, `canRunAutoGitSync`, `lockAndDrainAutoGitServices`, `releaseAutoGitMaintenanceLock`                        | `auto-git-sync.js`, `ac-auto-git-sync.js`                        | `test/git-sync-policy.test.js`                                    | `TESTED`                                                                                                      |
| GIT-PUSH-ORCH-01      | Dual-lane maintenance coordinator                   | `src/core/auto-push-runtime.js`                                        | `pauseForRemoteUpdate`, `resumeAfterRemoteUpdate`, `getStatus`                                                                       | Ocha + AC sync services                                          | `test/git-pull-update.test.js`, auto-push tests                   | `TESTED`                                                                                                      |
| GIT-PUSH-OCHA-01      | Ocha auto-push lane lock                            | `src/core/auto-git-sync.js`                                            | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume`                                                        | source watcher, Git publication firewall                         | `test/git-sync-policy.test.js`, auto Git Sync suite               | `TESTED`                                                                                                      |
| GIT-PUSH-AC-01        | AC auto-push lane lock                              | `src/core/ac-auto-git-sync.js`                                         | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume`                                                        | sibling AC Git root                                              | AC auto-sync tests and policy tests                               | `TESTED`                                                                                                      |
| GIT-SOURCE-LOCK-01    | Transactional source-watcher maintenance gate       | `src/core/source-update-lock.js`, `src/core/plugin-loader.js`          | `createSourceWatcherMaintenanceGate`, `acquireSourceWatcherMaintenanceLock`, pending/flushing checks, delayed batch flush            | Git pull service                                                 | `test/source-update-lock.test.js`, `test/git-pull-update.test.js` | `TESTED`                                                                                                      |
| GIT-PUSH-CTRL-01      | Auto-push status visibility                         | `src/plugins/owner/autopush.js`                                        | `formatStatus`, `execute`                                                                                                            | `auto-push-runtime.js`                                           | `test/menu-real-plugin-inventory.test.js`, auto-push tests        | `TESTED`                                                                                                      |
| WA-WATCHDOG-01        | WhatsApp transport watchdog                         | `src/core/whatsapp-runtime-policy.js`, `src/index.js`                  | `evaluateWhatsAppSocketHealth`, `shouldRecoverMissingWhatsAppSocket`, `runWhatsAppRuntimeWatchdog`, `recoverUnhealthyWhatsAppSocket` | Baileys socket state, reconnect policy, intervention marker      | `test/whatsapp-runtime-policy.test.js`                            | `TESTED`; bounded transport-only recovery; explicit native close takes precedence over stale CONNECTING state |
| WA-INCIDENT-01        | WhatsApp incident journal                           | `src/runtime/whatsapp-incident-journal.js`, `src/index.js`             | `appendWhatsAppIncident`, `readRecentWhatsAppIncidents`, `recordWhatsAppIncident`                                                    | Baileys connection lifecycle, auth recovery                      | `test/whatsapp-incident-journal.test.js`                          | `TESTED` locally; bounded JSONL, allow-listed fields, read-only CLI                                           |
| WA-AUTH-PATH-01       | Recovery ledger path validation                     | `src/core/whatsapp-auth-recovery.js`                                   | `quarantineWhatsAppAuthDirectory`, ledger path validation                                                                            | Auth recovery ledger, auth directory containment                 | `test/whatsapp-auth-recovery.test.js`                             | `TESTED` locally; rejects final ledger symlink and path overlap                                               |
| WA-LIVENESS-01        | Runtime heartbeat and live status reader            | `src/runtime/whatsapp-runtime-status.js`                               | `writeWhatsAppRuntimeStatus`, `readWhatsAppRuntimeStatus`                                                                            | process identity, status file, `wa:diagnose`, runtime-status CLI | `test/whatsapp-runtime-status.test.js`                            | `TESTED`; process-identity verified                                                                           |
| NADI-PARENT-01        | Local NADI parent-death adapter                     | `scripts/nadi-parent-guard.py`, `src/runtime/consciousness-runtime.js` | `_arm_parent_death_signal`, `launchSidecar`, `buildNadiEnvironment`                                                                  | Linux `prctl`, Ocha PID/start ticks, separate AC CLI             | `test/nadi-parent-guard.test.js`                                  | `TESTED` on Linux; AC Python source unchanged                                                                 |
| PROCESS-SUPERVISOR-01 | Single-instance PM2 supervisor                      | `ecosystem.config.cjs`, `scripts/pm2-start.sh`                         | `startOrReload`, `pm2 save`                                                                                                          | PM2 fork mode, one runtime lock, host startup hook               | PM2 profile inspection and syntax check                           | `TESTED` as configuration; live PM2 activation `NOT_VERIFIED`                                                 |
| WORKER-STATUS-01      | Model catalog stale lifecycle projection            | `src/ai/model-catalog-worker-manager.js`, `src/ai/model-catalog.js`    | `evaluateModelCatalogWorkerStatus`, `getModelCatalogWorkerRuntimeStatus`, `readDetachedWorkerStatus`                                 | worker PID identity and heartbeat                                | `test/ai-model-catalog-worker-lifecycle.test.js`                  | `TESTED`; stale JSON no longer reports effective HEALTHY                                                      |
| AC-KERNEL-01          | Independent NADI kernel                             | `../artificial-consciousness-component/ac/kernel.py`                   | `Kernel` lifecycle, state locking and persistence                                                                                    | `ac/util.py`, `ac/ingat.py`, `ac/nadi.py`                        | sibling self-test and lifecycle tests                             | `PRESERVED`; source unchanged                                                                                 |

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

## v1.10.81 candidate source delta — rental runtime observability

This is a local candidate patch against the v1.10.77 package baseline. Package metadata and release pin remain unchanged pending canonical source reconciliation.

| Component ID           | Component                                                 | Source                                  | Relevant functions                                                                                               | Related modules                                                                    | Tests                                               | Status                                                   |
| ---------------------- | --------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------- |
| RENTAL-OBS-01          | WhatsApp runtime status projection for rental maintenance | `src/rental/runtime.js`, `src/index.js` | `summarizeWhatsAppRuntime`, `startRentalScheduler`, `getRentalSchedulerStatus`, `currentWhatsAppRuntimeSnapshot` | Baileys connection lifecycle, native WebSocket state, rental maintenance           | `test/rental-runtime-observability.test.js`         | `TESTED` locally; production socket `NOT_VERIFIED`       |
| RENTAL-QUEUE-GATE-01   | Membership action queue visibility and offline gate       | `src/rental/dashboard-actions.js`       | `getRentalMembershipSkipReason`, `processRentalMembershipActions`                                                | rental JSONL repository, tenant status, group metadata, Baileys participant update | `test/rental-runtime-observability.test.js`         | `TESTED` skip classification; live action `NOT_VERIFIED` |
| RENTAL-OWNER-STATUS-01 | Existing owner rental status projection                   | `src/plugins/owner/rentals.js`          | `.rentals status` branch in `execute`                                                                            | `rental/runtime.js`, rental summary                                                | Existing `.rentals` descriptor; no new command test | `IMPLEMENTED`; plugin execution not live-tested          |

No command descriptor/alias, provider registry, serializer, database schema, NADI HTTP API or AC algorithm changes are part of this candidate.
