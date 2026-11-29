# User Registration and Premium Membership — Ocha v1.10.64

## Scope and current implementation

Ocha uses the existing per-user profile record in the encrypted User Vault. No second user database or Whiskay entitlement store is introduced. A new profile starts with `registeredAt: null`, `premium: false`, zero feature credits, zero broadcast tokens, and zero website slots.

Existing profiles written before the registration schema are migrated as registered (`registrationSource: legacy-migration`) so the new gate does not unexpectedly lock out current users. New profiles must register themselves.

## Registration gate

Before registration, only `.menu` and the registration entry points `.register`, `.reg`, `.daftar`, and `.registrasi` are allowed. All other commands and ordinary AI chat text receive a registration prompt. `.menu` displays a minimal registration card with a `quick_reply` button. Registration is private-chat-only and requires a verified personal WhatsApp number.

After registration, the profile is regular by default. Premium is optional. Registered users keep access to regular commands; Premium adds the specific quotas and entitlements below. Plugin authors can mark a command with `premiumOnly: true` and optionally set `premiumTokenCost: <integer>`; the shared plugin-execution gate validates active Premium and consumes/refunds feature credits around command execution. Owner bypass is derived from verified Owner identity, not message-supplied flags.

## Package defaults

All packages default to 30 days. Longer order durations can be selected in the payment picker. Package values are stored as configurable Premium plan settings in the Ocha JSONL repository.

| Package     | Feature credits | Website slots | Broadcast tokens | Default duration |
| ----------- | --------------: | ------------: | ---------------: | ---------------: |
| Pratama     |             100 |             1 |                5 |          30 days |
| Profesional |             300 |             2 |               15 |          30 days |
| Ultimate    |             600 |             3 |               30 |          30 days |

**Price is intentionally unconfigured in the source defaults.** The owner must set a 30-day price for each package before users can create an invoice. No payment amount has been invented. Owner command:

```text
.premium set pratama <harga30hari> [kredit] [broadcast] [website-slot]
.premium set profesional <harga30hari> [kredit] [broadcast] [website-slot]
.premium set ultimate <harga30hari> [kredit] [broadcast] [website-slot]
```

Longer durations are priced linearly: `price30Days × selectedDays / 30`, rounded to the nearest rupiah. The default quick reply is 30 days. The duration selector currently offers 30, 60, 90, 180, and 360 days.

## Feature-credit costs

For Premium-sourced Website Builder projects:

| Operation                                 |                        Cost |
| ----------------------------------------- | --------------------------: |
| Create a website draft                    | 10 credits + 1 website slot |
| Edit website content / create editor link |                    1 credit |
| Create a website post / share card        |                   2 credits |
| Publish a website                         |                   5 credits |

Failed primary writes refund the corresponding credits. Audit-event persistence is best-effort after a successful primary write and does not refund a completed operation. Existing rental and verified-website entitlements retain their previous access paths and are not charged Premium credits.

## Broadcast quota

`.broadcast <message>` is private-chat-only. Ocha finds up to 10 groups where the requester is a current admin, shows a preview, and requires `.broadcast confirm <id>`. Each successfully delivered group message consumes one broadcast token. Failed deliveries are refunded. The confirmation is bound to the requester and expires after five minutes. The command is limited to text and does not send to groups where the requester is not an admin.

Owner use bypasses Premium token consumption but keeps the same confirmation, group membership, and maximum-target controls.

## Payment and approval

`.premium` displays three designed carousel cards. Each card has a quick-reply Order action for the default 30 days and a `single_select` duration list. Ordering creates a 24-hour invoice and opens a payment-method selector. Payment methods reuse the existing Ocha payment registry: QRIS, OVO, GoPay, DANA, and SeaBank. E-wallet/bank instructions include `cta_copy` for the configured account number; QRIS uses the existing static QR image.

The user reports payment with `.premium paid <invoice>` or attaches a JPG/PNG/WEBP image with caption `.premium bukti <invoice>`. Evidence is stored under a private 0700 directory and forwarded to the configured owner. A screenshot is not treated as settlement proof. Premium is activated only after the owner checks the actual incoming funds and runs `.premium approve <invoice>`.

Owner controls:

```text
.premium orders [status]
.premium approve <invoice>
.premium reject <invoice> [reason]
.premium grant <number> <package> [days]
.premium revoke <number>
.premium evidence <invoice> [evidence-id]
```

Manual grant and payment approval require the target user to have registered. The owner can upgrade another registered user; users can also purchase their own Premium.

## Expiry and persistence

Premium state, expiry, balances, package and grant history are stored in the user's encrypted profile snapshot. Invoice/order state and plan settings are stored in the append-only Ocha JSONL repository. A Premium check lazily expires an overdue account, changes `premium` to `false`, and clears expired feature/broadcast token balances. Renewal while still active extends from the current expiry and adds package entitlements. A new purchase after expiry starts a fresh entitlement and resets old balances/slot counters.

A published website remains publicly readable after Premium expiry, but Premium-sourced edit, editor, post, and publish operations are suspended until Premium is active again. Unpublished drafts remain stored.

## Command index

| Command                                                                            | Access                                | Purpose                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------ |
| `.register` / `.reg` / `.daftar` / `.registrasi`                                   | Unregistered users, private chat      | Create the user's regular Ocha account     |
| `.premium` / `.upgrade`                                                            | Registered users                      | Browse package carousel and account status |
| `.premium order` / `pay` / `paid` / `bukti`                                        | Registered users, private chat        | Checkout and payment evidence              |
| `.premium orders` / `approve` / `reject` / `grant` / `revoke` / `set` / `evidence` | Verified owner                        | Membership and billing administration      |
| `.broadcast` / `.bc`                                                               | Premium active or owner, private chat | Confirmed admin-group broadcast            |

There is no generic top-level `.bukti` plugin. Premium proof is `.premium bukti`; the existing group rental and Website Builder proof flows remain `.sewa bukti` and `.website bukti`.

## Architecture

```mermaid
flowchart TD
  WA[WhatsApp message] --> D[Core dispatcher]
  D --> G{Registered?}
  G -- No --> M[.menu / .register only]
  M --> V[Encrypted user profile]
  G -- Yes --> C[Regular commands]
  C --> P[.premium catalog / order]
  P --> O[Premium order repository]
  O --> PAY[Existing payment-method registry]
  PAY --> E[Payment report / private evidence]
  E --> OWNER[Verified owner review]
  OWNER --> A[Approve / reject / grant / revoke]
  A --> V
  V --> W[Website Builder slot + credit gate]
  V --> B[Broadcast token gate]
  B --> CONF[Bound confirmation + admin-group check]
```

## Implementation status

- Registration profile fields and legacy migration: TESTED.
- Dispatcher registration gate: IMPLEMENTED; focused integration coverage should be extended on the live WhatsApp session.
- Premium plans, invoice, payment report, proof storage, owner approval and manual grant: TESTED at service level.
- Website Premium slot and credit enforcement: TESTED at service level.
- Broadcast token accounting and admin-group policy helper: TESTED; live WhatsApp group delivery is NOT_VERIFIED.
- Native Flow carousel, CTA-copy and payment picker: source contract integrated; live client rendering is NOT_VERIFIED until Baileys/private runtime dependencies and an authenticated session are present.
- Package prices: NOT_CONFIGURED until the owner sets the three 30-day prices.
