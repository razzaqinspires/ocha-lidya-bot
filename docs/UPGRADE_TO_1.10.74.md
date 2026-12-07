# Upgrade to Ocha v1.10.74 — in-place

This release is an overlay for the existing repository at `/root/ocha-lidya-bot`. Do not create `/root/ocha-lidya-bot-v1.10.74` or a version-named repository. The operator ZIP is private because it contains `.private/` runtime source; do not upload it to a public GitHub repository.

## Before replacement

1. Stop the one existing Ocha process through its actual process manager. Do not run a second instance against the same WhatsApp session.
2. Back up `.env`, `config/runtime.json`, `.git`, `data/`, `sessions/`, and the sibling `../artificial-consciousness-component/` source. These contain credentials, runtime settings/state, Git history, or auth material and must be preserved.
3. Upload the operator ZIP to `/tmp` on the VPS and verify its SHA-256 against the provided `SHA256SUMS.txt`.

## Overlay

From the VPS, assuming the archive is `/tmp/ocha-lidya-bot-v1.10.74-operator.zip`:

```bash
cd /root
test -d /root/ocha-lidya-bot
unzip -t /tmp/ocha-lidya-bot-v1.10.74-operator.zip
unzip -o /tmp/ocha-lidya-bot-v1.10.74-operator.zip -d /root
cd /root/ocha-lidya-bot
node -p "require('./package.json').version"
node --check src/core/whatsapp-traffic-guard.js
node --check src/plugins/owner/guard.js
node --check src/index.js
```

The ZIP root is `ocha-lidya-bot/`, so extraction to `/root` overlays the existing directory. It excludes `.env`, `.git`, `data/`, `sessions/`, `node_modules/` and live logs. Restore any local operator configuration from the backup if the host's configuration differs from the packaged source. Keep the AC sibling directory independent.

Install/verify dependencies per your existing host procedure, then run focused tests:

```bash
node --test test/whatsapp-traffic-guard.test.js
npm run docs:check
npm run private-runtime:verify
npm run wa:diagnose
```

Start one process with the existing service manager. After WhatsApp reaches `OPEN`, test in the Owner's private chat:

```text
.guard traffic diagnose
.guard traffic history
.ping
```

Do not use `.guard traffic resume` as a generic troubleshooting shortcut. First inspect the pause kind/reason and the underlying connection or provider error. Never delete `creds.json` or the session directory for a traffic guard pause or a generic `Connection Failure`.
