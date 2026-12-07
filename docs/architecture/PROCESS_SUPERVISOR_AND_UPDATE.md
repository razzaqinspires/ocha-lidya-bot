# Runtime process supervision and source-update architecture

Ocha has exactly one resident process supervisor: PM2. `scripts/runtime-supervisor.js` is a finite operator CLI that verifies `/proc`, the application-owned single-instance lock, and PM2 inventory before requesting a start. It does not run a background loop and never signals or kills an unmanaged process.

The terminal source updater is deliberately separate from the online Owner `.gitpull` service. `.gitpull` operates inside the bot and can lock auto-push and the plugin source watcher in memory. The terminal update command is allowed only after the Ocha process is stopped, the runtime lock is absent/stale, the Git checkout is clean, and no PM2 entry is active.

```mermaid
sequenceDiagram
  participant Op as Operator
  participant CLI as runtime-supervisor CLI
  participant Proc as /proc + Ocha lock
  participant PM2 as PM2
  participant Bot as Ocha process
  Op->>CLI: runtime:supervisor start
  CLI->>Proc: inspect process identity and lock
  CLI->>PM2: pm2 jlist
  alt one verified process already online
    CLI-->>Op: already_running (no restart)
  else safe stopped state
    CLI->>PM2: run existing pm2-start.sh
    PM2->>Bot: start one fork instance
    CLI->>Proc: verify PID/startTicks and runtime lock
    CLI-->>Op: verified process or diagnostic failure
  else ambiguous state
    CLI-->>Op: refuse start (fail closed)
  end
```

```mermaid
flowchart TD
  A[npm run update] --> B[Verify Git root / main / canonical origin]
  B --> C[Verify stopped runtime, PM2, clean worktree]
  C --> D[Fetch origin/main with temporary askpass]
  D --> E[Compare version, ancestry and dependency contract]
  E -->|reject| X[No merge; release lock]
  E -->|eligible| F[Create pre-update Git bundle]
  F --> G[Fast-forward only]
  G --> H[Syntax, tests, docs, publication, private integrity]
  H -->|pass| I[Keep new HEAD; require explicit start]
  H -->|fail| J[Reset to exact previous HEAD]
```

## Source locations

- `src/runtime/process-inspection.js`
- `src/runtime/supervisor-policy.js`
- `src/runtime/update-policy.js`
- `scripts/runtime-supervisor.js`
- `scripts/update-transaction.js`
- `scripts/pm2-start.sh`
- `src/runtime/single-instance.js`
- `src/core/git-pull-update.js`
- `src/core/auto-push-runtime.js`
- `src/core/plugin-loader.js`
- `test/runtime-supervisor-policy.test.js`
- `test/update-policy.test.js`

## Update boundaries

The updater is not a replacement for the in-process `.gitpull` operation. It is the maintenance path for an offline bot. The current canonical GitHub branch was observed as older than the source ZIP, so the version gate is expected to reject a pull until the complete local source is reconciled and published.
