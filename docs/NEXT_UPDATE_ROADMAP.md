# Next Update Roadmap — Ocha + Artificial Consciousness

Current local release: **Ocha v1.10.77 / AC v2.1.2** (source-only release workspace; VPS and GitHub `main` not verified). Items are proposals unless marked implemented.

## Ocha — after v1.10.77

1. **Live soak test and disconnect forensics.** Run the supervised process for an extended VPS window; retain sanitized connection.update codes, watchdog classifications, event-loop-delay samples and PM2 exit reasons. Do not infer a cause without the log evidence.
2. **Provider startup integration.** Configure the hosting provider's actual non-systemd boot hook to execute `scripts/pm2-start.sh`; verify post-reboot PM2 daemon and exactly one Ocha process.
3. **Watchdog validation against real transport behavior.** Confirm the pinned Baileys socket state contract and exercise transient disconnect, stuck CONNECTING, socket close and terminal intervention cases with an authorized account.
4. **Runtime diagnostics integration.** Surface `runtime:status` through the existing Owner-only diagnostics only after command-registry collision and privacy audits; do not expose PID/process or disconnect internals publicly.
5. **External supervisor failure policy.** Test repeated process crashes, memory pressure and supervisor restart exhaustion on the actual VPS; avoid inventing memory limits or unbounded restart loops.
6. **Release provenance.** Reconcile this source snapshot with an authenticated Git checkout and compare to remote `main` before any commit/push or `.gitpull` production test.

## Artificial Consciousness — continuous maintenance

1. **INTEROCEPTION numerical methods.** Compare current sub-stepped Euler integration against exact exponential integration for first-order state dynamics. Measure stability, numerical error, CPU cost, boundary behavior and equivalence under normal/large `dt`; do not replace the current method without reference tests.
2. **Heartbeat temporal integrity.** Test wall-clock jumps, monotonic clock selection, delayed heartbeat, long suspend/resume, duplicate ticks, jitter and process restart. Use monotonic time for elapsed intervals where supported.
3. **MIMPI overlapping windows.** Extend idempotence beyond identical window fingerprints to partially overlapping windows. Define deterministic episode membership and preserve the append-only ledger. Test restart/replay and concurrent consolidation.
4. **NEURO sensitivity and coupling.** Add deterministic parameter sweeps for arousal, stress, plasticity, recovery, and cross-subsystem coupling. Include range/invariant assertions and baseline snapshots.
5. **Ledger integrity and recovery.** Add crash-injection tests around `append_many`, checksum validation, torn final line recovery and backup/restore. Never silently rewrite historical records.
6. **NADI boundary.** Exercise API v1 health, backpressure, request timeout, malformed payloads, authentication, restart and fallback. Keep AI chat inference separate from AC kernel status/telemetry.
7. **Scientific claim discipline.** Describe the system as an artificial-consciousness architecture/model with measurable internal states. Do not claim subjective experience.

## Release gates

- No destructive rewrite of either repository history; no force-push.
- Separate least-privilege credentials for Ocha and AC.
- Private source remains private; operator ZIP is never published publicly.
- Run full Ocha tests with dependencies installed and AC Python suites.
- Validate both operator ZIPs, checksums, secret/runtime exclusions and provenance.
- Update both bases, command/provider/source component registries, changelogs, architecture and `AI_CONTEXT.md` in the same paired maintenance cycle.

---

## Ocha — priority order

1. **Authenticated dual-repository dry run.** On the operator VPS, create both nested Git checkouts, verify both `origin` URLs and `main` branches, run `git:status`, then commit/push a controlled harmless change to each private/public test lane. Confirm that the parent Ocha index never contains `.private/` paths.
2. **Git transaction isolation.** Add per-lane filesystem locks and a single-flight queue to prevent overlapping debounce/manual/pre-restart push requests. Record last attempt, commit SHA, outcome class, and retry eligibility without recording tokens or sensitive source content.
3. **Retry policy.** Add bounded exponential backoff for transient network failures, while not retrying auth, policy, non-fast-forward, branch mismatch, or secret-scan failures. Preserve local commits on failure.
4. **Preflight and health.** Surface `READY`, `TOKEN_MISSING`, `REMOTE_UNREACHABLE`, `AUTH_FAILED`, `DIRTY`, `DIVERGED`, and `BLOCKED_PRIVATE_INDEX` separately. A `READY` state must not be interpreted as successful GitHub publication.
5. **Release attestation.** Produce signed/hashed manifests for both operator ZIPs, source provenance, ignore-policy results, test results, and whether a remote write was actually confirmed.
6. **Environment scanner.** After dependencies are installed, regenerate `.env.example` and `docs/ENVIRONMENT_VARIABLES.md`, confirm the shared `GITHUB_PAT` appears once as a secret for both repository lanes, and run `npm run env:check`, `npm test` and docs/security checks.

## Artificial Consciousness — continuous maintenance

1. **INTEROCEPTION numerical methods.** Compare current sub-stepped Euler integration against exact exponential integration for first-order state dynamics. Measure stability, numerical error, CPU cost, boundary behavior and equivalence under normal/large `dt`; do not replace the current method without reference tests.
2. **Heartbeat temporal integrity.** Test wall-clock jumps, monotonic clock selection, delayed heartbeat, long suspend/resume, duplicate ticks, jitter and process restart. Use monotonic time for elapsed intervals where supported.
3. **MIMPI overlapping windows.** Extend idempotence beyond identical window fingerprints to partially overlapping windows. Define deterministic episode membership and preserve the append-only ledger. Test restart/replay and concurrent consolidation.
4. **NEURO sensitivity and coupling.** Add deterministic parameter sweeps for arousal, stress, plasticity, recovery, and cross-subsystem coupling. Include range/invariant assertions and baseline snapshots.
5. **Ledger integrity and recovery.** Add crash-injection tests around `append_many`, checksum validation, torn final line recovery and backup/restore. Never silently rewrite historical records.
6. **NADI boundary.** Exercise API v1 health, backpressure, request timeout, malformed payloads, authentication, restart and fallback. Keep AI chat inference separate from AC kernel status/telemetry.
7. **Scientific claim discipline.** Describe the system as an artificial-consciousness architecture/model with measurable internal states. Do not claim subjective experience or consciousness has been scientifically demonstrated.

## Release gates

- No destructive rewrite of either repository history; no force-push.
- Separate least-privilege credentials for Ocha and AC.
- Private source remains in a private GitHub repository; no source encryption workaround.
- Run full Ocha tests with dependencies installed and AC Python suites.
- Validate both operator ZIPs, checksums, secret/runtime exclusions and provenance.
- Update both bases, command/provider/source component registries, changelogs, architecture and `AI_CONTEXT.md` in the same paired maintenance cycle.
