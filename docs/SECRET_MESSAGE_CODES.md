# Owner-only secret message codes

Status: implementation candidate on `feature/group-hack-admin-simulation`. The code-guide command and raw-trigger policy are covered by source-level/unit tests; live WhatsApp message provenance and group operation remain subject to controlled runtime verification.

## Owner guide command

`.secretcodes` displays the private guide. It is a normal prefix command, Owner-only, private-chat-only, and hidden from the public menu. It only displays documentation; it does not execute either secret code.

## Secret message codes

Only two codes are currently registered. They are exact message-body triggers, not prefix commands and not aliases in the plugin command registry.

### `_<m.s>` — restore SELF

- Origin: manually authored message from the bot account's own private self-chat.
- It must be sent by the bot account to its own chat; a regular Owner message from another account does not qualify.
- Group messages, runtime-generated echoes, and ordinary users are rejected.
- Effect: persistently sets `config.mode = 'self'` through the existing config event database.
- It is silent by design. In PUBLIC mode the bot principal is blocked; this token is the recovery path back to SELF.
- After the transition, normal public-user messages are blocked. Owner and verified manual bot-self messages can be processed under the existing SELF policy.

### `_<g.h>` — start Group Hack preview

- Origin: exact standalone message from the configured, WhatsApp-metadata-verified Owner in the target group.
- No prefix is used. `_<g.h>` is not the same as `.g.h`.
- The inbound adapter recognizes the exact token, verifies the global access policy and Owner identity, requires a group chat, and routes internally to the existing hidden `grouphack` plugin as its normal preview invocation.
- The preview has no group mutation side effects. The Owner must then use the one-time confirmation code shown by the plugin: `.g.h confirm <kode>` within 90 seconds. Cancel with `.g.h cancel`.
- The existing Group Hack constraints remain: bot must be admin; maximum 40 demotion targets; bot, Owner and creator/superadmin are protected; WhatsApp server authorization is authoritative.

## Security rules

1. The message body must equal the token after trimming whitespace. Additional text does not match.
2. `_<m.s>` and `_<g.h>` have different origin requirements and cannot substitute for one another.
3. These tokens do not bypass WhatsApp permissions or Owner verification.
4. Do not distribute the private guide or codes to ordinary users.
5. A failed origin check must not fall through and become an ordinary AI prompt or plugin command.

## Current inventory

| Token | Purpose | Required origin | Result |
|---|---|---|---|
| `_<m.s>` | Restore SELF | Bot's manually authored private self-chat | Persist mode SELF; silent |
| `_<g.h>` | Group Hack | Verified Owner in target group | Group Hack preview; confirmation required |

No other secret message codes are approved or documented at this stage.
