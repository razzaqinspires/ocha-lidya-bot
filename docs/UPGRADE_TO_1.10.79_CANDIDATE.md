# Upgrade overlay — Ocha v1.10.79 candidate

This is a local source overlay based on the supplied Ocha v1.10.77 operator snapshot plus the v1.10.78 watchdog-policy correction. It is **not** a published GitHub release. The package manifest remains `1.10.77` until source reconciliation and release approval.

## Before applying

- Confirm the target checkout is the exact supplied v1.10.77 source base, including the v1.10.78 candidate watchdog policy correction.
- Stop the one active Ocha process through its current supervisor.
- Back up every target file listed in `PATCH_MANIFEST.json`.
- Do not replace `.env`, `config/runtime.json`, `data/`, `sessions/`, `.private/`, private runtime packages, or the sibling AC repository.
- Do not run `git pull` from the older GitHub `main` branch until the v1.10.77 source is reconciled.

## Apply

Extract the overlay ZIP into the existing project root, preserving the directory structure. The overlay contains only the listed source, test, and documentation files. It does not include credentials, sessions, runtime data, `node_modules`, or the independent AC source.

## Validate

```bash
node --check src/index.js
node --check src/runtime/whatsapp-incident-journal.js
node --check src/core/whatsapp-auth-recovery.js
node --test test/whatsapp-auth-recovery.test.js test/whatsapp-incident-journal.test.js test/whatsapp-runtime-policy.test.js test/whatsapp-runtime-status.test.js test/connection-policy.test.js
npm run docs:check
npm run runtime:status
npm run wa:diagnose
npm run wa:incidents -- --limit=50
```

Only restart the existing process after the local tests and host diagnostics pass. Use one supervisor only. Never delete `creds.json` or force pairing as a generic troubleshooting step.

## Status

`ADAPTER_READY` and `TESTED` locally for the focused suite. Full dependency-backed suite, live VPS deployment, PM2/systemd startup, and authenticated WhatsApp connectivity are `NOT_VERIFIED`.
