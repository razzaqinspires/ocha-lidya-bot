# Rental Runtime Observability — candidate v1.10.81

Date: 2026-12-08  
Baseline package: Ocha `1.10.77` / AC `2.1.2`  
Status: source candidate only; not released or deployed

## Incident evidence

The supplied operator log showed the rental lifecycle task completing on a roughly 60-second interval while every membership-action pass returned `skipped: socket_unavailable`. The task log exposed tenant/order scan counts and the scheduler completion time, but it did not distinguish the Node process from the WhatsApp transport. It also returned before reading the membership-action queue, so queued work was not visible when the socket was absent.

This evidence proves that the task callback was executing at those timestamps. By itself, it does not prove that WhatsApp was connected, that the runtime process manager would restart the process after a host exit, or that messages could be delivered.

## Implementation

### Runtime status projection

`src/rental/runtime.js::summarizeWhatsAppRuntime(snapshot, now)` projects the existing `currentWhatsAppRuntimeSnapshot()` in `src/index.js`. It does not create another socket, read auth files, or infer availability from inbound-message activity.

| Status       | Evidence                                                                                                   | Meaning                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `ACTIVE`     | Application connection is `open`, active socket exists, and native WebSocket is open                       | WhatsApp transport is currently reported open  |
| `CONNECTING` | Connecting state, native transport connecting, reconnect scheduled, start in flight, or recovery in flight | Connection attempt/recovery is underway        |
| `INACTIVE`   | Closed/disconnected state or no socket without a pending transition                                        | No active WhatsApp socket is reported          |
| `DEGRADED`   | Application says open but transport is not verifiably open, or Owner intervention is required              | Do not perform WhatsApp-dependent side effects |
| `UNKNOWN`    | Runtime snapshot is absent or cannot be read                                                               | No positive liveness claim is made             |

`ACTIVE` is deliberately stricter than the application state alone. In the Owner output, bot status is labelled as the last scheduler-cycle observation rather than a live push query. Empty inbound-message activity is not used as an offline signal. `lastInboundAt` is reported only as telemetry and can naturally remain old in a quiet chat.

### Rental scheduler log shape

The existing `Autonomous rental lifecycle maintenance completed` event retains its top-level `tenants`, `orders`, and `checkedAt` fields for compatibility, and adds:

- `process`: Node PID, process status and process uptime.
- `whatsapp`: bot status, connection state, socket presence/transport state, socket generation, reconnect state/attempt, recovery/intervention flags, connection-state age, last inbound timestamp, event-loop delay and allow-listed disconnect metadata.
- `scheduler`: active/running state, cycle interval and measured cycle duration.
- `membershipActions`: processed attempt count, `queuedAtStart`, `pending` remaining after the cycle, explicit skip reason, and connection-state context when skipped. When execution is skipped, `pending` stays equal to `queuedAtStart` because the queue is not mutated.

The logger continues to apply its existing secret-field sanitizer. No WhatsApp phone number, JID, message body, auth material, credential, API key or NADI stimulus text is added to this log projection.

### Side-effect gating and queue visibility

The rental scheduler receives the existing WhatsApp runtime snapshot through an injected `getRuntimeStatus` callback from `src/index.js`.

- Rental expiry, invoice expiry and quota reconciliation continue to run while WhatsApp is offline because these are local persistence operations.
- Reminder delivery and dashboard membership actions receive a socket only when the application state and native WebSocket are both verified open.
- Membership actions now read their actionable queue before returning a skip result. Pending work remains queued while WhatsApp is connecting, inactive, degraded or unknown; it is not marked completed or failed merely because the socket is unavailable.
- The skip reason now distinguishes `whatsapp_connecting`, `whatsapp_inactive`, `whatsapp_degraded`, `whatsapp_state_unknown`, `socket_unavailable`, and `membership_api_unavailable`.
- No retry is added around `groupParticipantsUpdate`; a membership operation is not blindly replayed.

### Owner status surface

The existing Owner-private `.rentals status` command now includes scheduler active/running state, interval, last cycle duration, consecutive top-level failures, WhatsApp bot status, connection/socket state, reconnect information, intervention marker, last inbound time, and membership queue summary, distinguishing queued-at-start from items still waiting after processing. No command name or alias is added.

## Architecture flow

