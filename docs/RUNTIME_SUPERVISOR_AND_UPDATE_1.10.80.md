# Ocha v1.10.80 candidate — Runtime Supervisor and Safe Update Transaction

**Status:** local candidate; not merged, not published and not deployed. The supplied operator source baseline remains `package.json` version `1.10.77` until repository reconciliation and release approval. This document describes the candidate version, not the active package release.

## Scope

This change adds an operator-facing control layer around the existing single-instance runtime and PM2 profile. PM2 remains the only resident process supervisor. Ocha does not add a second daemon, polling loop, or competing restart manager.

The supervisor CLI inventories three independent sources before requesting a start:

1. Linux `/proc` process identity for processes executing this checkout's `src/index.js`. The scanner first filters command-line arguments and reads `cwd`/`stat` only for plausible Ocha entrypoints; inaccessible candidate processes still make the scan incomplete and block a start.
2. Ocha's existing `data/runtime/ocha-main.lock`, including PID and Linux start ticks.
3. PM2's registered `ocha-lidya-bot` entries and process state.

A start is refused when process inventory is incomplete, more than one process or PM2 entry exists, a runtime lock cannot be verified, an unmanaged Ocha process is found, or PM2 reports an online process without a matching verified host process. An already verified PM2 process is left alone; `start` is intentionally idempotent and does not restart a healthy instance.

## Commands

```bash
npm run runtime:supervisor -- check
npm run runtime:supervisor -- start
npm run runtime:status
npm run wa:diagnose
```

`check` is read-only. `start` calls the existing `scripts/pm2-start.sh` only after the host inventory permits one start. The existing PM2 profile remains one forked instance with `watch: false`, autorestart, bounded restart policy and `pm2 save`.

## Safe terminal update transaction

```bash
npm run update:check
npm run update
```

The default `update` action is non-interactive and applies only when every gate passes:

- The Git root is this application root.
- The current branch is `main` and `origin` is the canonical HTTPS Ocha repository.
- `GITHUB_PAT` is available through the existing local environment; it is passed only through a temporary mode-0700 askpass helper and is never placed in Git arguments, URLs, JSON output or logs.
- The working tree is clean, including untracked non-ignored files.
- Ocha has stopped; no Ocha process or active runtime lock is present, and no PM2 Ocha entry is running or in an ambiguous state.
- The fetched package version is strictly newer and the update is a fast-forward from the current HEAD.
- Dependency declarations and dependency lockfiles are unchanged. Dependency-contract changes are rejected for a separate reviewed dependency migration.
- A pre-update Git bundle is written inside the Git directory before merge.

After fast-forward, the transaction runs syntax validation, the Node test suite, documentation validation, publication audit and private-runtime integrity verification. If validation fails and the new HEAD is still exactly the fetched target, it rolls the clean checkout back to the recorded pre-update HEAD. The Git bundle is retained. If process or rollback state cannot be confirmed, the transaction lock is retained fail-closed for manual inspection.

The transaction does not call `npm install`, does not alter `.env`, `config/runtime.json`, session folders, runtime data, private source, or the independent AC repository, and does not start/restart Ocha automatically. After a successful update, review the result and explicitly start through `npm run runtime:supervisor -- start`.

### Why the bot must be stopped

The in-process `.gitpull` service remains the preferred update route while Ocha is online: it freezes both Ocha and AC auto-push lanes, obtains the transactional source-watcher lock, drains in-flight Git work and performs a fast-forward pull. A terminal updater cannot safely borrow those in-memory locks from another process. The terminal transaction therefore requires the bot and PM2 app to be stopped before it modifies the checkout. It does not try to bypass `.gitpull`'s coordination model.

### Current remote mismatch

The inspected public GitHub `main` was `1.10.61`, while the supplied operator source baseline is `1.10.77`. The update gate compares package versions and rejects an older remote. Therefore `npm run update` must not be expected to pull the current older `main`; the source release must first be reconciled and published to the canonical repository. No downgrade is attempted.

## Modules and contracts

| Component              | Location                            | Responsibility                                                  | Status                                       |
| ---------------------- | ----------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| Process inspection     | `src/runtime/process-inspection.js` | `/proc`, runtime lock and PM2 inventory                         | Implemented; Linux identity checks           |
| Supervisor policy      | `src/runtime/supervisor-policy.js`  | Pure state classification; fail-closed decisions                | Implemented and unit tested                  |
| Update policy          | `src/runtime/update-policy.js`      | Canonical remote, version, dependency and fast-forward gates    | Implemented and unit tested                  |
| Supervisor CLI         | `scripts/runtime-supervisor.js`     | Read-only check and guarded PM2 start                           | Implemented; host start not live-tested      |
| Update transaction CLI | `scripts/update-transaction.js`     | Fetch, gate, bundle backup, fast-forward, validate and rollback | Implemented; Git transaction not live-tested |

No WhatsApp command, alias, plugin descriptor, serializer contract, provider ID, database schema, NADI HTTP route or external API was added.

## Architecture

```mermaid
flowchart TD
  OP[Operator CLI] --> SUP[scripts/runtime-supervisor.js]
  SUP --> PROC[src/runtime/process-inspection.js]
  PROC --> HOST[Linux /proc identity]
  PROC --> LOCK[data/runtime/ocha-main.lock]
  PROC --> PM2[PM2 jlist]
  SUP --> POLICY[src/runtime/supervisor-policy.js]
  POLICY -->|already running| NOOP[No restart]
  POLICY -->|safe start only| START[scripts/pm2-start.sh]
  START --> MANAGER[Single PM2 fork instance]
  MANAGER --> BOT[src/index.js]
  OP --> UPDATE[scripts/update-transaction.js]
  UPDATE --> GATE[src/runtime/update-policy.js]
  GATE -->|all checks pass| BACKUP[Git bundle backup]
  BACKUP --> FF[git merge --ff-only FETCH_HEAD]
  FF --> QA[Syntax + tests + docs + security]
  QA -->|pass| DONE[Update verified; no automatic restart]
  QA -->|fail| RB[Rollback to previous HEAD]
```

## Compatibility and security boundaries

- `src/runtime/single-instance.js` remains the authoritative application lock writer. The new inspector is read-only and never deletes or rewrites the Ocha lock.
- PM2 remains the only resident restart policy. The new supervisor is a finite CLI invocation, not a daemon.
- The updater refuses an online/unmanaged process rather than killing it.
- The updater does not execute package-manager install hooks and refuses dependency contract changes.
- No command aliases were changed; command collision audit is not applicable to these npm scripts.
- The source archive has no `.git` metadata; the terminal updater requires a real authenticated Git clone and correctly refuses a source ZIP extraction.

## Validation and limitations

The policy tests exercise matching PM2/PID identity, multiple processes, unmanaged processes, stale/unverifiable locks, canonical remote validation, numeric version ordering, dependency-change rejection and the full update gate. These tests do not prove that a live PM2 daemon, GitHub credential or VPS service can be controlled from this workspace.

Live VPS startup, PM2 persistence across reboot, GitHub fetch authorization, actual bundle recovery, a real fast-forward, and authenticated WhatsApp socket state remain `NOT_VERIFIED` until run on the operator host.
