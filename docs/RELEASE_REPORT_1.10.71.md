# Ocha v1.10.71 release verification report

## Scope

Stabilize WhatsApp pairing-code requests, bound recovery of rejected auth state, protect the WhatsApp process from source-update handoffs during pairing, and synchronize release documentation and paired AC metadata.

## Source changes

- `src/core/whatsapp-auth-recovery.js`: stable WebSocket wait (5 seconds), bounded timing constants, provisional pairing marker cleanup, complete auth-directory quarantine, application-root and real-path validation, symlink rejection, and recovery cooldown.
- `src/core/connection-policy.js`: recovery requires explicit 401, pairing mode, enabled recovery, registered or partial auth material, and no previous recovery.
- `src/index.js`: stable transport gating, maximum two pairing attempts per socket, one delayed 428 retry only while the same socket remains OPEN, and gated auth quarantine.
- `src/core/runtime-handoff-policy.js` and `src/index.js`: defer handoff while unauthenticated/pairing/reconnecting/recovering; require 90 seconds of authenticated stability for a small core batch; batches above 12 files require manual restart.
- Regression tests cover stable WebSocket timing, provisional credentials, 401-only quarantine, 405/428 preservation, application-root escape, parent-directory symlink escape, handoff stability, bulk-update behavior and AC watcher debounce.

No command, alias, provider, serializer, database schema, or outbound traffic-guard policy is added or changed.

## Verification results

| Check                                    |                                                                                                           Result |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------: |
| Full Node test suite                     |                                                                **498 passed / 0 failed / 7 skipped** (505 total) |
| Focused pairing/auth/handoff suite       |                                                                                                 **24/24 passed** |
| JavaScript syntax                        |                                                                                             **352 files passed** |
| Markdown/local links                     |                                                                                             **160 files passed** |
| Private runtime integrity                |                                                                        **4/4 immutable source modules verified** |
| Publication audit                        |                     **567 scanned; 541 public candidates; 26 private excluded; no credential/source leak found** |
| AC Python compile                        |                                                                                                       **Passed** |
| AC self-test                             |                                                                                                   **8/8 passed** |
| AC privacy/scope/sidecar tests           |                                                                                                   **5/5 passed** |
| AC extended stability/process/auth tests |                                                                                                 **10/10 passed** |
| Ocha-to-NADI HTTP API v1 integration     |                                                                                    **Passed in full Node suite** |
| Two-base ZIP integrity                   | **Passed; 583 Ocha entries and 35 AC entries; no .env, sessions, live data, logs, node_modules or .git entries** |
| Two-base ZIP integrity                   |                                                              **See generated manifest/checksum after packaging** |

Seven Node tests were skipped because this source-only workspace has no installed `node_modules`: six environment-inventory tests require `acorn` (declared in `package.json`) and one private-runtime integration test requires the Baileys peer package. The rest of the Node suite completed successfully. The strict AST environment inventory was therefore NOT_RUN in this workspace; the pre-existing generated inventory was not modified by this release.

## Artificial Consciousness maintenance

AC v2.1.2 Python source, numerical algorithms, memory ledger and NADI HTTP API v1 are unchanged. Only `OCHA_COMPONENT_RELEASE.json` compatibility metadata is paired to Ocha v1.10.71. AC compile, self-test, privacy/scope and extended stability tests passed. See `ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.71.md`.

Release archives: `ocha-lidya-bot-v1.10.71-operator.zip` (584 entries) and `artificial-consciousness-component-v2.1.2.zip` (35 entries). Both ZIP integrity checks passed; exact SHA-256 values are in the external `SHA256SUMS.txt` and `TWO_BASE_RELEASE_MANIFEST.json` alongside the archives.

## Not verified

Live WhatsApp pairing, WhatsApp account standing, VPS deployment, provider availability, Docker/Podman host runtime capability, GitHub remote authentication, and live NADI heartbeat are not verified by local source tests. The printed pairing code is not proof of server-side acceptance; verify phone confirmation and `connection: open`.
