# Release Report — Ocha v1.10.75 / AC v2.1.2

Date: 2026-12-05

## Baseline and provenance

- Ocha baseline: local v1.10.74 operator source snapshot, ultimately derived from the supplied v1.10.73 archive. No `.git`, package lock, `node_modules`, VPS mount, or authenticated WhatsApp session is present in this workspace.
- This release is a source-snapshot build, not a verified mirror of the latest GitHub or VPS source. No upstream commit SHA is claimed.
- Existing production installation path remains `/root/ocha-lidya-bot`; release deployment is intended as an in-place overlay.

## Implemented

- Added an in-process serialized write queue for WhatsApp Traffic Guard state persistence.
- Captured an immutable state snapshot and target path for each requested write.
- Replaced the shared fixed temporary filename with a unique exclusive temporary file.
- Synced temporary-file contents before atomic rename; re-applied state-file mode `0600` and attempted directory fsync where supported.
- Added failure cleanup and queue recovery so one failed write does not poison later persistence operations.
- Added tests for 40 simultaneously scheduled pause/resume transitions, final persisted ordering, temporary-file cleanup, failed-rename propagation and subsequent queue recovery.

## Compatibility and scope

- Persisted JSON state schema and public functions remain unchanged.
- Existing Owner/private `.guard` descriptor and aliases are unchanged. No canonical command or alias was added.
- Pause kinds, explicit Owner resume requirements, rate-limit cooldown duration, outbound rate/deduplication policy, audit schema, WhatsApp 405 recovery and credential/session behavior are unchanged.
- Blocked outbound messages are not queued or replayed.
- The queue is process-local, not a cross-process lock. Existing single-instance runtime locking remains required.
- AC remains v2.1.2 with NADI HTTP API v1. All 21 Python source files were compared byte-for-byte with the previous paired AC v2.1.2 archive: 0 changed, 0 missing, 0 added. Only `OCHA_COMPONENT_RELEASE.json` compatibility metadata was paired to Ocha v1.10.75.

## Validation results

- Full Node suite via `node --test`: **522 total / 515 passed / 0 failed / 7 skipped**.
- Traffic Guard suite: **12/12 passed**.
- Focused regression batch (Traffic Guard, connection policy, Owner security, command/menu registry and NADI integration): **29/29 passed**.
- JavaScript syntax: **356 files passed**.
- Documentation validator: result recorded after the final release report and command audit files were added.
- Private runtime integrity: **4/4 immutable source modules verified**.
- Publication audit before the final documentation additions: **599 files scanned / 573 public candidates / 26 private files excluded**, with no private-source byte match or credential-pattern finding. Final count is recorded in the generated QA report.
- AC Python bytecode compilation passed.
- AC core self-test: **8/8 passed**.
- AC privacy/scope/sidecar tests: **5/5 passed**.
- AC extended lifecycle/stability tests: **10/10 passed**.
- Ocha-to-NADI HTTP API v1 integration: **1/1 passed**.
- Static command registry inventory carried forward after source review: **53 plugin JavaScript files / 52 descriptors / 94 aliases / 146 normalized identifiers / 0 collisions**. No plugin descriptor or alias changed in v1.10.75.

## Environment limitations

- `npm run check` runs the syntax checker successfully but stops at strict environment inventory because declared dependency `acorn` is not installed in this source-only workspace.
- `npm run format:check` could not run because the Prettier CLI is not installed.
- The workspace has no package lock. Dependencies were not installed or upgraded automatically.
- A local ACIE audit can report only the contents of this source archive; no live VPS registry state/provider health was available.
- Live WhatsApp delivery, live guard-file permissions on the host, NADI production heartbeat, provider availability, VPS deployment and GitHub publication are **NOT_VERIFIED**.

## Release status

Source and regression tests: `TESTED`.
AC source: `PRESERVED`.
Two independent packages: packaging result is recorded in `TWO_BASE_RELEASE_MANIFEST.json` and `TWO_BASE_QA_REPORT.json` after build.
Production deployment: `NOT_DEPLOYED`.
