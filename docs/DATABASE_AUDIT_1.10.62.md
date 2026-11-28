# Ocha configuration database audit — v1.10.62

## Scope and privacy boundary

This audit examines only the configuration event journal, replica and control checkpoint. Roo conversation vaults, encrypted user profiles, authentication sessions, `.env` values and message contents were not read.

The inspected data is the local database snapshot present in the supplied Ocha workspace. It is not independently verified as the live VPS database. The group metadata cache `data/group-metadata.jsonl` is absent from this snapshot.

## Integrity results

| File                                 |         Size | SHA-256                                                            | Result                                     |
| ------------------------------------ | -----------: | ------------------------------------------------------------------ | ------------------------------------------ |
| `data/journal/active.jsonl`          | 29,149 bytes | `3ba774d016cf698f5e02a0b55f502bd90a884e14436d7569afbfe04c04b66b4b` | Valid 9-event SHA-256 chain                |
| `data/replica/active.jsonl`          | 29,149 bytes | Same as primary                                                    | Byte-identical                             |
| `data/control/config.snapshot.jsonl` |  3,253 bytes | `fa9a9642cfcd9492a8383194574f3f906828dd3bc5931c7d923d3435bda539dd` | Checkpoint hash matches last journal event |

The 9 primary/replica records have consecutive sequence numbers 1–9 and all have type `config.replace`. The first timestamp is `2026-11-26T09:15:38.595Z`; the last is `2026-11-28T13:09:23.254Z`. All record hashes, previous-hash links and sequence numbers validate.

## Persisted state

Every one of the nine configuration snapshots has:

```json
{
  "features": {
    "groupsMuted": true,
    "groupMuteOverrides": {}
  }
}
```

Therefore this database snapshot contains no per-group unmute override (`false`) for any Group JID. No historical `.mute off` event for the reported group can be recovered from this journal.

Across the snapshots, the menu settings remain `template=corporate`, `font=normal`, `order=category`, `showDescriptions=false`, `spacing=0`, `topBorder=true`, and `bottomBorder=true` after the v1.10.58 menu migration. No non-default menu selection appears in the persisted state.

## Interpretation

1. The mute default is global and intentionally remains ON. A group becomes active only when `features.groupMuteOverrides[GroupJid]` is explicitly `false`.
2. `data/group-metadata.jsonl` stores metadata and group inventory, not mute preferences. Its absence here prevents mapping the screenshot's group #4 name to its Group JID.
3. The local journal does not show a recorded group-specific unmute. This proves only the state of the inspected workspace snapshot; it does not prove that the VPS used the same journal or that an in-memory state was never temporarily active.
4. The v1.10.62 config mutation queue prevents a future `.setmenu` update and `.mute off` update from overwriting each other in one Ocha process. Relative data paths now resolve from the project root. Multiple Ocha processes sharing one data root are still unsupported.

## Safe recovery procedure

1. Back up the live VPS `data/` directory before deployment and preserve the current `.env` and WhatsApp session directory.
2. Deploy the v1.10.62 source without replacing the live data directory.
3. Run `.groupinfo` in owner private chat. The new output includes the full Group JID and marks the status source as `OVERRIDE` or `DEFAULT`.
4. Identify the correct group from that list, then send `.mute off` inside that exact group. Do not change `groupsMuted` globally and do not bulk-unmute all groups.
5. Run `.mute status` in the target group, restart Ocha once, then run `.mute status` again. It should remain `AKTIF` and `.groupinfo` should show `AKTIF · OVERRIDE`.

The earlier unmute state cannot be reconstructed from the inspected snapshot because no corresponding override record exists. The recovery procedure records the current desired state safely after deployment.
