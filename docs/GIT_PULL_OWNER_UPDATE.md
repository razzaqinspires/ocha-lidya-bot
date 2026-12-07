# Owner Git Pull — Ocha v1.10.76

## Purpose and command contract

Ocha v1.10.76 adds a dedicated Owner-private command to pull the canonical Ocha repository while the WhatsApp process is running.

| Form              | Behavior                                             | Permission          |
| ----------------- | ---------------------------------------------------- | ------------------- |
| `.gitpull`        | Pull latest `origin/main` using fast-forward only    | Owner, private chat |
| `.gitpull status` | Read-only local repository and auto-push-lock status | Owner, private chat |
| `.gitupdate`      | Alias for `.gitpull`                                 | Owner, private chat |

Descriptor: `src/plugins/owner/gitpull.js`. It declares `ownerOnly: true`, `privateOnly: true`, `menu: false`. It is deliberately absent from public menus and unavailable in groups. `.gitpull status` does not acquire a lock or mutate Git state.

## Fixed repository boundary

The service is compiled with one allowlisted target:

- Repository: `razzaqinspires/ocha-lidya-whatsapp-bot`
- Origin: `https://github.com/razzaqinspires/ocha-lidya-whatsapp-bot.git`
- Branch: `main`
- Credential: existing `GITHUB_PAT` from process environment, supplied through temporary `GIT_ASKPASS`

Before any pull, the service verifies the Git top-level directory, exact branch, and canonical origin. SSH remotes, a different origin, another branch, a ZIP directory without `.git`, or a missing `GITHUB_PAT` are rejected. The token is not added to command arguments, remote URLs, config, chat output, or logs. The temporary askpass helper is removed at the end of the operation.

## Coordinated auto-push maintenance lock

Ocha has two in-process publication services: `ocha` and `ac`. Both are placed under a separate `maintenanceLocked` gate before an update begins. The lock is distinct from the source-watcher `pause()/resume()` state, so a watcher callback cannot accidentally release the Git pull lock.

The operation proceeds as follows:

1. Resolve the already-running `AutoPushRuntime`; if it is not ready, fail closed and do not run `git pull`.
2. Set the maintenance lock on both Ocha and AC lanes. Scheduled, automatic, `.autopush push`, forced push and flush calls cannot bypass this lock.
3. Wait until both in-flight sync transactions have completed. If either cannot drain within the bounded timeout, cancel the update and release the locks safely.
4. Re-verify the Ocha working tree. Any modified, staged, deleted, or untracked path causes an abort. The command never stashes, resets, commits, or overwrites local edits.
5. Run `git pull --ff-only --no-rebase --no-autostash origin main`.
6. Acquire the separate transactional source-watcher lock. If an earlier source batch is pending or already flushing, abort before Git starts and ask the Owner to retry after that batch settles. While locked, filesystem events from the checkout are collected but no plugin import or core handoff is committed.
7. Run the fast-forward-only pull, then verify the new `HEAD`, commit count, changed-file list, package version and clean working tree.
8. Release the auto-push maintenance locks without scheduling the downloaded files for publication, then release the source-watcher lock. The watcher begins its normal quiet/stability window against the completed checkout. The existing auto-push enabled/disabled configuration is unchanged.

If validation fails before `git pull` starts (for example, a dirty tree), normal pre-existing auto-push scheduling may resume. Once a pull attempt has started, its completion/failure does not schedule an automatic publication; this avoids publishing an uncertain partially updated tree. A later legitimate local source edit can trigger the regular watcher again.

If the operating system does not confirm termination of a timed-out Git process, both the auto-push maintenance lock and source-watcher lock are intentionally retained. Do not run another Git write operation or expect hot reload until the process is checked and stopped safely; a controlled process restart clears the in-memory locks after the stale Git process is confirmed stopped.

## Runtime and activation limits

The command itself updates files on disk and does not restart Ocha. A distinct source-watcher maintenance gate prevents the watcher from validating, importing, or handing off a partially checked-out tree. If a source batch was already pending/flushing when `.gitpull` requests the gate, the pull aborts before invoking Git. File events received during the pull are held until Git has returned and the new `HEAD`/worktree have been verified. Then the existing transactional watcher sees the completed checkout: plugin-only JavaScript batches use the shadow-registry hot reload; core/script/dependency batches enter the existing controlled handoff policy. That handoff is deferred during pairing, reconnect, or auth recovery, and a small core batch requires 90 seconds of authenticated stability. Batches over 12 changed source files remain operator-controlled restart-only. A Git fast-forward is not proof that every already-imported module is active.

The command is intended for a proper clone at the current production path `/root/ocha-lidya-bot`, with an existing `.git`, canonical `origin`, `main` branch, and valid `GITHUB_PAT`. A source ZIP without `.git` cannot perform this operation.

## Error behavior

