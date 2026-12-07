# Release Report — Ocha v1.10.73 / AC v2.1.2

Date: 2026-12-04

## Scope

Repair the WhatsApp `405 Connection Failure` recovery path without removing or replacing the existing multi-file authentication state. Maintain the non-blocking first socket attempt and add a bounded forced refresh of the live WhatsApp Web revision after 405.

## Implemented

- Added `src/core/whatsapp-web-version-policy.js` to validate live revision metadata and decide whether a 405 retry is permitted.
- Updated `src/index.js` to keep the initial remote revision lookup in the background, record the revision/source used by each socket, force-refresh metadata after 405, compare the candidate to the rejected revision, and cap successful version-recovery attempts at two per process.
- A failed metadata refresh, an unchanged already-verified revision, or exhaustion of the attempt budget stops automatic reconnect with a diagnostic. No stale default is promoted as a live revision.
- No auth files are changed for 405. The existing explicit-401-only auth quarantine remains unchanged.
- Added regression tests for metadata shape, latest flag, revision equality/change, non-405 statuses and bounded attempts.

## Compatibility

No command, alias, provider order, serializer, database schema, auth/session format, or NADI HTTP API version changes. Private runtime source modules remain byte-identical; only its package/manifest version metadata is paired to 1.10.73. AC v2.1.2 Python source, equations, heartbeat implementation, memory ledger and NADI API v1 remain unchanged; only `compatibleOchaVersion` metadata is paired to 1.10.73.

## Validation status

- Full Node regression suite: 516 tests, 509 passed, 0 failed, 7 skipped. Six environment-inventory tests were skipped because `acorn@8.15.0` is declared but dependencies are not installed in this source-only workspace; one optional private-runtime import test was skipped because the Baileys peer dependency is absent.
- Focused WhatsApp connection/auth/version-recovery suite: 23/23 passed.
- JavaScript syntax: 356 files passed. Documentation: 171 Markdown files and local links passed.
- Private runtime integrity: 4/4 immutable source modules verified. Publication audit: 585 files scanned, 559 public candidates and 26 private paths excluded; no private-source byte match or credential pattern was found in the public candidate set.
- AC Python compilation passed; AC self-test 8/8, privacy/scope/sidecar 5/5, and extended lifecycle/stability 10/10 passed.
- Both independent ZIPs were built and passed `unzip -t`. The complete automated `maintain:two-bases` gate did not complete: `npm run check` stopped in strict environment inventory because `acorn` is not installed. This is recorded as an environment limitation, not a source syntax failure. The format check was not reached.

Live VPS WhatsApp handshake, account standing, production NADI heartbeat, provider health and actual 405 recovery remain NOT_VERIFIED until the operator installs this release and reviews runtime logs. The workspace is a supplied source snapshot without `.git`; no remote commit, GitHub push or deployment is claimed.
