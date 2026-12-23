# Command Registry Audit — Ocha v1.10.77

No WhatsApp command descriptor or alias is added in v1.10.77. The following Owner-private Git update command was introduced in v1.10.76 and remains unchanged.

## Retained Owner-private descriptor

| Canonical command | Alias | Source | Owner-only | Private-only | Menu | Status |
|---|---|---|---|---|---|---|
| `gitpull` | `gitupdate` | `src/plugins/owner/gitpull.js` | Yes | Yes | Hidden | Implemented; automated security tests pass |

Usage: `.gitpull`, `.gitpull status`. Alias `.gitupdate` maps to the same descriptor. No generated commands, provider commands, public aliases, or group entry points were added.

## Retained Owner access-mode descriptor

| Canonical command | Alias | Source | Owner-only | Private-only | Menu | Status |
|---|---|---|---|---|---|---|
| `setmode` | `mode` | `src/plugins/owner/setmode.js` | Yes | Yes | Visible | Updated to `[self|public|status]`; backed by persisted `config.replace` events |

The global access policy is enforced before inbound side effects and all dispatcher lanes. `.mode self` allows the configured metadata-verified Owner plus the narrowly validated bot-self principal; `.mode public` admits external users to normal registration/tenant/command policies while rejecting every `fromMe` message. Prefixless `_<m.s>` is an origin-gated control path, not a plugin command or alias. Bot-self does not inherit Owner-only permission. See `BOT_ACCESS_MODE.md`.

## Security and collision checks

- Descriptor metadata: `ownerOnly: true`, `privateOnly: true`, `menu: false`.
- The normal plugin dispatcher continues to apply the project's Owner authorization and private-chat restriction.
- Only fixed `origin`/`main` for the canonical Ocha repository is accepted.
- The command does not accept a repository, URL, branch, arbitrary Git arguments, reset, rebase, or force operation from chat input.
- Static source audit: 54 JavaScript plugin files scanned, 53 plugin descriptors, 95 aliases, 148 normalized identifiers, and 0 collisions. The counts include `.gitpull` / `.gitupdate`.

## Regression coverage

- `test/gitpull-command-security.test.js`: hidden Owner/private descriptor and accepted action allowlist.
- `test/git-pull-update.test.js`: fixed origin/branch, ff-only behavior, lock ordering, dirty-tree abort, error recovery, concurrent request guard, token/runtime absence, process-state uncertainty.
- `test/git-sync-policy.test.js`: scheduled, automatic, manual and forced pushes cannot bypass maintenance lock; normal operation resumes without altering enabled configuration.

## Activation status

`TESTED` in the local source snapshot. Actual process registration and command response on `/root/ocha-lidya-bot` remain `NOT_VERIFIED` until the release is installed and `.gitpull status` is executed from the Owner's private WhatsApp chat.

## v1.10.77 delta

- No new WhatsApp command or alias is registered.
- `.guard` and `.gitpull` metadata remain unchanged.
- New npm scripts: `runtime:status` and `start:supervised`; neither is a chat command.
- Existing normalized command/alias collision audit is retained from v1.10.76; no command registry mutations were made in this release.


## v1.10.81 candidate — existing rental status output extension

The existing Owner-only, private-only `.rentals` descriptor and its aliases remain unchanged. Its existing `status` branch now reports the scheduler's latest verified WhatsApp status, socket/reconnect/intervention projection, cycle timing and membership queue summary. This is an output extension of an existing command, not a new command or alias. No collision scan inputs or plugin descriptors were changed. Candidate details: [`RENTAL_RUNTIME_OBSERVABILITY_1.10.81_CANDIDATE.md`](RENTAL_RUNTIME_OBSERVABILITY_1.10.81_CANDIDATE.md).

## Unreleased candidate — Group Hack simulation

| Canonical command | Alias | Source | Owner-only | Group-only | Menu | Status |
|---|---|---|---|---|---|---|
| `grouphack` | `g.h` | `src/plugins/general/grouphack.js` | Yes | Enforced by handler | Hidden | Candidate; two-stage confirmation; not live-verified |

Collision check against the current public plugin tree: 55 JavaScript plugin files, 54 descriptors, 96 aliases, 150 normalized identifiers, zero collisions (recorded by `test/group-hack-command.test.js`). The alias `.g.h` is the requested entry point. The command is owner-only and group-only; it does not create a public user/admin entry point.


## Unreleased candidate — Owner secret-code guide

| Canonical command | Alias | Source | Owner-only | Private-only | Menu | Status |
|---|---|---|---|---|---|---|
| `secretcodes` | None | `src/plugins/owner/secretcodes.js` | Yes | Yes | Hidden | Candidate; documentation only |

The two message tokens `_<m.s>` and `_<g.h>` are not command names, aliases, or prefix invocations. They are handled by the inbound message adapter under separate origin checks. The guide command `.secretcodes` is the only prefix command added for their documentation.


## Unreleased candidate — group cards and menu banner controls

No new descriptor or alias is added. Existing descriptors are extended:

| Canonical | Aliases | Source | Scope | Added capability |
|---|---|---|---|---|
| `groupadmin` | `gadmin`, `grupadmin` | `src/plugins/general/groupadmin.js` | Existing group admin / Owner / active tenant policy | Welcome card toggle; leave notice and card toggle |
| `setmenu` | `menuset`, `menuconfig` | `src/plugins/owner/setmenu.js` | Owner-only, private-only | Banner enable/disable and fixed/random selection |

No normalized command or alias collision is introduced. Persisted fields are additive: `group.tools.welcome.cardEnabled`, `group.tools.leave`, and `config.menu.banner`.
