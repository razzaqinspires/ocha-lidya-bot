# WhatsApp Connection Incident Journal — v1.10.79 candidate

Status: `ANALYZED` / `ADAPTER_READY` / `TESTED` (local candidate; not released)

## Purpose

Record enough structured evidence to distinguish a transport disconnect, an authentication quarantine attempt, a cooldown/intervention block, and a quarantine failure. The journal supplements `data/runtime/whatsapp-runtime.json`; it does not replace the live runtime snapshot and does not prove that WhatsApp is currently connected.

## Runtime contract

- Active file: `data/operations/whatsapp-incidents.jsonl`.
- Active file permission: `0600`; parent directory is created with `0700` where supported.
- Maximum active file size before rotation: 512 KiB.
- Retention: active file plus three rotated archives (`.1` through `.3`).
- Appends are serialized in-process, use an append-only JSONL record, and call `fsync` on the file handle.
- The reader is local and read-only: `npm run wa:incidents` or `npm run wa:incidents -- --limit=100` (the script accepts `--limit=100`; the standard npm argument separator is optional for this script).
- Supported events: `connection_closed`, `auth_quarantine_started`, `auth_quarantine_blocked`, `auth_quarantine_completed`, and `auth_quarantine_failed`.
- Each record contains only schema version, random event ID, timestamp, event name, numeric disconnect code, socket generation, a classified reason token, and an allow-listed error class (unknown names collapse to `OtherError`).

## Privacy boundary

Reason strings are mapped to a small fixed classification vocabulary rather than stored verbatim. The journal deliberately excludes message bodies, JIDs, phone numbers, QR/pairing codes, credentials, auth keys, raw exception messages, headers, URLs, absolute filesystem paths, and arbitrary caller-provided objects. Unknown event names are rejected. The CLI reader projects only the allow-listed fields and skips malformed/unknown records. The journal path and rotated files must not be exposed through public web endpoints.

## Authentication path hardening

`quarantineWhatsAppAuthDirectory()` remains limited to explicit Baileys logged-out `401` and retains the persisted cooldown and whole-directory quarantine behavior. This candidate adds two checks before reading the recovery ledger:

1. The ledger must be a regular file; a final-component symlink or non-file is rejected before JSON is read.
2. The ledger path and auth directory must not overlap, preventing the ledger from being moved with the auth directory during quarantine.

Existing root containment, parent-symlink checks, auth-directory final-component symlink rejection, 401-only policy, timestamped backup, and credential preservation remain in force. This does not eliminate every possible filesystem race against a hostile process that can mutate the directory tree concurrently; production deployment still requires restrictive ownership and permissions.

## Event flow

```mermaid
flowchart TD
  CLOSE[Baileys connection.update close] --> EVENT[connection_closed record]
  EVENT --> STATUS[Atomic runtime status snapshot]
  CLOSE --> CODE{Disconnect code}
  CODE -->|401 and policy permits| START[auth_quarantine_started]
  START --> PATH[Validate auth and ledger paths]
  PATH -->|cooldown or blocked| BLOCK[auth_quarantine_blocked]
  PATH -->|quarantine succeeds| DONE[auth_quarantine_completed]
  PATH -->|validation or I/O error| FAIL[auth_quarantine_failed]
```

## Operator procedure

1. Run `npm run runtime:status` to inspect the current process/socket evidence.
2. Run `npm run wa:diagnose` for host and live-runtime diagnostics.
3. Run `npm run wa:incidents -- --limit=50` to inspect the recent sanitized incident history.
4. Do not delete or rename auth files based only on a `405`, `403`, `408`, `411`, `428`, `440`, `500`, or `503` event. The automatic quarantine path remains 401-only.
5. If the journal is absent, that means no incident was recorded since this feature was installed; it does not prove there were no older disconnects.

## Tests and limits

Focused tests cover allow-listed output, unknown event rejection, bounded rotation, symlink rejection, recovery-ledger symlink rejection, and auth/ledger overlap rejection. The journal is a local operational evidence store, not a remote monitoring service, tamper-proof audit system, or WhatsApp provider diagnostic. It is not guaranteed to capture events during abrupt power loss or disk failure.
