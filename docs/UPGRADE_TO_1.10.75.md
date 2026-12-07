# Upgrade Guide — Ocha v1.10.75 / AC v2.1.2

This is an in-place upgrade. Keep the existing production repository path; do not create a directory named after the version. The operator package is built from a source snapshot and does not prove it matches the current VPS or GitHub HEAD. Review local modifications before replacing source.

## Included change

v1.10.75 serializes Traffic Guard state writes, captures immutable state snapshots, uses unique exclusive temporary files, syncs file contents before atomic rename, and recovers the write queue after a failed operation. Existing `.guard` controls and pause policy do not change.

## Package boundaries

The Ocha operator ZIP excludes `.env`, `.git`, `node_modules`, `sessions`, live `data/`, logs and runtime state. The AC v2.1.2 ZIP is separate and must be extracted to the existing sibling directory `artificial-consciousness-component`, not nested inside Ocha.

## In-place deployment outline

1. Stop the one existing Ocha process using the active process manager (`systemd`, `pm2`, `tmux`, or the mechanism actually used on the host). Confirm that no second process remains.
2. Back up the existing source directory and separately preserve `.env`, `config/runtime.json`, `data/`, `sessions/`, and any local `.git` history. Never delete authentication/session files as part of this upgrade.
3. Transfer `ocha-lidya-bot-v1.10.75-operator.zip` to `/tmp` and verify its SHA-256 against the supplied `SHA256SUMS.txt`.
4. Extract the archive over `/root/ocha-lidya-bot` (or the already established application directory) so it updates that same repository in place. Do not extract to `/root/ocha-lidya-bot-v1.10.75/`.
5. Confirm `package.json` reports `1.10.75`. Restore any operator configuration that was intentionally kept outside the archive. Keep `.env`, `data/`, `sessions/`, `config/runtime.json`, and `.git` intact.
6. Install/verify dependencies according to the repository lockfile and host policy. This source snapshot has no package lock; do not run a blind dependency upgrade on a live host.
7. Run `npm run wa:diagnose`, `node --test test/whatsapp-traffic-guard.test.js`, and the repository's approved checks before starting one Ocha process.
8. Start Ocha once. From the Owner's private chat, inspect `.guard traffic diagnose` and `.guard traffic history`. A connected socket and a local unit test do not replace a real host delivery check.

## Rollback

Stop Ocha first. Restore the full source backup and the matching `package.json`/private-runtime version metadata. Preserve the live `.env`, `config/runtime.json`, `data/`, and `sessions/` directories unless a deliberate, separately backed-up data migration requires otherwise. Restart only one process and verify its logs.

## Safety boundaries

The release does not change pause/resume policy, credentials, session management, 405 recovery, message routing, or NADI API behavior. It does not replay messages suppressed during a pause. Do not delete `creds.json` because of `Connection Failure`, 405, 403, 440, or a traffic-guard persistence error.
