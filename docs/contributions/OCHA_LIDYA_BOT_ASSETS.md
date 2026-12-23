# Contribution Record — Ocha Lidya Visual Asset Pack

Contribution ID: `OCHA-VISUAL-ASSETS-2026-12-23`

- Source archive: `ocha-lidya-bot-assets.zip`
- Archive SHA-256: `068c5f68a7817c92cbcf1642d2e203e6d8920aac6f2574d7c376cd4e06e62b1f`
- Archive size: 6,408,420 bytes; 24 entries.
- Received: 2026-12-23. Supplied by project owner; original third-party authors are not identified in the archive.
- License: no LICENSE or attribution declaration supplied. Font and artwork licensing remains unverified.
- Preservation: uploaded source ZIP remains unchanged. Bundled JavaScript was inspected as text, not executed.

## Inventory

- Two blank 1344×756 welcome/leave templates and two previews.
- Seven 1344×756 menu-card backgrounds.
- `coordinates.json` with the 1344×756 canvas and avatar/text geometry.
- `welcomeLeaveCanvas.mjs`, `menuBanner.mjs`, and `example-baileys.mjs`.
- Eight TTF fonts.

## Compatibility analysis

- Ocha has optional dependency `sharp`; it does not declare `@napi-rs/canvas`.
- The supplied canvas script is not copied verbatim and no new dependency is added.
- Adapter `src/core/group-card-renderer.js` uses optional `sharp` and an SVG overlay; if sharp or the template is unavailable, it returns null and group-tools falls back to text.
- Supplied fonts are not installed/copied into runtime. The adapter uses system sans-serif SVG text.
- Existing group event and storage paths are extended; the standalone example Baileys handler is not installed.

## File checksums (source archive)

| Source entry | SHA-256 |
|---|---|
| `images/welcome/welcome-blank.jpg` | `5066eedc4e25662ea5ca5dd452731400f92784c9350be564f2989101ad2f6702` |
| `images/leave/leave-blank.jpg` | `7b6e110fba121ff02a938035beb2d17ec9deb500595ac71a4336a48317b31ca2` |
| `images/welcome/welcome-preview.jpg` | `e63b80971f783c2ca10ca57a29c8013c66a97733439c520f8ac0597304a9bfbd` |
| `images/leave/leave-preview.jpg` | `9c9a3679e3a7f2eb1d3e32245af0efebe4a63c09f01c1f2cfeb96e9a1403eb0e` |
| `images/menu/01-emerald-gold-serif.jpg` | `9744b8b51d024866084c19325a12083dc8ea9d3e30b5580d760110bc94df4510` |
| `images/menu/02-amber-obsidian-extended.jpg` | `11f7ecf500521b85c9509ec2250cdbdac8499410bba454dac89ec32c150f4fc8` |
| `images/menu/03-crimson-velvet-condensed.jpg` | `5bc542170f94734cc2be6e3a85e493fd1995496e404dceceacdef66fb1e95cab` |
| `images/menu/04-glacier-silver-light.jpg` | `7e468aa66fb6de93cb058d71bf17a15ad68e94a01f6bb9ce84ab984844a0c689` |
| `images/menu/05-midnight-copper-italic.jpg` | `e31fa6abf324351ee7f50c1f1f8ba22b0c883a2770a014c450091a6bd22bd329` |
| `images/menu/06-violet-iridescent-chrome.jpg` | `64334f2a869ec9ebd30d0e9b61699ec74106ce60af4ac4020b2edb78e6c98e8d` |
| `images/menu/07-brushed-titanium-swiss.jpg` | `954a33a8300f2981e8661395f558c066b2cb438c891c22453ec48ceb2695d112` |
| `coordinates.json` | `fc47f9c8e4a76c64237ba63b1a0ca2d8b12c9ea5ff4e100e80bd8a991ab8e89a` |

## Adapter and capability map

| Capability | Adapter | Status |
|---|---|---|
| Welcome card | `src/core/group-card-renderer.js`, `src/core/group-tools.js` | ADAPTER_READY |
| Leave card | Same renderer and group-tools record | ADAPTER_READY |
| Random menu banner | `src/core/menu-banner.js`, existing menu plugin | ADAPTER_READY |
| Group configuration | Existing `group.tools` JSONL records | Backward-compatible additive fields |
| Menu configuration | Existing config event store at `config.menu.banner` | Backward-compatible additive field |

## Validation still required

The code commit is separate from the visual asset ZIP. After installing the ZIP under the repository root, run the focused tests and a live test group. The source branch is not a claim of live WhatsApp validation. No command names or aliases are added; existing `groupadmin` and `setmenu` descriptors are extended.
