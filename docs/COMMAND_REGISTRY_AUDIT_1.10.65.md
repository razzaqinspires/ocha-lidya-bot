# Command Registry Audit — Ocha v1.10.65 / AC v2.1.2

## Static source inventory — unchanged by this maintenance release

- Public plugin JavaScript files: **53**.
- Plugin descriptors: **52**.
- Aliases: **94**.
- Normalized identifiers: **146**.
- Duplicate/colliding identifiers: **0**.
- `menu:false` descriptors: **2**.
- This is a static source inventory; this maintenance adds no command names or aliases and does not claim a live VPS registry. Dynamic ACIE commands and the private runtime are separately gated and require an operator-host scan.
- A local plugin-load probe imported **51/52** descriptors because runtime dependencies were not installed in this source-only workspace (`dotenv` is declared in `package.json` but absent from `node_modules`). All three new registration/Premium/broadcast plugins imported successfully in that probe. Complete dynamic loading is **NOT_VERIFIED** until project dependencies are installed; this does not indicate a missing source module.

## New command entries

| Command      | Aliases                          | Category | Permissions                                 | Source                             |
| ------------ | -------------------------------- | -------- | ------------------------------------------- | ---------------------------------- |
| `.broadcast` | `.bc`                            | general  | privateOnly, premiumOnly                    | `src/plugins/general/broadcast.js` |
| `.premium`   | `.upgrade`                       | general  | public; handler performs entitlement checks | `src/plugins/general/premium.js`   |
| `.register`  | `.reg`, `.daftar`, `.registrasi` | general  | public; handler performs entitlement checks | `src/plugins/general/register.js`  |

## Complete public plugin inventory

