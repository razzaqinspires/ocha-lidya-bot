# Command Registry Audit — Ocha v1.10.76

## New descriptor

| Canonical command | Alias       | Source                         | Owner-only | Private-only | Menu   | Status                                     |
| ----------------- | ----------- | ------------------------------ | ---------- | ------------ | ------ | ------------------------------------------ |
| `gitpull`         | `gitupdate` | `src/plugins/owner/gitpull.js` | Yes        | Yes          | Hidden | Implemented; automated security tests pass |

Usage: `.gitpull`, `.gitpull status`. Alias `.gitupdate` maps to the same descriptor. No generated commands, provider commands, public aliases, or group entry points were added.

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
