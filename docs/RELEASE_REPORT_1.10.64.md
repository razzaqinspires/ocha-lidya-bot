# Release Report — Ocha v1.10.64 / AC v2.1.2

Date: 2026-11-29
Source baseline: supplied Ocha v1.10.63 operator package. The workspace has no `.git` metadata; this is a local source release, not a commit or upstream push.

## Implemented

1. Self-service account registration in the existing encrypted User Vault. New users start as `registeredAt: null` and `premium: false`. Dispatcher and menu gates expose only `.menu` and registration entry points until registration. Legacy profiles are migrated as registered to preserve existing access.
2. Premium plan catalog with three designed image cards and Native Flow actions. Default 30-day entitlements: Pratama 100 feature credits / 1 website slot / 5 broadcast tokens; Profesional 300 / 2 / 15; Ultimate 600 / 3 / 30. Package price is intentionally `null` until Owner configures it.
3. User checkout and payment reporting using the existing payment registry (QRIS, OVO, GoPay, DANA, SeaBank). Payment picker uses `single_select`; account instructions use `cta_copy`; default order is 30 days and duration options include 30/60/90/180/360 days. Proof images are stored privately and forwarded to Owner. Premium activates only after manual Owner approval.
4. Owner membership controls for invoice listing, approval/rejection, manual grant/revocation, package price/quota configuration, and evidence retrieval.
5. Website Builder Premium access with package slots and feature-credit costs: create 10, edit/editor 1, post/share 2, publish 5. Existing rental and verified-account access remains supported.
6. `.broadcast` / `.bc` with admin-group targeting, preview, sender-bound five-minute confirmation, maximum 10 groups per operation, one token per successful delivery, and failed-delivery refunds.
7. Documentation, architecture diagrams, command/source registries, release builder metadata, project continuity context, and AC maintenance report updated.

## Key source files

- `src/core/registration-policy.js`
- `src/core/premium-command-policy.js`
- `src/core/plugin-execution.js`
- `src/core/dispatcher.js`
- `src/ai/user-profiles.js`
- `src/plugins/general/register.js`
- `src/plugins/general/premium.js`
- `src/plugins/general/broadcast.js`
- `src/premium/service.js`
- `src/rental/website-sites.js`
- `assets/premium/pratama.png`, `profesional.png`, `ultimate.png`

## Verification results (final audit)

- Full direct Node test suite: **456 total, 455 passed, 0 failed, 1 skipped**. The one skipped test is the private-runtime integration path, which requires the Baileys peer dependency; the clean source workspace intentionally has no `node_modules` directory.
- The environment-inventory test initially detected a stale generated `docs/ENVIRONMENT_VARIABLES.md`. The file was regenerated with `node scripts/sync-env-example.js --strict`, and the full test suite then passed. The inventory scanned 357 JavaScript files and 3 shell scripts; 11 computed environment references are test-only and there are **zero unresolved computed production environment reads**.
- `node scripts/check-syntax.js`: **336 JavaScript files passed**.
- `node scripts/validate-docs.js`: **118 Markdown files passed**, and all local documentation links resolve.
- `node scripts/install-private-runtime.js --verify-only`: **4/4 immutable private runtime source modules verified**.
- `node scripts/publication-audit.js`: **560 filesystem entries audited; 478 public files eligible and 82 private files excluded**. No private-source fingerprint or credential-pattern leak was detected in eligible public files.
- Static plugin inventory: **52 descriptors across 53 JavaScript files**, 94 aliases, 146 normalized identifiers, zero collisions, and two `menu:false` descriptors.
- An AST import-reference scan covered 228 active JavaScript modules and 877 static import references: zero missing required relative imports and zero undeclared external packages. The one unresolved private-runtime reference is an intentionally optional lazy `callMusic.js` import inside a `try/catch`; Call Music is not advertised as an active runtime capability by this release. Immutable `original-source/` receipts are provenance copies and are not runtime import roots.
- AC component v2.1.2: Python compile passed; `selftest.py` **8/8**; privacy/scope, heartbeat, and sidecar extended checks **5/5**; additional stability/process/authentication checks **10/10**.
- The local workspace has no installed project `node_modules`. A temporary, non-packaged link to the preinstalled `acorn@8.15.0` was used only to execute the source-inventory test. An npm dependency installation attempt timed out while reaching the registry; no dependency installation was claimed. Dependencies remain declared in `package.json` and must be installed on the target host.

