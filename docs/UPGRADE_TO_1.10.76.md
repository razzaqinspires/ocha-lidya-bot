# Upgrade Guide — Ocha v1.10.76 / AC v2.1.2

This release adds `.gitpull` and maintenance locks around the existing two auto-push lanes. The upgrade is in-place: keep the production repository at `/root/ocha-lidya-bot`. Do not create a version-named repository directory.

## Included change

- `.gitpull` pulls the fixed Ocha `origin/main` using `--ff-only --no-rebase --no-autostash`.
- `.gitpull status` reports the local clone and auto-push lock state.
- `.gitupdate` is an alias.
- The command is Owner-only, private-chat-only and hidden from `.menu`.
- Both in-process auto-push lanes are maintenance-locked and drained before the pull. The transactional source watcher must also be idle and is held until the completed checkout has been verified. The existing enabled configuration is not changed.
- A clean working tree is required. Local changes are never stashed, reset, overwritten or force-pushed.
- Successful remote files are not queued for automatic publication back to GitHub.
- `.gitpull` itself does not restart the process. The existing transactional source watcher handles completed changes: plugin-only JS changes can hot-reload; core/script/dependency changes use the existing guarded handoff (90 seconds authenticated stability, deferred during pairing/reconnect/auth recovery); batches over 12 files require an operator-controlled restart.

## Package boundaries

The Ocha operator ZIP excludes `.env`, `.git`, `node_modules`, sessions, runtime data and logs. AC v2.1.2 remains a separate sibling package; the AC Python source is not copied into Ocha. Preserve the existing `.git` history on the operator host.

## In-place deployment outline

1. Back up source and retain `.env`, `config/runtime.json`, `.git`, `data/`, `sessions/`, and current process-manager configuration.
2. Confirm the existing production root is `/root/ocha-lidya-bot` and that it is already a Git clone of `https://github.com/razzaqinspires/ocha-lidya-whatsapp-bot.git`, on `main`.
3. Transfer `ocha-lidya-bot-v1.10.76-operator.zip` to the host and verify SHA-256 against `SHA256SUMS.txt`.
4. Extract the operator bundle in place over `/root/ocha-lidya-bot`; do not create `/root/ocha-lidya-bot-v1.10.76/`.
5. Confirm `package.json` and `.private/ocha-private-runtime/package.json` report `1.10.76`. Preserve the existing `.git` directory and all runtime/session data.
6. Install only the dependencies required by the updated manifest under the host's normal deployment policy. Do not blindly upgrade all dependencies on a running host.
7. Ensure `GITHUB_PAT` is already set in the process environment (normally loaded from `.env`). Keep its existing Contents read/write scope for both Ocha and AC repositories so normal auto-push remains functional; `.gitpull` uses the same token for Ocha read access. It is not displayed by the new command.
8. Start one Ocha process using the existing process manager. The source ZIP itself has no `.git`; a ZIP-extracted installation cannot run `.gitpull` until it is applied to the existing clone.
9. From the Owner's private WhatsApp chat run `.gitpull status`, verify branch `main`, canonical repository, clean worktree and auto-push state, then run `.gitpull`.
10. After success run `.autopush status`; both lanes should show `Git pull lock: OPEN` and preserve their previous enabled/disabled state.

## Command safety behavior

If local working files are modified/untracked, the command stops and lists a bounded set of paths. Commit/push or back up the local changes with the existing workflow before retrying. If a source hot-reload/handoff batch is already pending, `.gitpull` aborts before Git runs and must be retried after that batch settles. If local and remote histories diverge, no merge, rebase, reset or force operation is attempted. If Git process termination cannot be confirmed, the service intentionally keeps the maintenance lock closed until operator inspection.

The command updates files on disk while WhatsApp remains running. The existing transactional source watcher waits for a quiet/stable file snapshot before acting: plugin-only JavaScript changes enter the shadow-registry reload; core/script/dependency changes request the existing controlled handoff, which is deferred during pairing/reconnect/auth recovery and until 90 seconds of authenticated stability. Batches over 12 files require an operator-controlled restart. Do not assume every imported module is active solely from a successful Git fast-forward.

## Rollback

Stop Ocha using the actual process manager. Restore the complete source backup and matching Ocha/private-runtime package metadata. Keep `.env`, `.git`, `config/runtime.json`, `data/`, and `sessions/` intact. Start one process and inspect logs before testing WhatsApp commands.

## Verification boundary

The local release tests verify Git command policy, lock ordering, clean-tree checks, owner-only descriptor metadata, and error handling. They do not prove the VPS has a valid Git clone, token permission, live connection, remote update, deployment or WhatsApp reply. Those require the post-install Owner commands and host logs.
