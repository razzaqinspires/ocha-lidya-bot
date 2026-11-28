# Ocha Lidya AI v1.10.62 — Release Report

## Scope

- Serialize all `updateConfig()` and `replaceConfig()` read-modify-append-publish mutations through one in-process queue.
- Anchor application data paths to the project root so an alternate shell current working directory cannot create a second `data/` tree.
- Make `.groupinfo` reveal the full Group JID and whether the mute result comes from a per-group override or the global default.
- Make `.setmenu` require a verified private Native Flow capability instead of silently treating the public text compatibility adapter as a working interactive picker.
- Align the private runtime package/version metadata and manifest to Ocha `1.10.62` without modifying immutable original private source files.
- Keep AC/NADI as an independent v2.1.2 component; its source and HTTP API v1 remain unchanged in this maintenance release.

## Findings and behavior

### Group mute persistence

`data/group-metadata.jsonl` holds the group inventory/metadata. It does not hold mute preferences. The global mute default is `features.groupsMuted`; explicit per-group states are in `features.groupMuteOverrides` within the configuration event store. An explicit `false` override means that one group is active even when the global default is `true`.

Before this change, `updateConfig()` and `replaceConfig()` could each clone the same stale full configuration snapshot. Closely spaced updates—for example `.setmenu` and `.mute off`—could then append whole-snapshot events where the last event unintentionally erased the other update. They now serialize mutation and journal append in one process-wide queue.

The supplied audit workspace includes a local runtime database snapshot but no `data/group-metadata.jsonl` and no proof that this is the live VPS database. The local primary journal has 9 `config.replace` events between 2026-11-26 and 2026-11-28; every hash-chain record validates, primary and replica are byte-identical (SHA-256 `3ba774d016cf698f5e02a0b55f502bd90a884e14436d7569afbfe04c04b66b4b`), and the config checkpoint matches the latest event. All nine snapshots have `groupsMuted: true` and `groupMuteOverrides: {}`. There is no persisted per-group unmute override in this snapshot, so no `.mute off` event for group #4 can be recovered from it. The menu fields in all snapshots remain `corporate / normal / category` with descriptions disabled; no non-default `.setmenu` choice was persisted. This does not identify the production Group JID #4 because the group metadata cache is absent; the JID must not be guessed. The new `.groupinfo` output exposes the complete JID and state source; do not infer a JID from the displayed group name/member count.

### Storage root

`src/core/storage-paths.js` now provides a shared project-root resolver for relative data/configured paths. Journal, group metadata, contacts, provider/model catalogues, NADI data, Roo vault, Llama data, kernel telemetry, website assets and rental evidence use the centralized policy. Explicit absolute paths remain absolute. Ocha is still a single-writer process for one data directory; multi-process coordination is not provided by the in-process queue.

### `.setmenu`

The private runtime descriptor had a version mismatch: package/manifest metadata described `1.10.61` while the private entry point still declared `1.10.60`. That caused integrity verification to reject the private runtime. The package and manifest metadata are now aligned at `1.10.62`; four original private source modules remain byte-identical. The command additionally verifies `native_flow_interactive_messages` capability before sending the picker. When the private runtime is unavailable it returns clear text instructions and logs that the interactive picker is unavailable, rather than claiming a Native Flow menu was sent.

## Verification

- Focused Ocha test group: 24 passed, 0 failed, 1 skipped (Baileys peer dependency unavailable). The group includes durable config/restart tests, CWD-independent paths, group metadata/replay/runtime, owner `.mute off`, master mute, `.setmenu` behavior, private manifest checks, and NADI loopback integration.
- `node --check` on all changed JavaScript sources: PASS.
- Private source manifest: 4/4 original files verified byte-identical.
- Supplied database snapshot: 9/9 config event records passed SHA-256 chain validation; primary and replica byte-identical; latest checkpoint matches. No group mute override is present.
- AC Python compile: PASS.
- AC `selftest.py`: 8/8 PASS; bridge/isolation checks: 5/5 PASS; `test_prime.py`: 10/10 PASS.
- Full Ocha `node --test` run did not finish within the 120-second execution window; no full-suite aggregate is claimed.
- The private runtime integrity manifest passes, but its live import check in this workspace reports `ERR_MODULE_NOT_FOUND` because `@whiskeysockets/baileys` is not installed. The operator host must install dependencies before Native Flow availability can be confirmed. Live WhatsApp/Baileys Native Flow and production VPS journal state are not available in this workspace.

## Release and security limits

- Ocha source workspace: archive-derived local snapshot; no `.git` metadata. No GitHub commit or push is claimed.
- No live database migration is included. Back up the existing `data/` directory before deploying.
- No credential values are included in this report. Do not upload the operator bundle containing `.private/` to a public repository.
- Single-process writer assumption remains: do not run two Ocha instances against the same data root.
