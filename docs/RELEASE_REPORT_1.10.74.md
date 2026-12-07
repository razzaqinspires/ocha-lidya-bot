# Release Report — Ocha v1.10.74 / AC v2.1.2

Date: 2026-12-05

## Baseline and scope

Built from the supplied Ocha v1.10.73 operator ZIP. The source snapshot has no `.git`, `node_modules`, or package lock and is not independently verified as the latest VPS/GitHub revision. Changes are confined to traffic guard diagnostics, its Owner-private control surface, tests, metadata and documentation.

## Implemented

- Added `.guard traffic diagnose` and `.guard traffic history` within the existing Owner/private `guard` plugin. The existing canonical command and aliases are unchanged.
- Added structured pause provenance: pause kind, time, source and optional status code; last-pause data remains visible after resume.
- Connection-close policy passes kind/source/status metadata into the guard. Provider 401/403 errors classify as `access_denied`; rate limit is `rate_limit`; Owner pause is `owner_manual`.
- Older state JSON remains loadable. Active legacy pauses without classification are labeled `legacy_unknown`, not guessed.
- Rate-limit expiry emits one `outbound_auto_resumed` audit event. Manual/access-denied pauses still require explicit Owner review/resume.
- Audit reader now returns a limited allow-list including reason, transport, pause kind and cooldown end; raw chat references and payload contents remain excluded.

## Compatibility

- No new command descriptor, alias, provider, serializer, database table/schema or NADI route was added. Existing `.guard` remains `ownerOnly` and `privateOnly`.
- Existing outbound rate, duplicate suppression, and fail-closed semantics are preserved. Blocked messages are not queued or replayed.
- Credentials and session directories are not read or modified by this feature.
- AC remains v2.1.2; Python source, formulas, memory ledger, heartbeat and NADI API v1 are unchanged. The independent AC marker is paired to Ocha v1.10.74 only.

## Validation

- Full direct Node test suite: **520 total / 513 passed / 0 failed / 7 skipped**. The skips are optional dependency-dependent tests in this source-only workspace.
- Focused regression batch (traffic guard, connection policy, menu/registry, Owner security and NADI integration): **27/27 passed**.
- JavaScript syntax: **356 files passed**.
- Documentation: **178 Markdown files passed**, including local link targets.
- Private runtime integrity: **4/4 immutable source modules verified**.
- Publication audit: **593 files scanned / 567 public candidates / 26 private files excluded**, with no private-source byte match or credential-pattern finding in the public candidates.
- Command registry static audit: **53 plugin JS files / 52 descriptors / 94 aliases / 146 normalized identifiers / 0 collisions**. `diagnose`, `doctor` and `history` remain nested tokens on `.guard`.
- AC v2.1.2: Python compile passed; self-test **8/8**, privacy/scope tests **5/5**, extended lifecycle/stability tests **10/10**; Ocha-to-NADI HTTP API v1 integration **1/1 passed**.
- The strict environment inventory step (`node scripts/sync-env-example.js --check --strict`) is **BLOCKED** because the declared `acorn` package is not installed in the source-only workspace. `npm run check` therefore does not fully pass here. Prettier is also absent, so formatting check was not run.
- Both independent base archives are generated and verified separately; no AC Python source is included in the Ocha ZIP.

See `TWO_BASE_QA_REPORT.json` for machine-readable details.

Live WhatsApp delivery, actual VPS state, real pause provenance for the incident at 2026-12-04 19:17 WIB, NADI production heartbeat, provider health and GitHub publication are NOT_VERIFIED from this source-only workspace.