```mermaid
flowchart TD
  A[WhatsApp connection lifecycle in src/index.js] --> B[currentWhatsAppRuntimeSnapshot]
  B --> C[Rental scheduler status projection]
  C --> D{Application open and native WebSocket open?}
  D -->|Yes| E[Pass active socket]
  D -->|No| F[Pass null socket]
  E --> G[Rental expiry, invoice and quota reconciliation]
  F --> G
  E --> H[Reminder and membership side effects]
  F --> I[Keep membership actions queued; report skip reason]
  G --> J[Structured scheduler log]
  H --> J
  I --> J
  J --> K[Owner .rentals status projection]
```

## Source index

| Component                   | Source                            | Functions                                                                      | Tests                                           |
| --------------------------- | --------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------- |
| WhatsApp snapshot source    | `src/index.js`                    | `currentWhatsAppRuntimeSnapshot`, scheduler registration                       | Existing WhatsApp runtime status/policy tests   |
| Rental runtime projection   | `src/rental/runtime.js`           | `summarizeWhatsAppRuntime`, `startRentalScheduler`, `getRentalSchedulerStatus` | `test/rental-runtime-observability.test.js`     |
| Membership side-effect gate | `src/rental/dashboard-actions.js` | `getRentalMembershipSkipReason`, `processRentalMembershipActions`              | `test/rental-runtime-observability.test.js`     |
| Owner view                  | `src/plugins/owner/rentals.js`    | existing `execute` / `status` branch                                           | Existing command registry; no descriptor change |

## Compatibility, registry and security

- No WhatsApp command descriptor, alias, prefix, permission, group/private restriction or command owner is added or renamed.
- `.rentals` remains Owner-only and private-only; the new status data is an extension of its existing `status` subcommand.
- No provider registry, fallback order, ACIE capability, serializer, WhatsApp transport wrapper, persistence namespace or database schema changes.
- No Baileys API call is retried automatically. A missing/unknown/unhealthy transport fails closed for WhatsApp-dependent rental side effects.
- Rental record schema remains unchanged. The membership queue is read-only when a socket cannot be verified.
- Existing JSONL database history and contribution sources remain untouched.

## Validation

Focused source tests: `node --test test/rental-runtime-observability.test.js test/rental-membership-queue-offline.test.js` — 10/10 passed.  
Combined rental, WhatsApp runtime-policy, runtime-status and connection-policy regression: 40/40 passed.  
Full direct Node suite with the repository's separate AC component path made available through a temporary test-only symlink: 602 total, 594 passed, 1 failed, 7 skipped. The remaining failure is a pre-existing source-layout violation: `src/plugins/owner/message-lab.js` exists in the public tree although `test/message-lab.test.js` and the private-source policy require that plugin to exist only under `.private/ocha-private-runtime`; this patch does not move or delete it. The three NADI/component tests passed in the corrected test layout.  
Whole-source syntax check: 384 JavaScript files passed. Documentation validation: 212 Markdown files and all local links passed. Publication audit: 699 files inventoried, 636 public candidates and 63 private exclusions; no private-source fingerprint or credential-pattern hit was reported. Private runtime integrity: 4/4 immutable modules verified.  
The paired AC snapshot also passed Python compilation, self-test 8/8, privacy/scope/sidecar 5/5 and extended stability/lifecycle 10/10. The separate Ocha-to-NADI integration suite passed 3/3 when its documented sibling path was available through a temporary symlink.  
No authenticated WhatsApp socket, VPS runtime, PM2 process, live membership operation or production delivery test was available in this source-only workspace.

## Operational interpretation

A line such as:

```text
process.status=RUNNING whatsapp.botStatus=INACTIVE whatsapp.connectionState=closed whatsapp.socketPresent=false membershipActions.queuedAtStart=4 membershipActions.pending=4 membershipActions.skipped=whatsapp_inactive
```

means the Ocha process and rental scheduler were executing, but no active WhatsApp socket was reported during that cycle. It does not mean that the bot can receive or send WhatsApp messages.

A line with `whatsapp.botStatus=ACTIVE` confirms only the application/native-socket OPEN signals at that cycle. It is not an end-to-end delivery receipt. Correlate it with `npm run runtime:status`, `npm run wa:incidents`, and observed inbound/outbound messages when investigating production behavior.
