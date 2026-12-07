# In-place Upgrade — Ocha v1.10.73

This is an in-place update for the existing repository `/root/ocha-lidya-bot`. Do not create a version-named repository or deployment directory. The operator ZIP contains the top-level folder `ocha-lidya-bot/`; extract it into `/root` to overlay the current repository.

## Preserve production state

Before deployment, stop the existing Ocha process through its current process manager. Do not start a second instance. Preserve `.env`, `.git/`, `data/`, `sessions/`, `config/runtime.json`, and operator-managed files. The archive excludes `.env`, `.git`, data, sessions, and `node_modules`, but includes a baseline `config/runtime.json`; back up and restore the production copy around extraction.

## Overlay commands

After uploading `ocha-lidya-bot-v1.10.73-operator.zip` to `/tmp` on the VPS:

```bash
set -e
cd /root/ocha-lidya-bot

cp -a config/runtime.json /tmp/ocha-runtime.json.pre-1.10.73
unzip -o /tmp/ocha-lidya-bot-v1.10.73-operator.zip -d /root
cp -a /tmp/ocha-runtime.json.pre-1.10.73 /root/ocha-lidya-bot/config/runtime.json

cd /root/ocha-lidya-bot
node -p "require('./package.json').version"
```

The version output must be `1.10.73`. Keep the same Git repository and remote. Do not run `git init`, create a new remote, or create `/root/ocha-lidya-bot-v1.10.73`.

## Validation and restart

```bash
node --check src/index.js
node --check src/core/whatsapp-web-version-policy.js
node --test test/whatsapp-web-version-policy.test.js test/connection-policy.test.js test/whatsapp-auth-recovery.test.js
npm run wa:diagnose
```

Start Ocha through the existing process manager. Confirm only one bot process is running. Review the logs for `waWebVersion`, `waWebVersionSource`, and the socket generation. On a 405, Ocha should perform a bounded live revision refresh and either reconnect with a verified changed revision or stop with a diagnostic while preserving session files.

Never paste `.env`, `creds.json`, session files, pairing codes or QR payloads into chat.

## Expected behavior

- The first socket is not blocked on remote version metadata discovery.
- A 405 triggers a forced lookup through Baileys `fetchLatestWaWebVersion()`.
- Only an explicitly latest, valid three-part revision can be used for recovery.
- A retry is bounded; if the same live revision is rejected again, or metadata cannot be verified, automatic reconnect stops rather than looping.
- `creds.json`, Signal keys and the complete auth directory are preserved for 405. No re-pairing or auth reset is performed.

The release has not been deployed or live-tested on the VPS. Production WhatsApp behavior and account status must be verified after installation.
