# Ocha v1.10.80 candidate — release report

**Status:** `DISCOVERED` · `PRESERVED` · `ANALYZED` · `ADAPTER_READY` · `TESTED` locally. Not `APPROVED`, `REGISTERED`, or `ACTIVE`.

## Changes

- Add finite PM2 supervisor CLI backed by Linux process identity, Ocha's existing single-instance runtime lock and PM2 state inventory.
- Keep PM2 as the only resident supervisor; do not add a competing auto-restart daemon.
- Add non-interactive `npm run update` and read-only `npm run update:check` using canonical GitHub repository and `main` only.
- Require clean source, stopped Ocha/PM2, a strictly newer remote package version, fast-forward ancestry and unchanged dependency contract.
- Create a private pre-update Git bundle before merge; verify syntax, Node tests, docs, publication and private-runtime source integrity after merge; roll back to the exact previous HEAD on failed validation when that rollback can be proven safe.
- Preserve existing online `.gitpull` coordination, WhatsApp auth/session, AC/NADI source, serializer, plugin registry and command aliases.

## Files added

- `src/runtime/process-inspection.js`
- `src/runtime/supervisor-policy.js`
- `src/runtime/update-policy.js`
- `scripts/runtime-supervisor.js`
- `scripts/update-transaction.js`
- `test/runtime-supervisor-policy.test.js`
- `test/update-policy.test.js`
- `docs/RUNTIME_SUPERVISOR_AND_UPDATE_1.10.80.md`
- `docs/architecture/PROCESS_SUPERVISOR_AND_UPDATE.md`
- `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.80.md`

## Validation

- Full Ocha `node --test`: 592 tests discovered, 585 passed, 0 failed, 7 skipped. Six skips are dependency-backed checks skipped because `acorn` is not installed in this source-only workspace; one optional peer-dependent check is skipped.
- Focused WhatsApp watchdog / auth recovery / incident journal / runtime status / supervisor / updater-policy regression set: 60/60 PASS after adding process scanner prefilter tests.
- JavaScript syntax check: 381 files PASS.
- Documentation validation: 211 Markdown files PASS; all local targets exist.
- Publication audit: PASS (695 filesystem entries indexed, 634 public candidates, 61 private exclusions; no private-source fingerprint or credential-pattern hit). Immutable private-runtime verification: PASS for 4 source modules.
- NADI API v1 integration: 1/1 PASS. AC v2.1.2 Python compile PASS, core self-test 8/8, privacy/scope/sidecar 5/5, lifecycle/stability 10/10.
- A duplicate `src/plugins/owner/message-lab.js` public copy was removed after SHA-256 equality with the preserved immutable copies under `.private/ocha-private-runtime`; the existing private copy and its manifest remain intact. This restores the repository's documented private-runtime boundary.
- Read-only supervisor CLI inventory completed its Linux process scan after the process prefilter correction and correctly returned `start_new_app` as the next possible policy state, then exited 2 because PM2 is not installed in this build container. No process was started. This is not a live VPS/PM2 activation test.
- Host PM2 launch and real GitHub fetch/merge/rollback remain NOT_VERIFIED. Dependency-complete `npm run check` (Acorn/dotenv not installed in extraction) and authenticated WhatsApp tests remain NOT_VERIFIED.
- The workspace has no `.git` metadata. The terminal updater intentionally rejects this source ZIP as an update target; it requires an authenticated canonical Git clone. Public GitHub `main` was last observed at Ocha `1.10.61`, older than the supplied local `1.10.77` baseline. The update version gate is expected to block a downgrade.

## Complete operator bundle

The complete operator ZIP is confidential and includes the required immutable `.private/ocha-private-runtime/` package. The embedded `docs/OCHA_OPERATOR_BUNDLE_MANIFEST_1.10.80.json` lists each included file and SHA-256. Live credentials, active runtime state, Git metadata, dependencies, contribution vaults, private project intelligence and the independent AC checkout are intentionally excluded; AC is supplied as a separate archive.

## Release metadata

`package.json` remains `1.10.77` intentionally. `1.10.80` is the local candidate version label, not an approved or deployed package release. No commit SHA or public push is claimed.
