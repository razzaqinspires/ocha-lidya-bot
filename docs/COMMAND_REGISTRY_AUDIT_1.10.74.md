# Command Registry Audit — Ocha v1.10.74

## Scope and provenance

Static scan of the supplied v1.10.73 source snapshot after the v1.10.74 update. This is not a live `.commandaudit scan` of the connected VPS and does not inspect persisted ACIE dynamic registry state.

## Static inventory

| Metric                                        | Result |
| --------------------------------------------- | -----: |
| JavaScript files under `src/plugins/` scanned |     53 |
| Public source plugin descriptors              |     52 |
| Static aliases                                |     94 |
| Normalized canonical names + aliases          |    146 |
| Canonical/alias collisions                    |      0 |
| New canonical commands                        |      0 |
| New registered aliases                        |      0 |

The existing `guard` descriptor remains in `src/plugins/owner/guard.js`, with aliases `commandguard` and `antispam`, `ownerOnly: true`, and `privateOnly: true`. `diagnose`, `doctor`, and `history` are parsed only as nested arguments after `.guard traffic`; none is a new command or alias. There is no standalone `.doctor` command.

## Security and visibility

- The Owner plugin remains unavailable in group chats due to `privateOnly: true`.
- The diagnostic/history output is reachable through that existing Owner-only descriptor; the feature does not add a public menu row.
- The diagnostics read a bounded allow-list from the audit log and do not print raw JIDs, chat references, message text, or payload hashes.
- Dynamic ACIE/private runtime command state requires an actual VPS-side scan after deployment and is not asserted by this local static audit.

## Validation

`test/menu-real-plugin-inventory.test.js` verifies descriptor inventory, private visibility and canonical/alias collision uniqueness. Focused test run passed 3/3 tests in this area. See `docs/RELEASE_REPORT_1.10.74.md` for the full QA boundary.
