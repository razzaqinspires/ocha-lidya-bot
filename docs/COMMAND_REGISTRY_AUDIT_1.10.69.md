# Command Registry Audit — Ocha v1.10.69

## Scope

The v1.10.69 maintenance adds subcommands to the existing owner-only `.guard` descriptor but adds no new descriptor, canonical name, alias, ACIE command draft, or virtual plugin. `wa:diagnose` is an npm script for local operator diagnostics; it is not a WhatsApp command and is not registered with the dispatcher/menu.

## Static collision verification

The existing command system remains the single runtime registry: `src/core/plugin-loader.js` loads public plugin descriptors, applies owner/private restrictions, and skips command/alias collisions. `src/core/command-collision-audit.js` remains the owner-side dynamic scanner. `test/menu-real-plugin-inventory.test.js` scans public plugin source descriptors, verifies that private `.test` remains outside the public menu, verifies `.autopush` hidden owner/private policy, and asserts canonical names and aliases have no collisions.

Static inventory from this source archive: 52 public plugin descriptors, 94 aliases, 146 normalized identifiers, and 0 collisions. The scan and focused regression test use the shared private-source policy to exclude `src/plugins/owner/message-lab.js` while preserving its bytes under the private runtime. Two menu descriptors are intentionally hidden. Dynamic ACIE-generated command records and the private runtime's final merged registry are not present as live VPS state in this archive; `npm run ops:audit-runtime` and `.commandaudit scan` on the target host are required for a live registry claim.

## Collision policy

- Do not rename or re-register existing canonical names or aliases as part of this startup patch.
- Preserve private `.test` under the immutable private runtime and preserve the exact private-source exclusion policy.
- Keep `wa:diagnose` outside WhatsApp command registration.
- Treat persisted ACIE drafts as untrusted until provider activation and command approval gates pass.

**Status:** static inventory **TESTED** (52 descriptors / 94 aliases / 146 identifiers / 0 collisions); live VPS registry **NOT_VERIFIED**.


## v1.10.69 delta

- Existing owner-only/private `.guard` descriptor now accepts `.guard traffic status|pause|resume`; no command name or alias was registered. Its traffic controls remain inaccessible to non-owners and group chats.
- Existing `.broadcast`/`.bc` descriptor remains registered under its original permissions, but execution fails closed and sends no messages until recipient opt-in can be verified. See `test/broadcast-command.test.js`.
- Static descriptor/alias inventory is expected to remain the previous baseline; the current inventory test must verify the exact totals. Live merged VPS registry remains NOT_VERIFIED.
