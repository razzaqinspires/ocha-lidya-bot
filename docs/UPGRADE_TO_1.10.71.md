# Upgrade to Ocha Lidya v1.10.71

This procedure installs the complete operator source in a new directory and preserves the existing runtime data. Do not extract over the currently running application.

## 1. Prepare the archives

Place `ocha-lidya-bot-v1.10.71-operator.zip` and `artificial-consciousness-component-v2.1.2.zip` under `/root`. Verify the SHA-256 values using `SHA256SUMS.txt` from the release directory before extraction.

## 2. Extract to a new application directory

```bash
cd /root
mkdir -p ocha-lidya-bot-v1.10.71-staging
unzip -q ocha-lidya-bot-v1.10.71-operator.zip -d ocha-lidya-bot-v1.10.71-staging
mv ocha-lidya-bot-v1.10.71-staging/ocha-lidya-bot ocha-lidya-bot-v1.10.71
rmdir ocha-lidya-bot-v1.10.71-staging
```

## 3. Stop the old process and preserve operator state

Stop the old Ocha process cleanly first (Ctrl+C or the actual service manager used by the host). Verify that no second `node src/index.js` process is using the same session directory.

Copy only operator-owned runtime state from the old installation. Do not copy `node_modules`, `.git`, or the old source tree over the new source:

```bash
cp -a /root/ocha-lidya-bot/.env /root/ocha-lidya-bot-v1.10.71/.env
cp -a /root/ocha-lidya-bot/data /root/ocha-lidya-bot-v1.10.71/data
cp -a /root/ocha-lidya-bot/sessions /root/ocha-lidya-bot-v1.10.71/sessions
cp -a /root/ocha-lidya-bot/config/runtime.json /root/ocha-lidya-bot-v1.10.71/config/runtime.json
```

If a path does not exist, do not create a placeholder with secret or session content. Inspect the old installation and copy only paths that exist. Keep all `sessions/ocha-lidya.invalid-*` backup directories. Do not manually delete `creds.json` or the auth directory.

The Ocha runtime configuration expects the AC component as a sibling directory named `artificial-consciousness-component`. If the current sibling exists and is the intended AC v2.1.2 source, keep it; do not overwrite it merely to update the compatibility marker. The paired AC ZIP is provided separately for a reviewed AC source installation.

## 4. Install dependencies and run diagnostics

```bash
cd /root/ocha-lidya-bot-v1.10.71
npm install --no-audit --no-fund
npm run wa:diagnose
npm run check
```

The release ZIP intentionally excludes `.env`, `data/`, `sessions/`, `node_modules`, logs, and live runtime state. Keep the existing `.env` secret values local and do not paste them into logs or support messages.

## 5. Start one process

```bash
npm start
```

Wait for the stable WebSocket pairing readiness checks. Pairing requires the native WebSocket to remain OPEN for five seconds. If a pairing code is printed, complete the phone-side Linked Devices flow and wait for `connection: open`. A printed code alone is not proof of successful pairing.

## Recovery behavior

- `428`: clears only provisional pairing fields; preserves identity keys and retries at most once if the same socket remains OPEN.
- `401`: may quarantine the complete multi-file auth directory as a timestamped `.invalid-*` backup, subject to the recovery flag, auth material, one-recovery limit, and persisted 15-minute cooldown.
- `403`, `405`, `408`, `428`, `440`, `503`: do not delete or quarantine the auth directory.
- `Connection Failure` text by itself never authorizes credential deletion.

If the connection still fails with `405` or `403`, stop repeated attempts and inspect account/device state, network/proxy filtering and Baileys compatibility. This release does not bypass WhatsApp account restrictions.
