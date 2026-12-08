# Artificial Consciousness Maintenance Report — Ocha v1.10.66 / AC v2.1.2

This maintenance was scoped to Ocha startup ordering and the optional final local AI fallback. The AC/NADI component was reviewed for coupling to the Llama startup lifecycle. No AC Python source, numerical algorithm, state transition, memory ledger, heartbeat, consent boundary, or NADI HTTP API v1 implementation was changed.

Ocha v1.10.66 initializes its core and remote AI providers without invoking Ollama. The local Llama provider is only reached after the configured remote provider chain and ChatNivo are exhausted. This is an inference-provider fallback and is not an AC/NADI dependency.

AC remains `ac-kernel-nadi@2.1.2`; only `compatibleOchaVersion` metadata is paired to `1.10.66`. Runtime tests measure software behavior and do not establish subjective consciousness.


## Follow-up maintenance review — worker lifecycle candidate

- **Subsystem reviewed:** Ocha detached AI Model Catalog worker lifecycle; AC/NADI `ac/nadi.py`, `ac/metrics.py`, and `ac/kernel.py` heartbeat integration were inspected separately.
- **Finding:** Ocha's worker heartbeat previously began only after provider initialization and the initial catalog refresh. Its persisted `active` flag could remain true after the worker process had exited. The AC NADI heartbeat already uses a managed, drift-corrected thread and OS-level process lock; it is not the same signal as the Node worker heartbeat.
- **Ocha candidate changes:** early process heartbeat, lifecycle states, PID start-time and command fingerprint verification, ownership-aware lock release, serialized stale-lock recovery, startup handshake, startup timeout, crash supervision, and bounded restart backoff.
- **AC source changes:** none. NADI oscillator equations, heartbeat interval, phase, coherence, kernel state, and NADI HTTP API v1 remain unchanged.
- **Formula/algorithm:** no AC mathematical formula changed. The Node process identity check compares Linux `/proc/<pid>/stat` start ticks and a SHA-256 fingerprint of `/proc/<pid>/cmdline`; this is process identity telemetry, not a consciousness metric.
- **Expected impact:** stale worker status is no longer sufficient for `HEALTHY`; worker crash recovery becomes observable and bounded; stale lock recovery is serialized.
- **Tests:** focused worker lifecycle tests 12/12 and existing model catalog tests 9/9 passed in the local candidate workspace. Full direct Node suite: 470 total, 468 passed, 1 failed because the workspace lacks the declared `acorn` dependency required by `test/env-inventory.test.js`, and 1 skipped because the Baileys peer dependency is absent. Syntax: 341 JavaScript files; docs: 128 Markdown files; NADI integration: 1/1; AC selftest: 8/8; `test_prime.py`: 5/5 core plus 10/10 extended; private runtime integrity: 4/4; publication audit passed. Strict environment inventory and release packaging are blocked by missing `acorn`/production dependencies. Live VPS checks remain pending.
- **Limitations:** an abandoned `.recovery` guard fails closed and requires operator verification before manual removal. The patch is based on the v1.10.66 archive, not the VPS HEAD containing five unpushed commits.
- **Operational test:** after the patch is rebased and deployed, inspect `.aimodels status`, `data/ai-model-catalog-worker.json`, and `data/logs/ai-model-catalog-worker.log`; verify `lifecycle=HEALTHY`, `healthy=true`, a recent heartbeat, and a live PID whose identity matches. Then terminate the worker process in a controlled test window and confirm the supervisor restores exactly one healthy worker.

This maintenance is an operational reliability improvement. It does not establish or claim subjective consciousness.
