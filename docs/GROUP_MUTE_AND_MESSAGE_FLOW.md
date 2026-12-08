# Group mute and message flow (v1.10.62)

All WhatsApp groups default to MUTE (`features.groupsMuted: true`). The bot continues receiving messages and maintaining group metadata/contact indexes, but does not run normal commands or AI responses in muted groups.

The only exception is the owner control channel: a message authenticated as the configured owner may issue `.mute on`, `.mute off`, or `.mute status` inside that same muted group. No other command is allowed through. A non-owner who sends `.mute` is silently ignored, even when the group is active.

`.mute off` in a group activates only that group. `.mute on` in the same group mutes it again. Group-context commands cannot target another Group JID or change global state. The emergency global mute `.mute on all` remains available in private owner chat. Bulk activation with `.mute off all` is intentionally disabled; each group must be activated individually in its own context. A bare `.mute off` in private chat does not guess a target.

The group inventory is stored in `data/group-metadata.jsonl`. Per-group mute overrides and the global default are stored in the configuration journal. On every WhatsApp connection open, the bot reconciles the cached inventory with `groupFetchAllParticipating()`; subsequent refreshes are throttled to five minutes. `groups.upsert`, `groups.update`, and `group-participants.update` keep the inventory current between snapshots. Groups absent from a successful participating-groups snapshot are removed from the inventory and their mute overrides are cleared.

The response gate is applied only to conversational dispatch. It does not disable message ingestion, group metadata events, or verified contact indexing.


## v1.10.62 persistence hardening

Per-group mute state remains part of the `features.groupMuteOverrides` map in the configuration event store; it is not stored in `group-metadata.jsonl`. The global default remains `features.groupsMuted`. An explicit `false` override means the selected group is active even when the global default is MUTE.

`updateConfig()` and `replaceConfig()` now share a single in-process mutation queue. Each mutator clones the most recently committed configuration only after the previous mutation has completed its journal append. This prevents concurrent full-snapshot writes (for example `.setmenu template sakura` and `.mute off` sent close together) from overwriting each other's fields. The JSONL database retains its own append queue and hash-chain integrity checks. This is still a single-process design; multiple Ocha processes must not write the same data directory concurrently.

Persistent data paths are resolved from the application root through `src/core/storage-paths.js`, not from the shell's current working directory. The journal, group metadata, contacts, provider-key vault, model catalogue, NADI data, Roo vault, Llama model data, dashboard telemetry, website assets and rental evidence use the same project-root path policy or an explicitly configured absolute path. This prevents a restart from a different terminal directory from silently creating a second `data/` tree.

`groupinfo` now prints each group's full JID and whether its state comes from a per-group `OVERRIDE` or the global `DEFAULT`. It also reports the global default and the count of explicit per-group overrides. This makes the actual key needed for a targeted `.mute off` visible without guessing based on a group's display name.

### State relationship

```mermaid
flowchart TD
  IN[Owner sends .mute off in target group] --> GC[src/core/group-control.js]
  MENU[Owner changes .setmenu] --> CFG[src/plugins/owner/setmenu.js]
  GC --> MUT[src/config.js updateConfig]
  MENU --> MUT
  MUT --> Q[Serialized config mutation queue]
  Q --> DB[JSONL config.replace event]
  DB --> J[data/journal/active.jsonl]
  DB --> R[data/replica/active.jsonl]
  DB --> CP[data/control/config.snapshot.jsonl]
  J --> BOOT[Next process: loadConfig replay]
  R --> BOOT
  CP --> BOOT
  BOOT --> STATE[features.groupsMuted + groupMuteOverrides]
  META[WhatsApp group events] --> CACHE[data/group-metadata.jsonl]
  CACHE --> INFO[.groupinfo listing]
  STATE --> INFO
```

### Recovery note

The supplied audit workspace contains a local database snapshot but not `data/group-metadata.jsonl` or a confirmed live VPS cache. The local journal contains 9 `config.replace` events (26–28 November 2026); its SHA-256 chain validates, the primary and replica are byte-identical, and the checkpoint matches the last event. All 9 snapshots show `groupsMuted: true` and `groupMuteOverrides: {}`. No per-group unmute override exists in this database snapshot. The menu settings also remain `corporate / normal / category`; no distinct `.setmenu` choice is present in the recorded snapshots. This evidence explains the state of this workspace but does not identify the production group #4 without its corresponding metadata/JID. Do not infer a Group JID from the title/member count. After deploying the fix, run `.groupinfo` again. If the target group still shows `MUTE · DEFAULT` or `MUTE · OVERRIDE`, send `.mute off` inside that specific group; the new serialized update path will preserve it across restarts. Back up the live `data/` directory before replacing the running source.
