# Ocha Lidya AI v1.10.63 — Release Report

## Scope

Update the command menu design to use the repository's actual private ButtonBuilder contract; repair the serializer bridge and explicit public text fallback; update the owner Message Test Lab directory; add the Lumóra catalog shortcut; add Website Builder/Games labels; and implement privacy-preserving workload/recommendation tracking with worker threads.

## Changes

- `.menu` is built from the active plugin list. Main menu actions include `.order_lumora` when registered, WhatsApp catalog CTA, official website CTA, and an optional per-user recommendation. The banner is loaded from the repository-local `assets/menu-banner.jpg` rather than relying on a GitHub blob response at runtime.
- Category selection opens a new Native Flow card with executable command rows, bounded navigation, home action, catalog/website CTAs, and an eligible category-specific recommendation. `game` and `games` map to the same category. `website` is tagged `EXCLUSIVE`; the games category and entries are tagged `TRENDING`.
- `.order_lumora` is registered as a public general plugin; it shows the owner-supplied Lumóra Lavender 85g / 100ml product details, regular Rp49.900 and catalog Rp39.900, and links to the existing WhatsApp catalog. It does not process checkout or payment.
- `src/core/native-flow-ui.js` maps host cards onto the immutable private `ButtonBuilder`. Button order is preserved; supported actions are quick reply, CTA URL, CTA copy, CTA call, and multi-section single-select. It validates URL protocol and row bounds. The private helper emits the native-flow `biz` additional node.
- `src/private-runtime/public-serializer.js` handles mixed buttons in readable text-only mode. It never claims that public text fallback created working buttons and suppresses `cta_copy.copy_code` so sensitive copy payloads cannot leak into plain-text chat.
- `src/plugins/owner/message-test-catalog.js` now uses the shared adapter and exposes the existing 16 test suites with page navigation and `.test select all` on page 2. The private `.test` handler was not modified and no test 17 was invented.
- `src/core/plugin-execution.js` records successful plugin command usage after `execute()` returns. `src/core/menu-workload-tracker.js` requires user opt-in, HMAC-pseudonymizes identity, uses atomic mode-0600 local storage, bounds events/users and prunes after 30 days. `src/core/menu-recommendation-worker.js` ranks command candidates on a persistent worker thread. It receives no raw JID, message body or arguments and makes no external LLM request.
- Users control data with `.menu privacy on|off|status|reset`; individual tracking starts OFF. Owner can globally disable collection using `.setmenu analytics off`.
- Root/private runtime package metadata now identifies v1.10.63. AC remains independent v2.1.2; only compatibility metadata changes.

## Static registry audit

Source scan: 49 actual plugin descriptors across 50 JavaScript files (one helper module), 89 aliases, 138 unique normalized identifiers, zero collisions, two `menu:false` entries. `.test` remains an immutable owner/private runtime capability outside public plugin source inventory. The full static table is in `docs/COMMAND_REGISTRY_AUDIT_1.10.63.md`.

## Verification

Targeted suites:

- Menu model/renderer/serializer, Native Flow adapter contract, public text fallback, WorkloadTracker, menu settings, Message Test Lab, registry and config tests: **37 passed, 0 failed, 0 skipped** (includes action-count and independent CTA merchant-URL validation).
- Plugin execution integration: **1 passed**; verifies successful opted-in commands are tracked only after success, while failed plugin executions do not alter recommendations.
- Private-runtime/security/Native Flow policy suite: **24 passed, 0 failed, 1 skipped**; the one skip is the live private package import test requiring the Baileys peer dependency.
- JavaScript syntax checks: **326 files** across `src`, `scripts`, and `test`.
- Documentation validation: **112 Markdown files**, all local links resolve.
- Publication audit: passed; four immutable private source modules verified byte-identically.
- AC v2.1.2: Python compilation passed, selftest **8/8**, isolation/bridge **5/5**, extended tests **10/10**.
- Actual private-source integrity: four source/original pairs are checked before and after release.
- Documentation links and source paths: run `npm run docs:check`.
- Publication policy: run `npm run security:publication`.
- JavaScript syntax: run `npm run check` after dependencies and environment template are synchronized.
- AC v2.1.2 tests and NADI HTTP API v1 integration are independent checks; no AC code change is part of this release.

The private runtime import and live Native Flow delivery require the Baileys peer dependency and an authenticated WhatsApp session. In this workspace the peer dependency is absent, so the private-runtime loader selected public compatibility mode; mocked ButtonBuilder contract tests are not live-device rendering proof. No VPS deployment, WhatsApp delivery, Git commit or GitHub push is claimed from this source ZIP workspace.

## Release security

The Ocha operator ZIP includes `.private/` source for local operator installation and must not be uploaded to public GitHub. The independent AC ZIP remains separate. Runtime `.env`, WhatsApp sessions, persistent databases, user event data, model weights, binary runtime and `node_modules` must not be distributed.
