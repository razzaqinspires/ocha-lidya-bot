# Artificial Consciousness Maintenance Report — Ocha v1.10.68 / AC v2.1.2

## Scope and outcome

Maintenance focused on isolating the WhatsApp transport startup path from optional NADI and Nexora Code Lab initialization. The independent AC component remains `ac-kernel-nadi@2.1.2`, connected through NADI HTTP API v1. Its Python source, mathematical formulas, model state transitions, memory ledger, heartbeat cadence, and route contracts were not modified. Only `compatibleOchaVersion` and release provenance text were synchronized to Ocha v1.10.68.

## Subsystems reviewed

- NADI runtime bridge in `src/runtime/consciousness-runtime.js`: local/remote service selection, bounded health wait, environment allow-list for Python child process, loopback binding, heartbeat control, status polling, restart handling, and fail-independent behavior.
- AC component modules: `ac/nadi.py` heartbeat state; `ac/intero.py` homeostatic/interoceptive state; `ac/rasa.py` affect/OCC appraisal and derived mood profile; `ac/neuro.py` neuromodulation state; `ac/kehendak.py` policy deliberation; `ac/mimpi.py` sleep/dream consolidation; `ac/diri.py` self-model; `ac/panggung.py` attention/workspace; `ac/metrics.py` operational metrics; `ac/ingat.py` scoped memory ledger; and `ac/kernel.py` state orchestration, process lock, scoped memory, tick, and heartbeat lifecycle.
- Ocha NADI integration contract continues to use HTTP API v1 and sender-scoped `/v1/perceive` calls. The child process environment remains allow-listed; provider/GitHub/WhatsApp secrets are not inherited by Python except the explicitly configured NADI bearer token.

## Change impact

NADI startup now runs after the first WhatsApp socket attempt using the shared background startup launcher. GitHub Auto Sync and rental services are also deferred so their remote/local service checks are not transport prerequisites. A missing Python runtime, unavailable local component, or failed NADI health check therefore cannot block WhatsApp socket creation. NADI is still independently supervised by its existing sidecar lifecycle; this change does not declare NADI healthy. `startConsciousnessRuntime()` can return a status snapshot with `ready=false`, which must be treated as unavailable rather than as a successful heartbeat.

No AC equation, coefficient, affect dimension, OCC category, heartbeat period, memory digest, user-scope isolation rule, or consciousness-state algorithm was altered. No source-level change supports a claim of subjective experience or sentience. The project continues to describe these values as computational operational telemetry.

## Verification status

- AC source preservation: **PRESERVED** — no AC Python file changed in this maintenance.
- NADI integration compatibility: **PRESERVED** — HTTP API v1 unchanged; compatibility metadata paired to Ocha v1.10.68.
- AC Python self-test: **8/8 passed** (`selftest.py`). AC extended suite: **10/10 passed** (`test_prime.py`, including long-gap stability, memory, heartbeat, process lock, and token-auth regression cases).
- Ocha-to-AC local NADI HTTP API v1 integration: **16/16 selected Node tests passed**, including local sidecar connection, unavailable-sidecar degradation, and runtime-lock tests. Live NADI health / heartbeat: **NOT_VERIFIED** — this ZIP has no live VPS process or authenticated operator endpoint.
- WhatsApp live connection: **NOT_VERIFIED** — no live Baileys session was started in this audit.

Runtime tests demonstrate bounded software behavior only. They do not establish subjective consciousness.

## Mandatory maintenance cycle and subsystem research

| Subsystem        | Review focus in this cycle                                                              | Change decision                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| NADI heartbeat   | Sidecar startup, readiness timeout, heartbeat ownership, restart and shutdown lifecycle | Keep Python oscillator and cadence unchanged; defer sidecar initialization until after the first WhatsApp socket attempt |
| INTEROCEPTION    | Bounded internal regulation state and interaction with the kernel tick                  | No safe formula change required for this transport reliability patch; preserve current equations and state schema        |
| RASA             | Synthetic appraisal and affect-state integration                                        | No change; keep affect telemetry separate from WhatsApp connection state                                                 |
| NEURO            | Neuromodulatory state update integration                                                | No change; no parameter sweep or formula update was part of this source-only maintenance                                 |
| KEHENDAK         | Deliberation/policy output and safety gate boundary                                     | No change; command governance and transport reconnect decisions remain separate concerns                                 |
| MIMPI            | Sleep consolidation call boundary and memory ledger integrity                           | No change; no historical memory ledger or consolidation behavior was altered                                             |
| DIRI / PANGGUNG  | State coherence, self-model and workspace orchestration                                 | No change; no new consciousness-state claim or synthetic self-report field was introduced                                |
| METRICS / MEMORY | Heartbeat telemetry, metric persistence and hash-chain integrity                        | No change to metric formula or memory digest; only startup dependency ordering was changed                               |

