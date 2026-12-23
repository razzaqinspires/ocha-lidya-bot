# Owner-only Group Hack simulation

Status: `IMPLEMENTED` in an unreleased feature branch; pure policy and command-contract tests pass. Live WhatsApp behavior is `NOT_VERIFIED` until tested on a controlled group where the bot is an administrator.

## Command contract

| Field | Value |
|---|---|
| Canonical command | `grouphack` |
| User-facing alias | `g.h` |
| Invocation | `.g.h` |
| Permissions | `ownerOnly: true`; handler additionally requires an authenticated group chat |
| Menu visibility | `menu: false` |
| Preview lifetime | 90 seconds |
| Maximum demotions per run | 40 |
| Confirmation | `.g.h confirm <kode>` |
| Cancel | `.g.h cancel` |
| Source | `src/plugins/general/grouphack.js` |
| Pure policy | `src/core/group-hack-policy.js` |
| Tests | `test/group-hack-command.test.js` |

This is a prank/branding action. It does not exploit or bypass WhatsApp authorization. The server remains authoritative for each operation and may reject it.

## Behavior

1. `.g.h` verifies the configured Owner, requires a group chat, fetches fresh group metadata, verifies that the bot is currently an admin, and displays a preview. No group mutation occurs during preview.
2. The Owner must submit the one-time confirmation code within 90 seconds. The code is bound to the group and configured Owner, removed before execution, and cannot be replayed.
3. The configured Owner is promoted if present and not already an admin. If the promotion fails, mass-demotion is skipped so the bot does not proceed while the requested Owner promotion is unresolved.
4. Remaining admin participants are demoted one-by-one, excluding the bot account, configured Owner, and actual WhatsApp group creator. Any `superadmin` participant is preserved even if the metadata response omits the creator JID. At most 40 targets are processed per execution. API failures are recorded per participant; no automatic retries are performed.
5. The old invite code is revoked and the new code is used to compose the group announcement.
6. The group subject becomes `Hacked By <NAMA BOT>`. The description labels the change as a simulation. Group sending is changed to `announcement` (admins only), and group-info editing is changed to `locked` (admins only).
7. The group picture is updated from `assets/group-hacked-rv.jpg`; `assets/group-hacked-rv.svg` is the fallback. Baileys receives image bytes through its `updateProfilePicture` API.
8. The bot sends an explicit simulation notice and the new invite link to the same group, then replies with a per-step success/failure summary.

## Important WhatsApp boundary

Baileys exposes `groupParticipantsUpdate` actions such as `promote` and `demote`; it does not provide a group-creator transfer action through this plugin. The configured Owner can be promoted to admin when present, but the account recorded by WhatsApp as the group creator remains the creator/superadmin. If the creator metadata is incomplete, the policy conservatively preserves every participant marked `superadmin`. A participant that WhatsApp refuses to demote remains unchanged and appears in the per-step error summary.

The command requires the bot itself to be an admin. If the bot is not an admin, it stops before any mutation. It never attempts to elevate itself or bypass WhatsApp server permissions.

## Baileys operations used

| Operation | Baileys method | Requested value |
|---|---|---|
| Read current participant roles | `groupMetadata(jid)` | Fresh group metadata |
| Promote Owner | `groupParticipantsUpdate(jid, [ownerJid], 'promote')` | Admin role |
| Demote other admins | `groupParticipantsUpdate(jid, [participantJid], 'demote')` | Member role |
| Revoke old invite | `groupRevokeInvite(jid)` | New invite code |
| Rename group | `groupUpdateSubject(jid, subject)` | `Hacked By Ocha Lidya` |
| Update description | `groupUpdateDescription(jid, description)` | Clearly marked prank copy |
| Admin-only messages | `groupSettingUpdate(jid, 'announcement')` | Only admins can send messages |
| Admin-only group-info edits | `groupSettingUpdate(jid, 'locked')` | Only admins can edit group info |
| Update group picture | `updateProfilePicture(jid, imageBuffer)` | Local JPEG or SVG buffer |

Baileys documentation reference: https://github.com/WhiskeySockets/Baileys/blob/master/README.md and https://github.com/WhiskeySockets/Baileys/blob/master/src/Socket/chats.ts.

## Failure handling

- A stale/mismatched metadata response or non-admin bot stops the operation.
- An expired/wrong confirmation code does not call any mutation API.
- A failed Owner promotion skips mass-demotion.
- Individual demotion failures do not trigger retries; other planned steps continue and the result is reported.
- Invite, subject, description, group settings, picture and announcement operations are independently attempted and reported.
- A new invite URL is included only when Baileys returns a non-empty new code.
- A final message reports the operations attempted; operators should re-fetch group metadata to verify final state.

## Artwork

`assets/group-hacked-rv.jpg` is the square generated Razzaq Ventures / Ocha Lidya emblem used as the preferred group picture. `assets/group-hacked-rv.svg` is a repository-native fallback. The original higher-resolution generated artwork is kept as a separate delivery asset; the repository JPEG is resized for WhatsApp group-avatar use.

## Operational test

Use a disposable test group. Ensure the configured Owner is a member and the bot is an admin. Run `.g.h`, inspect the preview, then confirm with the displayed code. Verify group metadata, participant roles, invite rotation, announcement/locked flags and profile picture from a second WhatsApp client. Also test `.g.h cancel`, an incorrect code, an expired code and the bot-not-admin case. Do not begin with a production/customer group.

## Related architecture

```mermaid
flowchart TD
  A[WhatsApp message] --> B[Existing dispatcher and Owner permission]
  B --> C[grouphack plugin]
  C --> D[Fresh Baileys group metadata]
  D --> E[Pure group-hack policy plan]
  E --> F[90-second Owner confirmation]
  F --> G[Promote Owner / Demote eligible admins]
  G --> H[Rotate invite]
  H --> I[Subject / Description / Group settings]
  I --> J[Profile picture update]
  J --> K[Notice and per-step result]
```

The plugin is not a second dispatcher, does not modify the serializer, and does not introduce a database schema or provider. The confirmation cache is intentionally process-local and expires after 90 seconds.
