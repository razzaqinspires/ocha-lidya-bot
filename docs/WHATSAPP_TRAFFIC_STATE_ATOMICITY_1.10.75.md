# WhatsApp Traffic Guard State Atomicity — Ocha v1.10.75

## Problem

The persisted guard state is updated by independent runtime paths: Owner pause/resume, connection lifecycle rejection, outbound access-denied/rate-limit handling, and observation of an expired cooldown. Before v1.10.75, each write used the same `<state-file>.<pid>.tmp` path and was not serialized. Two writes in one process could therefore collide on the temporary path. A failed write could also leave an incomplete temporary file behind.

## Implemented behavior

`src/core/whatsapp-traffic-guard.js` now persists state through a recoverable in-process queue:

1. Capture an immutable copy of `guardState` and stamp its `updatedAt` at the time the transition requests persistence.
2. Capture the target state-file path for that write.
3. Enqueue the write after any preceding state write, while recovering the queue after a prior rejected write.
4. Create a unique temporary file with exclusive-create semantics and mode `0600`.
5. Write the captured snapshot and call `FileHandle.sync()` before closing it.
6. Atomically rename the temporary file over the target state file.
7. Re-apply file mode `0600` and attempt a directory sync where the platform supports it.
8. Remove the temporary file on failure and propagate the error to the operation that requested that write.

Directory permissions are set to `0700` where supported. A failed persistence operation is not silently reported as successful; later queued operations can still proceed.

## Compatibility and boundaries

- Existing JSON fields and schema remain unchanged. The change is a storage implementation hardening, not a migration.
- Existing public function contracts `pauseWhatsAppOutbound()` and `resumeWhatsAppOutbound()` remain unchanged.
- Existing `.guard traffic diagnose|history|status|pause|resume` controls remain Owner-only and private.
- Pause classification, access-denied behavior, rate-limit cooldown duration, rate/deduplication thresholds and audit event schema are unchanged.
- No blocked message is queued or replayed. Manual and access-denied pauses still require explicit Owner review/resume.
- This queue serializes writes inside one Node.js process. It is not a distributed or multi-process lock. The existing Ocha single-instance runtime lock remains required.
- `fsync` on the containing directory is best-effort because filesystem/platform support varies. The state-file content itself is synced before rename.

## Regression tests

`test/whatsapp-traffic-guard.test.js` adds:

- 40 simultaneously scheduled pause/resume calls; confirms that every operation completes and the final persisted JSON matches the final transition in invocation order.
- No abandoned `.tmp` files after concurrent persistence.
- A simulated atomic-rename failure; confirms temporary-file cleanup, error propagation, and that a later state write succeeds after the target path is corrected.

Run focused tests from the Ocha root:

```bash
node --test test/whatsapp-traffic-guard.test.js
```

## Operational check

From the Owner's private WhatsApp chat, inspect the current guard without changing it:

```text
.guard traffic diagnose
.guard traffic history
```

Do not pause/resume repeatedly as a way to test storage. For an on-host verification, stop Ocha cleanly, back up `data/operations/whatsapp-outbound-guard.json`, deploy the release in-place, start one process, and inspect the guard state and file permissions. A live WhatsApp delivery test is separate from this local persistence regression.
