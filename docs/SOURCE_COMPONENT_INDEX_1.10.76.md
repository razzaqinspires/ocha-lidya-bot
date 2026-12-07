# Source Component Index — Ocha v1.10.76 / AC v2.1.2

## Release delta

Ocha adds an Owner-private fast-forward Git pull operation with a distinct maintenance lock across both in-process auto-push lanes. AC Python source and NADI HTTP API v1 remain unchanged; only compatibility metadata is paired to Ocha v1.10.76.

| Component ID       | Component                                           | Source                                                        | Relevant functions                                                                                                        | Related modules                                              | Tests                                                             | Status                         |
| ------------------ | --------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------ |
| GIT-PULL-CMD-01    | Owner Git update command                            | `src/plugins/owner/gitpull.js`                                | `execute`, `formatAutoPush`, `formatFailure`                                                                              | plugin loader, `src/core/git-pull-update.js`                 | `test/gitpull-command-security.test.js`                           | `TESTED`; Owner/private/hidden |
| GIT-PULL-SVC-01    | Ocha Git pull service                               | `src/core/git-pull-update.js`                                 | `createOchaGitPullService`, `inspectRepository`, `readWorktree`, `runGit`, `createAskPass`, `pull`, `status`              | `git-auth-policy.js`, `git-utils.js`, `auto-push-runtime.js` | `test/git-pull-update.test.js`                                    | `TESTED`                       |
| GIT-PUSH-GATE-01   | Shared auto-push policy and maintenance coordinator | `src/core/git-sync-policy.js`                                 | `canScheduleAutoGitSync`, `canRunAutoGitSync`, `lockAndDrainAutoGitServices`, `releaseAutoGitMaintenanceLock`             | `auto-git-sync.js`, `ac-auto-git-sync.js`                    | `test/git-sync-policy.test.js`                                    | `TESTED`                       |
| GIT-PUSH-ORCH-01   | Dual-lane maintenance coordinator                   | `src/core/auto-push-runtime.js`                               | `pauseForRemoteUpdate`, `resumeAfterRemoteUpdate`, `getStatus`                                                            | Ocha + AC sync services                                      | `test/git-pull-update.test.js`, auto-push tests                   | `TESTED`                       |
| GIT-PUSH-OCHA-01   | Ocha auto-push lane lock                            | `src/core/auto-git-sync.js`                                   | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume`                                             | source watcher, Git publication firewall                     | `test/git-sync-policy.test.js`, auto Git Sync suite               | `TESTED`                       |
| GIT-PUSH-AC-01     | AC auto-push lane lock                              | `src/core/ac-auto-git-sync.js`                                | `schedule`, `runSync`, `waitForIdle`, `setMaintenanceLock`, `pause`, `resume`                                             | sibling AC Git root                                          | AC auto-sync tests and policy tests                               | `TESTED`                       |
| GIT-SOURCE-LOCK-01 | Transactional source-watcher maintenance gate       | `src/core/source-update-lock.js`, `src/core/plugin-loader.js` | `createSourceWatcherMaintenanceGate`, `acquireSourceWatcherMaintenanceLock`, pending/flushing checks, delayed batch flush | Git pull service                                             | `test/source-update-lock.test.js`, `test/git-pull-update.test.js` | `TESTED`                       |
| GIT-PUSH-CTRL-01   | Auto-push status visibility                         | `src/plugins/owner/autopush.js`                               | `formatStatus`, `execute`                                                                                                 | `auto-push-runtime.js`                                       | `test/menu-real-plugin-inventory.test.js`, auto-push tests        | `TESTED`                       |
| AC-KERNEL-01       | Independent NADI kernel                             | `../artificial-consciousness-component/ac/kernel.py`          | `Kernel` lifecycle, state locking and persistence                                                                         | `ac/util.py`, `ac/ingat.py`, `ac/nadi.py`                    | sibling self-test and lifecycle tests                             | `PRESERVED`; source unchanged  |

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
- `docs/COMMAND_REGISTRY_AUDIT_1.10.76.md`
- `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.76.md`
- `docs/UPGRADE_TO_1.10.76.md`
- `docs/RELEASE_REPORT_1.10.76.md`
