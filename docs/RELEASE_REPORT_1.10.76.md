# Release Report — Ocha v1.10.76 / AC v2.1.2

Date: 2026-12-05

## Baseline and provenance

- Ocha baseline: supplied v1.10.75 operator source snapshot extracted in the current workspace. This baseline contains no `.git`, `node_modules`, or package lock.
- The source workspace is not verified as the current GitHub `main` or VPS tree. No upstream commit SHA, GitHub update, VPS deployment, or live WhatsApp result is claimed.
- Production install path remains `/root/ocha-lidya-bot`; this is an in-place release.

## Implemented

- Added Owner-private `.gitpull` and alias `.gitupdate`, with read-only `.gitpull status`.
- Fixed target to canonical Ocha HTTPS origin and `main`; branch/origin/root are verified before updating.
- Both Ocha and AC auto-push services receive a separate maintenance lock and must drain active operations before pull. A separate transactional source-watcher lock also prevents partial checkout reload; if an earlier batch is active, pull aborts before Git starts.
- The auto-push maintenance lock is stronger than source-watcher pause/resume and blocks scheduled, automatic, manual, forced and flush pushes. A separate source-watcher gate is acquired first; it refuses pending/flushing batches and holds new file events until checkout verification.
- Dirty worktree aborts. The update does not stash, reset, rebase, merge divergent history or force-push.
- Pull uses `git pull --ff-only --no-rebase --no-autostash origin main` with a temporary askpass helper using the existing `GITHUB_PAT`; token content is not put into command arguments, remote URLs or chat messages.
- On success, auto-push lanes are unlocked without scheduling the remote-downloaded files for publication.
- Failed pull attempts do not schedule a new push. Preflight failures before a pull starts may safely resume an already queued local auto-push.
- If Git process termination cannot be confirmed, the maintenance lock is retained fail-closed.
- The `.gitpull` service itself does not issue a restart. Existing transactional source watcher observes the completed Git checkout: plugin-only JavaScript batches use shadow-registry hot reload; core/script/dependency batches follow the existing controlled handoff policy. That policy defers during pairing, reconnect, or auth recovery, requires 90 seconds of authenticated stability for a small core batch, and requires operator-controlled restart for batches over 12 files.

## Registry and compatibility

- New plugin: `src/plugins/owner/gitpull.js`, `ownerOnly: true`, `privateOnly: true`, `menu: false`.
- Existing `.autopush`, `.gitpush`, and `.autogit` behavior remains, with a visible maintenance-lock status field.
- No command is exposed in groups or public menus.
- Ocha package and private runtime metadata are paired to `1.10.76`.
- AC stays v2.1.2; only its Ocha compatibility marker and changelog note are updated. Its Python source and NADI HTTP API v1 remain unchanged.

## Validation

- Full Node suite: **543 total, 536 passed, 0 failed, 7 skipped**.
- Focused Git-pull/maintenance-lock/source-watcher-lock/Owner-security/auto-push/auth/command-inventory suite: **39/39 passed** (final focused count to be reconfirmed after all documentation/test updates).
- Focused NADI component and HTTP runtime integration: **3/3 passed**.
- JavaScript syntax: **364 files passed**.
- Documentation: **192 Markdown documents**, all local links valid.
- Publication audit: **615 files scanned; 589 public candidates; 26 private files excluded**; no private-source byte fingerprint or credential-pattern hit in public candidates.
- Private runtime package: **4 immutable source modules verified**.
- AC v2.1.2: Python compile passed; self-test **8/8**; privacy/scope/sidecar **5/5**; extended lifecycle/stability **10/10**. All **26 Python files** compared byte-for-byte with the previous paired AC archive; 0 changed, missing, or added.
- Command registry test confirms `.gitpull` and `.gitupdate` are Owner-only, private-chat-only, hidden from menus, and do not collide with existing descriptors/aliases.
- Both release archives were built using the two-base release builder; archive CRC and SHA-256 checks are recorded in the external manifest and checksum file.

### Environment-limited checks

- Six tests are skipped because `acorn` is declared but is not installed in this source-only workspace; one optional private-runtime import test is skipped because the Baileys peer dependency is not installed.
- Strict environment inventory (`scripts/sync-env-example.js --check --strict`) could not run because `acorn` is missing (`ERR_MODULE_NOT_FOUND`). This does not replace or negate the successful 362-file syntax check.
- Prettier format check was not run because the Prettier executable is not installed.
- The source workspace has no `.git`, `node_modules`, package lock, live VPS, or authenticated WhatsApp session. GitHub credentials are not available here. No remote pull/push, production `.gitpull`, VPS deployment, process handoff, or live WhatsApp verification is claimed.

## Environment and deployment limitations

This is a source-only snapshot without `.git`, `node_modules`, or a live VPS. GitHub credentials are not available in this build environment. The new Owner command has not been run against GitHub from production. Live WhatsApp session, production auto-push runtime, current remote HEAD, VPS install, and runtime handoff remain `NOT_VERIFIED`.
