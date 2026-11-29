# User Registration and Premium Architecture

## Data ownership

The encrypted `src/ai/user-profiles.js` profile remains the single user identity/entitlement record. `src/premium/service.js` owns package configuration and invoice lifecycle in the existing append-only repository. The payment registry in `src/rental/payment-methods.js` is reused; no payment provider integration or automatic bank settlement detection is claimed.

```mermaid
flowchart LR
  D[dispatcher.js] --> R{registeredAt?}
  R -- false --> M[menu.js / register.js]
  R -- true --> X[plugin registry]
  M --> U[user-profiles.js]
  X --> P[premium.js]
  P --> S[premium/service.js]
  S --> DB[JSONL repository]
  P --> PM[payment-methods.js]
  S --> U
  X --> W[website-sites.js]
  W --> U
  X --> B[broadcast.js]
  B --> U
```

## Registration gate

The dispatcher checks `isUserRegistered(senderPn || sender)` before command dispatch and AI fallback. Only `.menu`, `.register`, `.reg`, `.daftar`, and `.registrasi` pass for a new profile. The menu renderer independently repeats the registration check so pagination or direct menu invocations cannot reveal the full command directory.

Legacy profile records without the v2 registration marker are migrated to registered status once. New default profiles include `profileSchemaVersion: 2` and explicit `registeredAt: null`, preventing an automatically created interaction record from being mistaken for a legacy account.

## Entitlement operations

`registerUserProfile()` creates a regular account. `grantPremiumEntitlement()` serializes writes with the profile lock, extends active expiry, adds balances/slots, and records a bounded grant history. Approval includes an invoice reference ID for idempotent grant replay. `getPremiumStatus()` lazily expires an account and clears expired feature/broadcast balances. `consumePremiumTokens()` and `consumePremiumWebsiteSlot()` serialize quota changes to prevent concurrent overspending.

## Broadcast

The command is private-chat-only and uses `groupFetchAllParticipating()` plus group metadata to select only groups where the requester is a verified admin participant. It creates a five-minute confirmation bound to the sender. The current implementation limits each execution to 10 groups and charges one broadcast token per successful delivery; failed deliveries are refunded. No arbitrary contact broadcast, media broadcast, or group-admin bypass is implemented for regular Premium users.

## Failure boundaries

- Missing Premium plan price: invoice creation fails closed; owner configuration is required.
- Invalid or expired invoice: payment report/approval is rejected.
- Duplicate approval: invoice state and profile grant reference prevent double grant.
- Insufficient credits/tokens/slots: operation is rejected before its primary mutation.
- Failed primary Website Builder write: consumed credits/slot are refunded.
- Native Flow unavailable: text fallback is returned; no interactive delivery claim is made.
- Missing Baileys dependency: plugin import may fail for unrelated modules; source inventory remains distinct from the loaded runtime registry.

Plugin metadata `premiumOnly: true` requires active Premium; optional `premiumTokenCost` consumes feature credits immediately before execution and refunds them if execution throws. Owner bypass comes from verified Owner identity.