## Scope of verification

The checks above establish source syntax, static documentation integrity, declared import paths, profile/payment/entitlement policy tests, broadcast quota logic, AC numerical/integration tests, and archive integrity. They do **not** establish that every external integration works against a live service. Dynamic plugin loading with all production dependencies, Baileys Native Flow rendering, authenticated WhatsApp login, real payment settlement, live group broadcast delivery, AI provider authentication, and VPS deployment remain unverified.

## Not verified / activation constraints

- Package prices are NOT_CONFIGURED. Users cannot create payable invoices until Owner sets all three package prices.
- Native Flow carousel/button rendering is NOT_VERIFIED on an authenticated WhatsApp client because Baileys and the private runtime peer dependency are not installed in this workspace. The UI falls back to text when Native Flow is unavailable.
- Real payment settlement, QRIS scan, bank/e-wallet transfer and Owner review have NOT been tested against live accounts.
- Broadcast delivery to live WhatsApp groups has NOT been verified. Only policy helpers and quota accounting were tested.
- No VPS deployment, WhatsApp session login, Git commit, or remote push was performed.

## Owner configuration before activation

Set each package's 30-day price with the Owner-only command:

```text
.premium set pratama <harga30hari> [kredit] [broadcast] [website-slot]
.premium set profesional <harga30hari> [kredit] [broadcast] [website-slot]
.premium set ultimate <harga30hari> [kredit] [broadcast] [website-slot]
```

Verify recipient/account details in the existing payment registry before enabling customer orders.

## Generated two-base operator artifacts

The final paired release artifacts were rebuilt from the audited working tree into `ocha-lidya-v1.10.64-release-audited/` and extracted again into a clean verification directory.

| Artifact                                        | Files |            Size | SHA-256                                                            |
| ----------------------------------------------- | ----: | --------------: | ------------------------------------------------------------------ |
| `ocha-lidya-bot-v1.10.64-operator.zip`          |   555 | 2,156,667 bytes | `22a1492619d2f1956ceaa2b93a61a3d0b4b84871d7218fd54e23c859742a5aea` |
| `artificial-consciousness-component-v2.1.2.zip` |    35 |    69,937 bytes | `edc0ffdd70a6ad0b1551bc2cb356949c479691b9a95a08827c69ef59f2a0401e` |

Both ZIP archives passed integrity checks, their SHA-256 hashes match the generated release manifest, and their extracted file counts match the manifest. The extracted Ocha bundle passed syntax validation (336 JavaScript files), documentation/link validation (118 Markdown files), private-runtime integrity verification (4/4 immutable modules), strict environment inventory freshness validation, and the full Node test run (456 total, 455 passed, 0 failed, 1 skipped). The skipped test explicitly requires the Baileys peer dependency, which is not installed in the clean source bundle. The extracted AC bundle passed Python compilation, `selftest.py` (8/8), isolation/bridge checks (5/5), and extended tests (10/10).

The Ocha archive contains source, tests, assets, scripts, configuration examples and project documentation. It intentionally excludes `.env` secrets, session credentials, `node_modules`, runtime databases/journals, logs, `__pycache__`, and nested `.git` metadata. These are runtime/operator-local state and must not be copied from another deployment as source. Install dependencies from `package.json` on the target host; `node_modules` is not bundled. The operator bundle includes selected ignored private source for deployment convenience and must not be uploaded to the public Git repository.

## AC maintenance boundary

AC remains `ac-kernel-nadi@2.1.2`, NADI HTTP API v1. No AC Python source, algorithm, memory ledger, heartbeat or state transition was modified. Only the Ocha compatibility marker was updated to v1.10.64. See `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.64.md`.
