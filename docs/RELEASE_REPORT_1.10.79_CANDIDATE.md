# Release report — Ocha v1.10.79 candidate

Date: 2026-12-07  
Base: Ocha v1.10.77 + local v1.10.78 watchdog-policy candidate  
Status: `LOCAL_CANDIDATE_NOT_RELEASED`

## Implemented

- Added a privacy-minimized JSONL WhatsApp incident journal with allow-listed event types and fields.
- Added in-process serialized appends, file `fsync`, `O_NOFOLLOW` where supported, graceful-shutdown queue flush, restrictive file mode, 512 KiB rotation threshold, and three retained archives.
- Added a read-only operator CLI: `npm run wa:incidents`.
- Recorded disconnect and authentication-quarantine lifecycle events from the WhatsApp runtime.
- Rejected a symlink or non-regular file at the recovery-ledger path before reading it.
- Rejected overlap between the auth directory and recovery-ledger path.
- Preserved the 401-only quarantine rule, cooldown, full-directory backup, and credential-preservation behavior for other disconnect codes.

## Compatibility

No command registry entries, WhatsApp message handlers, serializer behavior, provider order, database schema, NADI HTTP API, or AC numerical algorithms were changed. `wa:incidents` is an npm operator script, not a WhatsApp command. The active `package.json` version remains 1.10.77 because this is not yet a reconciled release.

## Verification

- Focused Node tests: 42 passed, 0 failed (auth recovery, incident journal, watchdog policy, runtime status, and connection policy).
- JavaScript syntax: 375 files passed. Documentation validation: 205 Markdown files, all local links valid. Publication audit: passed with private source excluded and no credential-pattern/fingerprint finding.
- AC v2.1.2: Python compilation passed; core self-test 8/8, privacy/scope/sidecar 5/5, extended lifecycle/stability 10/10. AC Python source was not changed.
- Full `npm test` and dependency-backed `npm run check` were not run because this source-only workspace has no installed `node_modules`; no dependency installation was performed.
- Live VPS, WhatsApp session, and supervisor behavior: `NOT_VERIFIED`.

## Security limitations

The JSONL file is local evidence with bounded retention, not a tamper-proof audit log. Filesystem protections reject detected symlinks and path overlap but cannot fully prevent a hostile concurrent filesystem actor. Host ownership and directory permissions remain part of the deployment security boundary.
