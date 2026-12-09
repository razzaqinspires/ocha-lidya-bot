# Menu Personalization Engine — candidate v1.10.78

## Scope

The existing registry-driven `.menu` command now has a personal display editor. It does not register a second plugin or duplicate command IDs. The editor is exposed through existing `.menu` subcommands: `.menu settings`, `.menu profile`, `.menu set <field> <value>`, and `.menu reset`.

Each user profile is stored in its own append-only JSONL file at `data/menu-profiles/<HMAC-SHA256>.jsonl`. The raw WhatsApp JID is never used as a filename or written into the profile journal. A local 32-byte key is stored at `data/private/menu-profile.key` (directory mode 0700, key mode 0600); user profile files and directories are also restricted to 0600/0700. Each journal uses a sequential SHA-256 hash chain, writes append one JSON record and fsync before returning. A profile file is initialized on the user's first menu view, then receives snapshot/reset events when changed.

The profile stores only presentation preferences. It does not store message text, command arguments, contact names, analytics events, credentials, or conversation history. Menu analytics remains a separate opt-in feature with its existing consent and retention policy.

## Personal visual controls

| Field | Supported values | Effect |
|---|---|---|
| `template` | Existing `MENU_TEMPLATES` keys | Border and frame motif |
| `font` | Existing `MENU_FONTS` keys | Decorative heading typography; command IDs remain ASCII |
| `element` | none, spark, leaf, fire, water, moon, crown, circuit, star, flower, bolt, diamond, wave, sun | Elemental icon used in menu heading |
| `separator` | solid, double, dotted, minimal, none | Section/footer divider |
| `layout` | standard, compact, expanded | Vertical density |
| `order` | category, az, za | Command order |
| `spacing` | 0–3 | Text fallback row spacing |
| `showDescriptions`, `showBanner`, `showStats`, `showRecommendations`, `showQuickLinks`, `topBorder`, `bottomBorder` | true / false | Visibility controls |
| `pagination.enabled`, `pagination.pageSize` | boolean; 10–200 | Text fallback pagination |
| `customTitle` | Sanitized text, max 48 characters | Menu title |
| `customSubtitle`, `customFooter` | Sanitized text, max 64 characters | Native Flow subtitle/footer |

The settings picker is grouped into sections of no more than eight rows; each section remains under the WhatsApp Native Flow ten-row ceiling. The menu command IDs are not decorated or transformed.

Personal editing is available in private chat only. Group menus always use the owner default so one member cannot change the shared presentation seen by other group participants.

## Owner master policy

The existing owner-private `.setmenu` command gains these subcommands:

- `.setmenu default publish` — captures the owner's current effective menu profile and publishes it as the new global default.
- `.setmenu policy status` — displays the current policy revision and lock state.
- `.setmenu policy lock` — disables personal overrides for non-owners.
- `.setmenu policy unlock` — allows personal overrides again.

The master policy is an append-only JSONL journal at `data/private/menu-master-policy.jsonl`. Publishing increments a monotonically increasing policy revision. Each personal profile snapshot is tagged with the revision at which it was created. A publish therefore invalidates all older personal overrides in one operation: every user immediately receives the new owner default unless they save a new profile under the new revision.

Old per-user JSONL records are deliberately retained. They are not deleted or rewritten; they become inactive because their policy revision is stale. This gives the requested global reset semantics without destructive filesystem traversal or erasing audit history. Unlocking personalization does not reactivate stale profiles.

The owner can continue editing their own profile even while the policy is locked. The published profile is a snapshot, so later owner edits do not silently alter the already-published default; another explicit `.setmenu default publish` is required.

## Effective-profile resolution

1. Group chat: owner-published default, or legacy global config if no owner profile has been published.
2. Private chat with an unlocked policy: the user's profile if its policy revision matches; otherwise the owner default.
3. Private chat with a locked policy: owner default for ordinary users; verified owner retains access to their own editing controls.
4. `.menu reset`: appends a reset event for that user and restores the currently effective owner default.
5. `.setmenu default publish`: increments policy revision and invalidates all earlier personal snapshots logically.

No user-supplied path, file name, command identifier, or arbitrary style value is accepted by the profile store. Values are allowlisted and normalized before persistence.

## Command and collision audit

No new plugin command name or alias is registered. Existing `menu` and owner-private `setmenu` descriptors are extended with subcommands. The canonical command inventory and alias registry remain unchanged. This avoids command collisions and preserves existing permissions: `.setmenu` remains owner-only and private-only; `.menu` remains subject to the existing registration gate.

## Candidate verification status

- DISCOVERED: existing registry-driven menu, renderer, Native Flow adapter, owner setmenu and analytics components.
- IMPLEMENTED IN FEATURE BRANCH: per-user profile journal, master policy journal, personal menu picker, owner publish/lock commands.
- TESTS ADDED: profile allowlist normalization and picker row-bound tests.
- NOT YET TESTED: full Node test suite, actual WhatsApp Native Flow delivery, multi-user VPS persistence, backup/restore, owner publish/reset behavior under production traffic.
- NOT ACTIVE: feature branch only; not merged into `main` and not deployed to VPS.