| Command         | Aliases                                                                 | Category  | Access metadata          | Menu    | Source                                |
| --------------- | ----------------------------------------------------------------------- | --------- | ------------------------ | ------- | ------------------------------------- |
| `.about`        | `.botinfo`                                                              | general   | handler/policy checked   | visible | `src/plugins/general/about.js`        |
| `.broadcast`    | `.bc`                                                                   | general   | privateOnly, premiumOnly | visible | `src/plugins/general/broadcast.js`    |
| `.groupadmin`   | `.gadmin`, `.grupadmin`                                                 | general   | handler/policy checked   | visible | `src/plugins/general/groupadmin.js`   |
| `.groupinfo`    | `.gcinfo`, `.grouplist`                                                 | general   | handler/policy checked   | visible | `src/plugins/general/groupinfo.js`    |
| `.kernel`       | `.kernelstatus`, `.nadiweb`                                             | general   | handler/policy checked   | visible | `src/plugins/general/kernel.js`       |
| `.memori`       | `.memory`, `.ingatan`, `.arsipchat`                                     | general   | handler/policy checked   | visible | `src/plugins/general/memori.js`       |
| `.menu`         | `.help`, `.commands`                                                    | general   | handler/policy checked   | visible | `src/plugins/general/menu.js`         |
| `.order_lumora` | —                                                                       | general   | handler/policy checked   | visible | `src/plugins/general/order-lumora.js` |
| `.owner`        | `.creator`                                                              | general   | handler/policy checked   | visible | `src/plugins/general/owner.js`        |
| `.ping`         | `.speed`, `.latency`                                                    | general   | handler/policy checked   | visible | `src/plugins/general/ping.js`         |
| `.premium`      | `.upgrade`                                                              | general   | handler/policy checked   | visible | `src/plugins/general/premium.js`      |
| `.profile`      | `.me`, `.level`, `.xp`                                                  | general   | handler/policy checked   | visible | `src/plugins/general/profile.js`      |
| `.project`      | `.projects`, `.repo`, `.repository`                                     | developer | handler/policy checked   | visible | `src/plugins/general/project.js`      |
| `.register`     | `.reg`, `.daftar`, `.registrasi`                                        | general   | handler/policy checked   | visible | `src/plugins/general/register.js`     |
| `.run`          | `.execute`, `.previewcode`                                              | developer | handler/policy checked   | visible | `src/plugins/general/run.js`          |
| `.runtime`      | `.system`, `.sysinfo`                                                   | developer | handler/policy checked   | visible | `src/plugins/general/runtime.js`      |
| `.sewa`         | `.rent`, `.paketsewa`                                                   | general   | handler/policy checked   | visible | `src/plugins/general/sewa.js`         |
| `.sewaapi`      | `.dashboardkey`, `.webkey`                                              | general   | handler/policy checked   | visible | `src/plugins/general/sewaapi.js`      |
| `.website`      | `.buatwebsite`, `.webprofile`                                           | general   | handler/policy checked   | visible | `src/plugins/general/website.js`      |
| `.yts`          | `.ytsearch`, `.ytmp3`, `.ytmp4`, `.ytm`, `.ytmusic`, `.ytplay`          | general   | handler/policy checked   | visible | `src/plugins/general/youtube.js`      |
| `.acie`         | `.contribengine`                                                        | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/acie.js`           |
| `.aimodels`     | `.modelcatalog`, `.modelcheck`                                          | owner     | ownerOnly                | visible | `src/plugins/owner/aimodels.js`       |
| `.aiset`        | `.aiconfig`                                                             | owner     | ownerOnly                | visible | `src/plugins/owner/aiset.js`          |
| `.aistatus`     | `.aihealth`                                                             | owner     | ownerOnly                | visible | `src/plugins/owner/aistatus.js`       |
| `.apikey`       | `.keys`, `.keymanager`                                                  | owner     | ownerOnly                | visible | `src/plugins/owner/apikey.js`         |
| `.autopush`     | `.gitpush`, `.autogit`                                                  | owner     | ownerOnly, privateOnly   | hidden  | `src/plugins/owner/autopush.js`       |
| `.buttons`      | `.buttonmode`, `.uibuttons`, `.button`, `.fullbutton`, `.commandbutton` | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/buttons.js`        |
| `.chatnivo`     | —                                                                       | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/chatnivo.js`       |
| `.commandaudit` | `.aliasaudit`, `.commandconflicts`                                      | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/commandaudit.js`   |
| `.config`       | `.configuration`, `.settings`                                           | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/config.js`         |
| `.createcmd`    | `.makecmd`, `.commandcreate`                                            | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/createcmd.js`      |
| `.dbsearch`     | `.archivefind`                                                          | owner     | ownerOnly                | visible | `src/plugins/owner/dbsearch.js`       |
| `.dbstatus`     | `.database`, `.dbhealth`                                                | owner     | ownerOnly                | visible | `src/plugins/owner/dbstatus.js`       |
| `.features`     | `.featurerequests`, `.fiturreq`                                         | owner     | ownerOnly, privateOnly   | hidden  | `src/plugins/owner/features.js`       |
| `.guard`        | `.commandguard`, `.antispam`                                            | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/guard.js`          |
| `.jid`          | `.jidinfo`, `.liddebug`                                                 | developer | ownerOnly                | visible | `src/plugins/owner/jid.js`            |
| `.joingc`       | `.joingroup`, `.join-group`                                             | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/joingc.js`         |
| `.master`       | `.masterconfig`                                                         | owner     | ownerOnly                | visible | `src/plugins/owner/master.js`         |
| `.mute`         | `.groupmute`                                                            | owner     | ownerOnly                | visible | `src/plugins/owner/mute.js`           |
| `.nadi`         | `.heartbeat`, `.selfstate`                                              | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/nadi.js`           |
| `.nexora`       | `.capability`, `.aitools`                                               | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/nexora.js`         |
| `.plugins`      | `.pluginlist`                                                           | owner     | ownerOnly                | visible | `src/plugins/owner/plugins.js`        |
| `.setprefix`    | `.prefix`                                                               | owner     | ownerOnly                | visible | `src/plugins/owner/prefix.js`         |
| `.react`        | `.autoreact`, `.reactions`                                              | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/reactions.js`      |
| `.reload`       | `.reloadplugins`                                                        | owner     | ownerOnly                | visible | `src/plugins/owner/reload.js`         |
| `.rentals`      | `.rentaladmin`, `.sewaadmin`                                            | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/rentals.js`        |
| `.setbotname`   | `.botname`                                                              | owner     | ownerOnly                | visible | `src/plugins/owner/setbotname.js`     |
| `.setmenu`      | `.menuset`, `.menuconfig`                                               | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/setmenu.js`        |
| `.setmode`      | `.mode`                                                                 | owner     | ownerOnly                | visible | `src/plugins/owner/setmode.js`        |
| `.webverify`    | `.websiteverify`                                                        | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/webverify.js`      |
| `.ytconfig`     | `.youtubeconfig`                                                        | owner     | ownerOnly, privateOnly   | visible | `src/plugins/owner/ytconfig.js`       |
| `.tictactoe`    | `.ttt`, `.xo`                                                           | games     | privateOnly              | visible | `src/plugins/tictactoe.js`            |

## Collision audit

All canonical names and aliases were normalized using lowercase ASCII command identifiers. No duplicate identifier was found.

## New command behavior

- `.register` / `.reg` / `.daftar` / `.registrasi`: self-service registration, private chat only.
- `.premium` / `.upgrade`: user catalog/status/order/payment; Owner subcommands are guarded by verified Owner identity inside the handler.
- `.broadcast` / `.bc`: private chat only; Premium broadcast-token gate, requester-admin group selection, preview and confirmation.

## Validation boundary

Static source collision audit: **PASS**. Dynamic ACIE/private runtime registry: **NOT_VERIFIED** on a live VPS. Native Flow carousel/button delivery, payment settlement and group message delivery: **NOT_VERIFIED**.

## v1.10.65 collision recheck

The startup/Git/WhatsApp maintenance adds no plugins or commands. The source list and 52-descriptor / 94-alias / 146-normalized-identifier inventory are unchanged from v1.10.64. The auto-push command remains hidden, verified-Owner-only, and private-chat-only. Static collision state remains zero; no live VPS plugin reload is claimed.
