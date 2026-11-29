# Final Verification Report — Ocha v1.10.65 / AC v2.1.2

Date: 2026-11-29
Release type: local operator source release. The supplied Ocha v1.10.64 operator archive was used as the baseline. This workspace has no root `.git` metadata; no commit, GitHub push, remote synchronization, or VPS deployment is claimed.

## Verified source changes

- `npm start` now performs Llama/Ollama runtime detection only. It does not initiate the multi-gigabyte binary download. `npm run llama:install` is the explicit installation action, and `npm run llama:check` only checks availability.
- Ocha and AC Git synchronization validate their repository context and GitHub read authentication before installing file watchers or staging changes. Rejected/missing credentials stop the affected sync lane without preventing Ocha from booting. Authentication failures are circuit-broken; transient network failures use bounded retry/backoff.
- An absent nested AC `.git` checkout is informational and does not indicate that the separately running NADI component is offline. `npm run ac:git:setup` is required only when independent AC source auto-sync is desired.
- Baileys WhatsApp Web revision negotiation is attempted once with a bounded timeout, and falls back to the pinned package version. A 403 remains a terminal connection state, logs bounded diagnostics, and preserves the existing authentication directory. This release does not claim that a server-side/account-side 403 has been resolved.
- Test fixtures that use User Vault now isolate `OCHA_ROO_ROOT` per test process, preventing tests from sharing or corrupting persistent source-tree test data.
- AC remains independent at v2.1.2. Python algorithms and NADI HTTP API v1 were not changed; only Ocha compatibility metadata is paired to v1.10.65.

## Automated checks

| Check                                     |                                                                                                                     Result |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------: |
| Direct Node.js test suite                 |                                                                                 462 total: 461 passed, 0 failed, 1 skipped |
| Targeted changed-policy / fixture tests   |                                                                                                        16 passed, 0 failed |
| JavaScript syntax check                   |                                                                                                           338 files passed |
| Markdown link/documentation validation    |                                                                                                           123 files passed |
| Strict environment inventory              |                                                                           passed; 359 JavaScript and 3 shell files scanned |
| Environment inventory                     |                       65 static names; 11 computed accesses remain, all test-only; 37 whole-environment pass-through sites |
| Immutable private Ocha runtime            |                                                                                  4 of 4 modules SHA-256 verified unchanged |
| AC Python compilation                     |                                                                                                                     passed |
| AC self-test                              |                                                                                                              8 of 8 passed |
| AC isolation/privacy checks               |                                                                                                              5 of 5 passed |
| AC extended stability/process/auth checks |                                                                                                            10 of 10 passed |
| Publication policy audit                  | 547 source files inventoried; 486 eligible; 61 private/excluded; no credential-value or private-source publication finding |
| Release archives                          |                                                       ZIP CRC/integrity checks passed; extracted archive validation passed |

The single skipped Node test requires the Baileys peer dependency, which is not installed in the isolated build workspace. The full suite was executed with `node --test` directly and passed. The `npm test` lifecycle preflight was not run to completion in this workspace because missing runtime dependencies could not be fetched from the unavailable npm registry. The operator's live log previously confirmed that its eight primary runtime dependencies were already installed.

## Release archive contents

The Ocha operator archive includes application source, scripts, documentation, private operator runtime modules, and release metadata. It intentionally excludes live `.env` credentials, WhatsApp sessions, runtime databases, logs, `node_modules`, Git metadata, and AC `.git` metadata. The AC archive contains its separate Python source without `__pycache__` artifacts.

Per-file and per-archive SHA-256 values are recorded in `SOURCE_FILE_MANIFEST.json`; archive-level metadata is recorded in `TWO_BASE_RELEASE_MANIFEST.json` and `SHA256SUMS.txt`.

## Operational boundaries and recovery

1. The operator must supply a valid fine-grained GitHub token locally in `.env` if Ocha source auto-sync is desired. `git ls-remote` verifies read authentication only; it does not guarantee GitHub Contents write permission or bypass branch protection. Never share the token in chat or logs.
2. The AC nested Git checkout is optional for NADI runtime. Run `npm run ac:git:setup` only when independent AC source auto-sync is required and after reviewing the setup backup/clone behavior.
3. A WhatsApp 403 may still be caused by an invalid/revoked session, linked-device state, a duplicate process, or host/network restrictions. Preserve `sessions/ocha-lidya/`; back it up before deliberately pairing again. Source changes alone cannot validate the account or VPS transport.
4. Llama installation is now explicit. Use `npm run llama:check` to inspect availability. Use `npm run llama:install` only when the host has sufficient disk space and stable bandwidth.
5. This is a source bundle only. It has not been deployed to the VPS and has not undergone a live WhatsApp pairing, payment, broadcast, or online Git push test.

## Reproduction commands

```bash
npm run check
node scripts/validate-docs.js
node scripts/install-private-runtime.js --verify-only
node --test
node scripts/publication-audit.js
```
