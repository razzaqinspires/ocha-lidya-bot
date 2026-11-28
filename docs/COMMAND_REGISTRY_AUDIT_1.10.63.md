# Command Registry Audit — Ocha v1.10.63

## Static source census

- Plugin source files inspected: **50** (including one non-plugin host bridge helper).
- Plugin descriptors found: **49**.
- Canonical commands: **49**.
- Declared aliases: **89**.
- Normalized unique identifiers: **138**.
- Command/alias collisions: **0**.
- `menu: false` descriptors: **2**.
- Source categories: `general` 14, `developer` 4, `games` 1, `owner` 30. One of the 50 JavaScript files is a host bridge helper and is not a command plugin.

This is a static source scan of `src/plugins/**/*.js`, not proof that every descriptor imported successfully on a live VPS. `.test` is the separately loaded owner/private command in `.private/ocha-private-runtime/src/plugins/owner/message-lab.js`; it is intentionally not part of this public source census. `.setmenu` is `ownerOnly` and `privateOnly` and is dynamically admitted from the verified private runtime. ACIE generated/dynamic commands depend on persisted registry state and are not inferred from this source scan.

## Canonical descriptors and aliases

| Command         | Aliases                                                            | Category    | Access flags           | Hidden | Source                                |
| --------------- | ------------------------------------------------------------------ | ----------- | ---------------------- | ------ | ------------------------------------- |
| `.about`        | `botinfo`                                                          | `general`   | public                 | no     | `src/plugins/general/about.js`        |
| `.groupadmin`   | `gadmin`, `grupadmin`                                              | `general`   | public                 | no     | `src/plugins/general/groupadmin.js`   |
| `.groupinfo`    | `gcinfo`, `grouplist`                                              | `general`   | public                 | no     | `src/plugins/general/groupinfo.js`    |
| `.kernel`       | `kernelstatus`, `nadiweb`                                          | `general`   | public                 | no     | `src/plugins/general/kernel.js`       |
| `.memori`       | `memory`, `ingatan`, `arsipchat`                                   | `general`   | public                 | no     | `src/plugins/general/memori.js`       |
| `.menu`         | `help`, `commands`                                                 | `general`   | public                 | no     | `src/plugins/general/menu.js`         |
| `.order_lumora` | —                                                                  | `general`   | public                 | no     | `src/plugins/general/order-lumora.js` |
| `.owner`        | `creator`                                                          | `general`   | public                 | no     | `src/plugins/general/owner.js`        |
| `.ping`         | `speed`, `latency`                                                 | `general`   | public                 | no     | `src/plugins/general/ping.js`         |
| `.profile`      | `me`, `level`, `xp`                                                | `general`   | public                 | no     | `src/plugins/general/profile.js`      |
| `.project`      | `projects`, `repo`, `repository`                                   | `developer` | public                 | no     | `src/plugins/general/project.js`      |
| `.run`          | `execute`, `previewcode`                                           | `developer` | public                 | no     | `src/plugins/general/run.js`          |
| `.runtime`      | `system`, `sysinfo`                                                | `developer` | public                 | no     | `src/plugins/general/runtime.js`      |
| `.sewa`         | `rent`, `paketsewa`                                                | `general`   | public                 | no     | `src/plugins/general/sewa.js`         |
| `.sewaapi`      | `dashboardkey`, `webkey`                                           | `general`   | public                 | no     | `src/plugins/general/sewaapi.js`      |
| `.website`      | `buatwebsite`, `webprofile`                                        | `general`   | public                 | no     | `src/plugins/general/website.js`      |
| `.yts`          | `ytsearch`, `ytmp3`, `ytmp4`, `ytm`, `ytmusic`, `ytplay`           | `general`   | public                 | no     | `src/plugins/general/youtube.js`      |
| `.acie`         | `contribengine`                                                    | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/acie.js`           |
| `.aimodels`     | `modelcatalog`, `modelcheck`                                       | `owner`     | ownerOnly              | no     | `src/plugins/owner/aimodels.js`       |
| `.aiset`        | `aiconfig`                                                         | `owner`     | ownerOnly              | no     | `src/plugins/owner/aiset.js`          |
| `.aistatus`     | `aihealth`                                                         | `owner`     | ownerOnly              | no     | `src/plugins/owner/aistatus.js`       |
| `.apikey`       | `keys`, `keymanager`                                               | `owner`     | ownerOnly              | no     | `src/plugins/owner/apikey.js`         |
| `.autopush`     | `gitpush`, `autogit`                                               | `owner`     | ownerOnly, privateOnly | yes    | `src/plugins/owner/autopush.js`       |
| `.buttons`      | `buttonmode`, `uibuttons`, `button`, `fullbutton`, `commandbutton` | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/buttons.js`        |
| `.chatnivo`     | —                                                                  | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/chatnivo.js`       |
| `.commandaudit` | `aliasaudit`, `commandconflicts`                                   | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/commandaudit.js`   |
| `.config`       | `configuration`, `settings`                                        | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/config.js`         |
| `.createcmd`    | `makecmd`, `commandcreate`                                         | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/createcmd.js`      |
| `.dbsearch`     | `archivefind`                                                      | `owner`     | ownerOnly              | no     | `src/plugins/owner/dbsearch.js`       |
| `.dbstatus`     | `database`, `dbhealth`                                             | `owner`     | ownerOnly              | no     | `src/plugins/owner/dbstatus.js`       |
| `.features`     | `featurerequests`, `fiturreq`                                      | `owner`     | ownerOnly, privateOnly | yes    | `src/plugins/owner/features.js`       |
| `.guard`        | `commandguard`, `antispam`                                         | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/guard.js`          |
| `.jid`          | `jidinfo`, `liddebug`                                              | `developer` | ownerOnly              | no     | `src/plugins/owner/jid.js`            |
| `.joingc`       | `joingroup`, `join-group`                                          | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/joingc.js`         |
| `.master`       | `masterconfig`                                                     | `owner`     | ownerOnly              | no     | `src/plugins/owner/master.js`         |
| `.mute`         | `groupmute`                                                        | `owner`     | ownerOnly              | no     | `src/plugins/owner/mute.js`           |
| `.nadi`         | `heartbeat`, `selfstate`                                           | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/nadi.js`           |
| `.nexora`       | `capability`, `aitools`                                            | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/nexora.js`         |
| `.plugins`      | `pluginlist`                                                       | `owner`     | ownerOnly              | no     | `src/plugins/owner/plugins.js`        |
| `.setprefix`    | `prefix`                                                           | `owner`     | ownerOnly              | no     | `src/plugins/owner/prefix.js`         |
| `.react`        | `autoreact`, `reactions`                                           | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/reactions.js`      |
| `.reload`       | `reloadplugins`                                                    | `owner`     | ownerOnly              | no     | `src/plugins/owner/reload.js`         |
| `.rentals`      | `rentaladmin`, `sewaadmin`                                         | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/rentals.js`        |
| `.setbotname`   | `botname`                                                          | `owner`     | ownerOnly              | no     | `src/plugins/owner/setbotname.js`     |
| `.setmenu`      | `menuset`, `menuconfig`                                            | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/setmenu.js`        |
| `.setmode`      | `mode`                                                             | `owner`     | ownerOnly              | no     | `src/plugins/owner/setmode.js`        |
| `.webverify`    | `websiteverify`                                                    | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/webverify.js`      |
| `.ytconfig`     | `youtubeconfig`                                                    | `owner`     | ownerOnly, privateOnly | no     | `src/plugins/owner/ytconfig.js`       |
| `.tictactoe`    | `ttt`, `xo`                                                        | `games`     | privateOnly            | no     | `src/plugins/tictactoe.js`            |

## v1.10.63 menu delta

- `.order_lumora` is a newly registered canonical command in `general`; it has no alias.
- `.menu` exposes registry-driven category selection, catalog CTA, official website CTA and dynamically generated recommendations.
- `.website` carries the `EXCLUSIVE` menu tag; the `games` category and its command rows carry `TRENDING`.
- `.menu game` and `.menu games` resolve to `games`.
- `.test` remains owner/private and outside public `src/plugins` inventory. The public host bridge retains 16 numbered tests and adds a second-page select-all action.
- `.setmenu` remains owner/private with aliases `menuset`, `menuconfig`; global recommendation tracking is controlled by `.setmenu analytics on|off|status`.

## Collision audit

All 138 normalized command identifiers were compared case-insensitively across canonical names and aliases. Result: **0 collisions**. The new `.order_lumora` identifier is not already owned by another plugin. No new alias was registered for it.

## Verification boundary

Static collision tests and menu model tests pass locally. The live menu is sourced from `listPlugins()` after loader validation. Private descriptors and ACIE dynamic registry state require the verified private runtime / persisted VPS registry to establish live activation.
