# Upgrade guide — Ocha v1.10.80 candidate complete operator bundle

This is a complete source/operator bundle based on the supplied v1.10.77 source plus locally verified v1.10.78 and v1.10.79 candidate changes and v1.10.80 additions. It is not a GitHub release. `package.json` intentionally remains `1.10.77` until source reconciliation and release approval.

## Preservation boundaries

The archive contains the complete tracked/public project source and tests plus the required immutable `.private/ocha-private-runtime/` operator package. It deliberately excludes `.env`, actual `config/runtime.json`, sessions, `data/`, live logs, `.git`, `node_modules`, `.release/`, private project intelligence, contribution vaults and the independent AC source checkout. It includes `.env.example`, example configuration and a separate AC companion archive. Do not overwrite the live configuration/state during an in-place update.

## Independent AC companion

The AC archive is a separate source root, not embedded in the Ocha ZIP. On the operator host, extracting it with `unzip -o /tmp/artificial-consciousness-component-v2.1.2-ocha-1.10.80-paired.zip -d /root/ocha-lidya-bot/.private/` creates `.private/artificial-consciousness-component/`, the default Ocha NADI source location. Keep its active config and persistent NADI data outside the archive and preserve them during upgrades.

## Existing VPS

1. Verify the target project root and back up `.env`, `config/runtime.json`, `data/`, `sessions/`, `.private/ocha-private-runtime/`, and any provider-specific service configuration separately.
2. Stop exactly one Ocha instance through its current manager. For PM2, use `pm2 stop ocha-lidya-bot`; for a foreground process, use Ctrl+C and confirm the process exited.
3. Transfer the Ocha archive to the host and extract the `ocha-lidya-bot/` folder over the existing `/root/ocha-lidya-bot/` tree. Do not create a version-named deployment directory.
4. Transfer the separate AC companion archive and extract its `artificial-consciousness-component/` folder into `/root/ocha-lidya-bot/.private/`. Preserve any existing active `ac_config.json` and NADI `data_dir` separately; neither archive contains active AC runtime state.
5. From the Ocha project root, run `npm install --no-audit --no-fund` when required dependencies are absent, then run the focused and full checks below.
6. Start only through `npm run runtime:supervisor -- start` after all checks pass and PM2 is installed/configured.

```bash
node --check src/index.js
node --test test/runtime-supervisor-policy.test.js test/update-policy.test.js test/whatsapp-auth-recovery.test.js test/whatsapp-incident-journal.test.js test/whatsapp-runtime-policy.test.js
npm run docs:check
npm run security:publication
npm run private-runtime:verify
npm run runtime:supervisor -- check
npm run wa:diagnose
npm run runtime:status
```

Do not run `npm run update` from this source ZIP: it contains no `.git` metadata. The terminal updater requires a real authenticated canonical Git checkout. Its current upstream `main` was observed at `1.10.61`, older than the supplied `1.10.77` source, so it will reject a downgrade. When the canonical `main` is reconciled to a newer approved release, stop Ocha and PM2 before running `npm run update`; use `npm run update:check` first.

## Status

Local policy tests are included. Full test suite, runtime PM2 activation, Git transaction, actual VPS, host reboot persistence, and authenticated WhatsApp connection remain separate deployment validations.
