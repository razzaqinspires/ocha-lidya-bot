# Welcome / Leave Cards and Menu Banner Modes

## Runtime assets

Extract the separately delivered visual asset ZIP into the repository root. It creates:
- `assets/group-cards/welcome-blank.jpg`
- `assets/group-cards/leave-blank.jpg`
- `assets/group-cards/previews/welcome-preview.jpg`
- `assets/group-cards/previews/leave-preview.jpg`
- Seven JPEGs under `assets/menu-cards/`
- `assets/group-cards/coordinates.json`

Canvas geometry: 1344×756 (16:9); avatar center (337,376), radius 192, draw box (145,184,384,384); text x=727, max width 540. The original archive and checksums are recorded in `contributions/OCHA_LIDYA_BOT_ASSETS.md`.

## Group welcome / leave

Group state remains in existing `group.tools` JSONL records; no new collection or schema migration is introduced. Existing welcome enabled/text values are preserved. Legacy records with no `cardEnabled` use cards by default when the relevant notification is enabled. Leave notifications are OFF by default.

- `.gadmin welcome on [pesan]` / `.gadmin welcome off`
- `.gadmin welcome card on|off|status`
- `.gadmin leave on [pesan]` / `.gadmin leave off`
- `.gadmin leave card on|off|status`

The existing group-admin/Owner authorization and active-rental event gate remain in place. For each participant (bounded to 25 per event), the adapter attempts a profile-picture lookup and renders one card. A missing/private avatar becomes an initials placeholder. Missing optional `sharp` or local template returns null and falls back to a text message. PN/LID resolution only mentions a verified/cached PN; it does not infer phone numbers from LID digits.

## Menu banner

Owner-private controls extend the existing `.setmenu` command; no command or alias is registered:

- `.setmenu banner status`
- `.setmenu banner on`
- `.setmenu banner off`
- `.setmenu banner random`
- `.setmenu banner default`

Settings are persisted in `config.menu.banner`. Defaults retain the existing fixed `assets/menu-banner.jpg`. Random mode selects one of seven files for each main-menu opening. Disabled mode omits the banner while retaining Native Flow and text fallback.

## Components

- `GROUP-CARD-RENDER-01`: `src/core/group-card-renderer.js`; `renderGroupCard`; optional sharp; test `test/group-card-renderer.test.js`.
- `GROUP-TOOLS-01`: `src/core/group-tools.js`; `getGroupTools`, `updateGroupWelcome`, `updateGroupLeave`, `updateGroupCardSetting`, `handleGroupWelcome`, `handleGroupLeave`; test `test/group-tools.test.js`.
- `GROUP-ADMIN-01`: existing `src/plugins/general/groupadmin.js`; test `test/groupadmin-access.test.js`.
- `MENU-BANNER-01`: `src/core/menu-banner.js`; `resolveMenuBannerSelection`, `getMenuBanner`; test `test/menu-banner.test.js`.
- `MENU-SETTINGS-01`: existing `src/plugins/owner/setmenu.js`; tests `test/menu-design-settings.test.js` and `test/config.test.js`.
- `MENU-RENDER-01`: existing `src/plugins/general/menu.js`; tests `test/menu-renderer.test.js` and `test/menu-real-plugin-inventory.test.js`.
- `GROUP-EVENT-01`: existing Baileys `group-participants.update` handler in `src/index.js`.

## Flow

```mermaid
flowchart TD
 A[Baileys participant update] --> B[Existing group metadata/cache handler]
 B --> C{Action add/remove?}
 C -->|add| D[handleGroupWelcome]
 C -->|remove| E[handleGroupLeave]
 D --> F[Read group.tools]
 E --> F
 F --> G{Notification enabled?}
 G -->|no| H[Stop]
 G -->|yes| I{Card enabled and sharp/template available?}
 I -->|yes| J[Template + avatar/initials + SVG text]
 I -->|no| K[Text fallback]
 J --> L[Send image and caption]
 K --> M[Send text]
```

The existing active-rental gate remains before membership notification delivery. Full focused tests, full suite, and live Termux/WhatsApp delivery must be recorded after asset extraction; no live result is claimed here.
