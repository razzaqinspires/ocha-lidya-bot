# Release Report — Ocha v1.10.65 / AC v2.1.2

Date: 2026-11-29
Source baseline: supplied Ocha v1.10.64 operator package and independent AC v2.1.2 source snapshot. Workspace has no root `.git` metadata; this is a local operator release, not a commit, remote sync, GitHub push, or VPS deployment.

## Problem analysis

The operator log contained four independent conditions: (1) the `prestart` hook attempted a very large local Ollama binary download and timed out; (2) Ocha's Auto Git Sync repeatedly attempted a GitHub push with a rejected PAT; (3) AC source Auto Git Sync could not find an independent nested `.git` checkout in the operator ZIP; and (4) WhatsApp closed the socket with `403 Connection Failure`. These conditions were incorrectly appearing together in the startup log even though only the WhatsApp transport failure prevented a live connection.

## Implemented

1. Ollama preflight is detection-only. `npm start` no longer downloads the Linux binary. `config/runtime.json` sets `autoInstallRuntime: false`; deliberate installation is exposed as `npm run llama:install`, and detection as `npm run llama:check`. Download uses bounded connect/retry/time settings, and installation does not create a systemd service or start the model server.
2. A shared `src/core/git-auth-policy.js` classifies GitHub PAT rejection, network failures and timeout separately, and provides a bounded exponential retry policy.
3. Ocha and AC Git lanes probe repository root, branch, allow-listed remote and GitHub read access before filesystem watcher creation and before staging/committing. A rejected/missing PAT disables that lane without blocking WhatsApp. Credentials are passed only through a temporary mode-restricted `GIT_ASKPASS` helper and never printed.
4. Ocha Auto Git Sync enters an authentication circuit-breaker after token rejection and stops repeated event-driven attempts. Transient non-auth failures use bounded backoff. A credential refresh in `.env` triggers a fresh remote validation before it resumes.
5. A missing nested AC Git checkout is informational and does not affect the NADI runtime. AC watcher creation is skipped until `npm run ac:git:setup` has prepared the independent nested checkout.
6. Baileys `fetchLatestWaWebVersion()` is called once per process with an 8-second timeout; the latest valid revision is passed to `makeWASocket`, otherwise the pinned package default is used. Disconnect logging now records bounded safe diagnostics. A 403 preserves the saved auth directory and stops automatic reconnect; it does not wipe or rewrite credentials.
7. README, connection recovery, two-repository Git sync guidance, startup troubleshooting, architecture/source indexes, changelogs, project continuity context and AC maintenance review were updated.

## Key changed source

- `scripts/bootstrap/llama-runtime.js`
- `config/runtime.json`, `src/core/runtime-settings.js`, `package.json`, `.env.example`
- `src/core/git-auth-policy.js` (new)
- `src/core/auto-git-sync.js`, `src/core/ac-auto-git-sync.js`, `src/core/auto-push-runtime.js`
- `src/index.js`, `src/core/connection-policy.js`
- `test/git-auth-policy.test.js` (new), `test/connection-policy.test.js`, `test/llama-runtime.test.js`

## Validation

Targeted tests for the new and modified policies: 16 passed, 0 failed. Full direct Node.js suite: 462 total, 461 passed, 0 failed, 1 skipped (the private Native Flow integration test requires the Baileys peer dependency, which is not installed in this isolated build workspace). The full suite passed after fixing test isolation: tests which change into temporary directories now give User Vault an explicit temporary `OCHA_ROO_ROOT`, preventing fixtures from writing into the source tree's persistent data directory. `npm test` lifecycle preflight was not run to completion here because the extracted workspace lacks the remaining runtime dependencies and the npm registry is not reachable; the equivalent `node --test` suite was executed directly. Syntax, documentation, publication, private-module integrity, AC Python and archive extraction results are in the final verification report.

## Verification boundary

The source tests cannot prove that GitHub accepts the operator's real PAT, that the nested AC repository has been cloned on the VPS, that WhatsApp will accept the account/session or that a local Ollama binary runs on this host. The `403` is not declared fixed solely by source changes: current Web revision negotiation and more detailed diagnostics are now used, but an account/device/network refusal still requires VPS-side validation. No session credentials are removed. No real token is needed in this conversation.

## AC maintenance

AC v2.1.2, its Python source, state algorithms and NADI HTTP API v1 are unchanged. Only `compatibleOchaVersion` metadata is paired to Ocha 1.10.65. See `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.65.md`.