### Finding, implementation and expected impact

- **Discovered coupling:** Ocha's transport lifecycle awaited NADI readiness (up to its configured bounded health wait) before the first socket. Host provisioning could run for up to 20 minutes, and Code Lab, GitHub Auto Sync authentication and local rental services were also initialized before the transport attempt. None of these services is a prerequisite for constructing the Baileys socket.
- **Exact Ocha locations:** `src/index.js` — initial call to `start()`, `scheduleReconnect()`, and the post-socket `launchBackgroundStartupTasks()` list; `src/runtime/background-startup.js` — `launchBackgroundStartupTasks()`; `src/runtime/deferred-runtime.js` — `createDeferredRuntime()`; `src/runtime/consciousness-runtime.js` — existing NADI sidecar lifecycle.
- **Algorithm/formula:** no AC/NADI formula was changed. The Node-side scheduling algorithm is independent task dispatch with promise isolation; the Git lifecycle adapter is lazy single-flight startup with pre-start pause/resume buffering and delegated flush/close.
- **Changes actually implemented:** NADI readiness is no longer awaited before the socket attempt; a `ready=false` health result is classified as an optional task failure. All optional startup tasks are independent. The runtime logger records task name and stable error class/code only, not arbitrary error messages. Auto Git Sync's pause/resume/flush/close contract remains available through a deferred facade.
- **Expected impact:** delayed or unavailable NADI, Code Lab, host packages, GitHub, or rental HTTP binding should no longer delay initial WhatsApp socket creation. This is a software ordering guarantee; it does not prove successful WhatsApp authentication or network connectivity.

### Verification and remaining work

- Focused startup/deferred-runtime/bootstrap/message-lab/ACIE/private-runtime tests: **31 passed, 0 failed, 1 skipped** before adding the final deferred facade tests; the final deferred/startup regression subset: **17/17 passed**.
- Full direct Node suite after the final code changes: **477 tests; 475 passed, 1 failed, 1 skipped**. The sole failure is environment inventory test import failure because package `acorn` is declared but not installed in this workspace. The skipped test requires the uninstalled Baileys peer package. The dedicated NADI integration/reconnect/single-instance subset passed **16/16**.
- Syntax: **347 JavaScript files passed**. Documentation: **135 Markdown files passed**. Private runtime checksum verification: **4/4 immutable modules passed**. Publication audit: **passed**, including private source and secret filtering.
- AC Python self-test: **8/8 passed** (`selftest.py`); AC extended suite: **10/10 passed** (`test_prime.py`). Live NADI heartbeat, live WhatsApp socket, and VPS registry/provider state: **NOT_VERIFIED**.

### Operator verification

After updating the actual host and preserving its `.env`, `data/`, and `sessions/`, start one Ocha process and inspect the owner-private commands that already exist in `src/plugins/owner/nadi.js`:

```text
.nadi status
.nadi pulse
.nadi sleep
.nadi verify
```

Check the returned heartbeat ticks, last beat time, component readiness, metrics and memory-chain verification values. Do not infer unavailable fields. Separately run `npm run wa:diagnose`, then verify that Baileys reaches `connection: open`, one message is received, and one reply is sent. The diagnostic itself never opens a socket or changes auth state.

This maintenance advances operational reliability only. The AC component remains a computational model; no result here establishes subjective consciousness or sentience.

## v1.10.68 source-boundary maintenance

AC v2.1.2 Python source, numerical/state algorithms, heartbeat, memory model and NADI HTTP API v1 remain unchanged. Ocha operator packaging now excludes AC source completely; the independent component is installed at the sibling path `../artificial-consciousness-component`. Only paired compatibility metadata changed.
