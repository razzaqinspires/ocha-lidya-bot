# WhatsApp Traffic Guard Diagnostics — Ocha v1.10.74

## Purpose

This feature addresses the operational symptom where the WhatsApp socket is open and inbound commands reach Ocha, but the outbound reply is suppressed. It adds visibility; it does not weaken the outbound gate or claim that the guard is the cause when the connection itself is down.

## Owner controls

Run these only from the configured Owner's private chat:

```text
.guard traffic diagnose
.guard traffic history
.guard traffic status
.guard traffic pause
.guard traffic resume
```

- `diagnose`: current connection state, guard mode, pause classification/reason/time, last pause provenance, last transition, outbound counters, and recent guard events over 24 hours.
- `history`: a bounded recent timeline of audit alerts, failures, pauses and resumes.
- `status`: existing combined WhatsApp/NADI/worker/fetch telemetry, now with the new pause metadata.
- `pause` and `resume`: existing controls; `resume` is explicit and does not disable rate/deduplication controls.

The parser also accepts `doctor` as the second token (`.guard traffic doctor`). It is not a standalone `.doctor` command or registered alias.

## Diagnostic interpretation

| State                               | Meaning                                                                      | Recommended response                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `ACTIVE` + connection `OPEN`        | No current manual pause or circuit is present                                | Test one low-volume command; inspect history if blocked                |
| `MANUAL PAUSE`                      | Owner or access-denied pause remains active                                  | Review pause kind/reason and recent event before explicit resume       |
| `CIRCUIT OPEN`                      | Rate-limit cooldown is active                                                | Wait for cooldown and correct the rate-limit cause; do not force sends |
| Guard `ACTIVE` + connection `CLOSE` | Guard is not pausing traffic; socket lifecycle is the likely area to inspect | Review `connection.update`, socket generation and reconnect logs       |
| `CONNECTING`                        | Socket is not yet ready for normal outbound delivery                         | Wait for `OPEN`, then test one command                                 |
| `legacy_unknown`                    | Old state had an active pause but did not persist its source classification  | Use audit history if available; do not guess the original cause        |

A `manual_pause` alert is emitted when an outbound attempt is blocked while the manual pause flag is set. It identifies the immediate blocker, not necessarily the original event that created the pause. Newer state records preserve that original cause.

## State schema and migration

`data/operations/whatsapp-outbound-guard.json` keeps the original fields (`manualPaused`, `pauseUntil`, `pauseReason`, `updatedAt`) and additively stores:

- `pauseKind`, `pausedAt`: current pause classification and start time.
- `lastPauseReason`, `lastPauseKind`, `lastPauseAt`, `lastPauseSource`, `lastPauseStatusCode`: most recent pause provenance, retained after resume.
- `lastTransition`, `lastTransitionAt`: `paused`, `resumed`, `auto_resumed`, or `unknown` and its timestamp.

An older file is read without destructive migration. If it contains a live pause but no source metadata, Ocha labels it `legacy_unknown`; if only an old cooldown exists, it labels it `legacy_cooldown`. The source is never inferred from unrelated logs.

Current kinds: `owner_manual`, `connection_rejected`, `access_denied`, `rate_limit`, `legacy_unknown`, `legacy_cooldown`. HTTP 401/403/440 connection rejections still preserve all WhatsApp credentials and are not an instruction to re-pair.

## Audit and privacy

The reader returns an allow-listed projection of JSONL audit fields. For the new diagnosis surface it includes event time, event/code, source, transport, status code, pause kind, reason and cooldown end. It does not return `chatRef`, message content, raw JIDs, request URLs, headers, auth tokens or payload fingerprints. The backing files remain private operational state under `data/operations/`; never commit or upload them.

Expired rate-limit circuits now emit `outbound_auto_resumed` once when the expiry is observed. Manual/access-denied pauses are not auto-cleared. Blocked messages are not placed into a queue and are never replayed after resume.

## Source and test map

- `src/core/whatsapp-traffic-guard.js`: persisted state, pause transitions, audit projection and snapshot.
- `src/index.js`: structured pause provenance for connection rejection events.
- `src/plugins/owner/guard.js`: Owner-private diagnostics/history presentation.
- `test/whatsapp-traffic-guard.test.js`: current pause provenance, legacy state compatibility, explicit resume and cooldown-expiry audit.

```mermaid
flowchart TD
  A[WhatsApp inbound command] --> B[Command/plugin execution]
  B --> C[Baileys sendMessage / relayMessage]
  C --> D{Traffic guard authorization}
  D -- blocked --> E[Redacted alert/audit + suppressed counter]
  D -- allowed --> F[WhatsApp transport]
  G[Connection close / provider failure / Owner pause] --> H[Persist pause kind/source/status]
  H --> I[.guard traffic diagnose]
  J[Rate-limit cooldown expires] --> K[Persist auto-resume transition + audit]
  L[Owner reviews cause] --> M[.guard traffic resume]
  M --> N[Clear current pause; retain last-pause provenance]
```

## Non-goals and limitations

This is not an automatic recovery/anti-ban mechanism. It does not retry blocked messages, bypass rate limits, spoof WhatsApp identity, manipulate protocol fingerprints, delete auth state, or restart the process to evade enforcement. Audit history is bounded by existing rotation/retention behavior and the diagnostic view shows at most 24 hours. It cannot explain events absent from the retained audit file. Connection metadata is a snapshot and may change immediately after the command executes.
