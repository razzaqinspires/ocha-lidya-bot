# Source Component Index — Ocha v1.10.75 / AC v2.1.2

## Release delta

The only behavioral source change in this release is the persistence implementation for the WhatsApp outbound traffic-guard state. Existing command descriptors, aliases, provider registry, serializer, database schema, NADI API and AC Python source are unchanged.

| Component ID        | Component                           | Source                                               | Relevant functions                                                                              | Related modules                                                           | Tests                                                                    | Status                                    |
| ------------------- | ----------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| WA-GUARD-STATE-01   | Traffic-guard state persistence     | `src/core/whatsapp-traffic-guard.js`                 | `persistGuardState`, `pauseWhatsAppOutbound`, `resumeWhatsAppOutbound`, `expireCircuitIfNeeded` | `src/index.js`, `src/plugins/owner/guard.js`, `src/core/storage-paths.js` | `test/whatsapp-traffic-guard.test.js`                                    | `TESTED`                                  |
| WA-GUARD-CONTROL-01 | Owner traffic controls              | `src/plugins/owner/guard.js`                         | `execute` (nested `traffic` actions)                                                            | `src/core/whatsapp-traffic-guard.js`, command loader                      | `test/owner-security.test.js`, `test/menu-real-plugin-inventory.test.js` | `PRESERVED`; no command descriptor change |
| WA-CONNECTION-01    | Connection lifecycle pause source   | `src/index.js`                                       | connection-update handler                                                                       | `src/core/connection-policy.js`, `src/core/whatsapp-traffic-guard.js`     | `test/connection-policy.test.js`, traffic guard tests                    | `PRESERVED` from v1.10.74                 |
| AC-KERNEL-01        | Independent NADI kernel persistence | `../artificial-consciousness-component/ac/kernel.py` | `Kernel._acquire_process_lock`, `Kernel.save_snapshot`, `Kernel.tick`                           | `ac/util.py`, `ac/ingat.py`                                               | sibling `selftest.py`, `test_prime.py`                                   | `PRESERVED`; reviewed, not changed        |

## Persistence write path

```mermaid
sequenceDiagram
  participant T as Pause/Resume/Expiry Transition
  participant G as Traffic Guard
  participant Q as State Write Queue
  participant F as Filesystem
  T->>G: mutate guard state
  G->>G: capture immutable JSON snapshot
  G->>Q: enqueue snapshot + target path
  Q->>F: create unique temp file (exclusive, 0600)
  Q->>F: write + fsync + close
  Q->>F: atomic rename to state file
  Q->>F: chmod 0600 + best-effort directory fsync
  alt persistence failure
    Q->>F: unlink temp file
    Q-->>T: reject current operation
    Note over Q: Queue is recovered for the next operation
  else success
    Q-->>T: resolve
  end
```

## State and compatibility

- Persisted state path remains `data/operations/whatsapp-outbound-guard.json`.
- Audit path remains `data/operations/whatsapp-traffic.jsonl`.
- JSON state schema and property names remain unchanged in v1.10.75.
- The queue is process-local; cross-process safety still relies on Ocha's single-instance runtime lock.
- No source is copied from the independent AC component into Ocha.

## Registry and command audit

No command registry mutation was made. Existing canonical `.guard` command and existing aliases remain the sole Owner/private entry point for traffic controls. No `.trafficverify`, `.guardstate`, or other standalone command/alias was introduced.

## Related documentation

- `docs/WHATSAPP_TRAFFIC_STATE_ATOMICITY_1.10.75.md`
- `docs/ARTIFICIAL_CONSCIOUSNESS_MAINTENANCE_1.10.75.md`
- `docs/UPGRADE_TO_1.10.75.md`
- `docs/RELEASE_REPORT_1.10.75.md`
- `docs/WHATSAPP_TRAFFIC_DIAGNOSTICS_1.10.74.md`
- `.private/project/AI_CONTEXT.md`
- `.private/project/AI_WORKFLOW.md`
