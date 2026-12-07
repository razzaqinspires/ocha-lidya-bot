# Release Report — Ocha v1.10.77 / AC v2.1.2

Date: 2026-12-06

## Baseline and provenance

- Ocha baseline: supplied v1.10.76 operator source ZIP, extracted as a local source snapshot. It contains no `.git`, `node_modules`, or package lock.
- AC baseline: paired v2.1.2 archive extracted to a separate sibling workspace. The 26 Python files are preserved; only `OCHA_COMPONENT_RELEASE.json` and `CHANGELOG.md` compatibility metadata are paired to Ocha v1.10.77.
- This workspace is not verified as the VPS checkout or GitHub `main`. No GitHub push, VPS deployment, live WhatsApp session or host startup hook was tested.
- Production path remains `/root/ocha-lidya-bot`; upgrade is in-place.

## Implemented

- Added a bounded Baileys transport watchdog using native WebSocket state; idle inbound traffic is not used as a failure signal. Recovery now waits for the actual `connection.update: close` event (not the return value of `sock.end()`) before allowing the existing reconnect path; missing close events fail closed.
- Added atomic runtime heartbeat/status with verified PID process identity, derived live states, and event-loop delay summary (mean/p95/max in milliseconds). The delay metric is diagnostic only and does not independently trigger socket restart.
- Corrected `wa:diagnose` to separate static host readiness from actual runtime/socket state.
- Added `npm run runtime:status` for live WhatsApp and model-catalog worker diagnostics.
- Changed the model-catalog status projection so an old JSON `HEALTHY` field cannot override a missing PID or stale heartbeat.
- Added the Linux NADI parent-death wrapper for the locally spawned NADI process; AC Python implementation and NADI API v1 remain unchanged.
- Added single-instance PM2 configuration, an operator start helper, and startup-hook guidance for non-systemd hosts. The operator overlay excludes `.env`, `config/runtime.json`, sessions, runtime data and logs so the production configuration is retained.
- Preserved terminal disconnect policy and explicit-401-only credential quarantine; no credentials are automatically deleted by the watchdog.

## Validation

- Full Node suite: **565 tests, 558 passed, 0 failed, 7 skipped**. The seven skips are environment-dependent (missing `acorn` package and optional private-runtime/Baileys import availability); no test failures remain.
- Focused WhatsApp watchdog/runtime status, NADI parent-death, stale model-catalog worker, connection/auth and process supervisor checks: **53/53 passed** (after including PM2 profile assertions).
- JavaScript syntax: **371 files passed**. Markdown docs: **200 files**, all local links validated after correction.
- Private runtime integrity: **4/4 immutable modules verified**. Publication audit: **637 files scanned, 611 public candidates, 26 private files excluded; zero private-source fingerprint or credential-pattern hits**.
- AC validation: Python compilation passed; core self-test **8/8**; privacy/scope/sidecar **5/5**; lifecycle/stability **10/10**. All **26 Python files** match the previous v2.1.2 archive byte-for-byte.
- The strict env inventory gate and Prettier format check are not claimed passed in this source-only workspace because dependencies are not installed. No live WhatsApp socket, PM2 host startup hook, VPS installation, or real reboot recovery has been verified.