- `dirty_worktree`: stop before network pull; show a bounded list of local paths and preserve them.
- `ocha_origin_mismatch` / `ocha_branch_mismatch`: stop without changing Git state.
- `git_pull_non_fast_forward_or_local_conflict`: no force-push, reset, rebase, or stash; require manual review.
- `github_pat_rejected`: report a generic authentication reason only; never show the token.
- `sync_drain_timeout`: do not start the pull until both publication lanes are idle.
- `source_update_batch_active`: an earlier hot-reload/handoff batch is pending or flushing; retry after it settles. Git is not invoked.
- `github_remote_timeout`: after Git confirms its process closed, inspect the resulting `HEAD` and worktree so the result reports whether the checkout advanced; do not schedule a push after the timed-out pull attempt.
- `git_pull_process_state_unknown`: retain maintenance locks fail-closed pending operator inspection.
- `post_pull_head_unavailable` / `post_pull_worktree_not_clean`: report that the remote operation may have updated disk, but do not claim a verified runtime update.

## Architecture and sequence

```mermaid
sequenceDiagram
  participant O as Owner private chat
  participant C as .gitpull command
  participant S as Ocha Git pull service
  participant R as AutoPushRuntime
  participant A as Ocha + AC auto-push lanes
  participant W as Transactional source watcher
  participant G as Git / GitHub
  O->>C: .gitpull
  C->>S: pull()
  S->>R: resolve running runtime
  S->>W: acquire watcher gate (must be idle)
  W-->>S: source batches held
  S->>R: pauseForRemoteUpdate()
  R->>A: maintenance lock both lanes
  R->>A: waitForIdle both lanes
  A-->>R: drained
  R-->>S: auto-push lanes drained
  S->>S: verify clean worktree
  S->>G: git pull --ff-only --no-rebase --no-autostash
  G-->>S: fast-forward result
  S->>S: verify HEAD, diff and clean tree
  S->>R: resumeAfterRemoteUpdate(sync=false)
  R->>A: release lock; do not schedule remote source for push
  S->>W: release watcher gate
  W->>W: debounce and validate completed checkout
  S-->>C: safe result and runtime caveat
  C-->>O: summary
```

```mermaid
flowchart TD
  A[Owner .gitpull] --> B{Runtime ready?}
  B -->|No| X[Abort; no pull]
  B -->|Yes| C[Lock Ocha + AC auto-push]
  C --> D[Wait for both sync lanes to drain]
  D --> E{Both idle?}
  E -->|No| F[Release locks; bounded abort]
  E -->|Yes| G[Verify main + canonical origin + clean tree]
  G --> H{Preflight valid?}
  H -->|No| I[Abort; preserve local state]
  H -->|Yes| J{Source watcher idle?}
  J -->|No| X[Abort; let existing batch settle]
  J -->|Yes| K[Lock source watcher]
  K --> L[git pull ff-only]
  L --> M{Git process ended safely?}
  M -->|No| N[Keep both locks; operator inspection]
  M -->|Yes| O[Verify new HEAD and clean worktree]
  O --> P[Release auto-push locks without scheduling push-back]
  P --> Q[Release source watcher; process complete checkout]
  Q --> R[Return summary; existing guarded hot reload/handoff]
```

## Source and test map

| Component ID        | Source                          | Important functions / behavior                                                                                      | Tests                                                      |
| ------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| GIT-PULL-CMD-01     | `src/plugins/owner/gitpull.js`  | `execute`, status formatter, bounded user-facing error mapping                                                      | `test/gitpull-command-security.test.js`                    |
| GIT-PULL-SVC-01     | `src/core/git-pull-update.js`   | `createOchaGitPullService`, repository inspection, clean-tree check, askpass, bounded Git process, `pull`, `status` | `test/git-pull-update.test.js`                             |
| GIT-PUSH-GATE-01    | `src/core/git-sync-policy.js`   | `canScheduleAutoGitSync`, `canRunAutoGitSync`; maintenance lock has precedence over `force`                         | `test/git-sync-policy.test.js`                             |
| GIT-PUSH-ORCH-01    | `src/core/auto-push-runtime.js` | `pauseForRemoteUpdate`, `resumeAfterRemoteUpdate`; lock and drain both lanes                                        | pull service tests and auto-push tests                     |
| GIT-PUSH-OCHA-01    | `src/core/auto-git-sync.js`     | Ocha lane maintenance lock, idle wait, source watcher pause isolation                                               | `test/git-sync-policy.test.js`, auto Git sync tests        |
| GIT-PUSH-AC-01      | `src/core/ac-auto-git-sync.js`  | AC lane maintenance lock, idle wait, source watcher pause isolation                                                 | `test/git-sync-policy.test.js`, AC auto-sync tests         |
| GIT-PUSH-CONTROL-01 | `src/plugins/owner/autopush.js` | Existing Owner status now shows maintenance lock                                                                    | `test/menu-real-plugin-inventory.test.js`, auto-push tests |

## Operational checks

Run `.gitpull status` before updating. It reports local commit, clean/dirty working tree and both auto-push lane lock states. Run `.autopush status` after the operation to confirm each lane remains configured as before and the lock is `OPEN`.

Do not run `.autopush push` while a maintenance lock is shown. A dirty working tree should be reviewed and committed/pushed through the existing controlled workflow before trying again. This update command intentionally does not touch the separate AC Git working tree; it only locks its in-process auto-push service while Ocha's root repository is updated.
