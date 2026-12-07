# Safe upgrade to Ocha Lidya v1.10.70

This release package is a complete source tree, not an in-place hotfix. Install into a new directory first. Do not extract over the running application directory.

## 1. Stop the old process and create a backup

Stop the existing process using the same method that started it. Confirm only one Ocha process will use the WhatsApp session directory. Then create a full backup:

```bash
cd /root
mkdir -p backups
tar -czf "backups/ocha-lidya-before-v1.10.70-$(date +%Y%m%d-%H%M%S).tar.gz" ocha-lidya-bot
```

The backup should retain `.env`, `data/`, `sessions/`, and the current `config/runtime.json`. Do not publish this backup.

## 2. Extract the complete source into a new directory

Upload `ocha-lidya-bot-v1.10.70-operator.zip` to `/root`, then run:

```bash
cd /root
mkdir -p ocha-v1.10.70-staging
unzip -q ocha-lidya-bot-v1.10.70-operator.zip -d ocha-v1.10.70-staging
mv ocha-v1.10.70-staging/ocha-lidya-bot ocha-lidya-bot-v1.10.70
rmdir ocha-v1.10.70-staging
```

Run this only when `/root/ocha-lidya-bot-v1.10.70` does not already exist. If it exists, choose another empty destination. Never extract the release over `/root/ocha-lidya-bot`.

## 3. Carry forward only runtime state and secrets

```bash
if [ -f /root/ocha-lidya-bot/.env ]; then cp -a /root/ocha-lidya-bot/.env /root/ocha-lidya-bot-v1.10.70/.env; chmod 600 /root/ocha-lidya-bot-v1.10.70/.env; fi
if [ -d /root/ocha-lidya-bot/data ]; then cp -a /root/ocha-lidya-bot/data /root/ocha-lidya-bot-v1.10.70/; fi
if [ -d /root/ocha-lidya-bot/sessions ]; then cp -a /root/ocha-lidya-bot/sessions /root/ocha-lidya-bot-v1.10.70/; fi
if [ -f /root/ocha-lidya-bot/config/runtime.json ]; then cp -a /root/ocha-lidya-bot/config/runtime.json /root/ocha-lidya-bot-v1.10.70/config/runtime.json; fi
```

Do not replace the new release's `src/`, `package.json`, `config.js`, or `config/` directory wholesale. Preserve the old session backup and the newly created `.invalid-*` session directory.

The paired AC component remains a sibling at `/root/artificial-consciousness-component`. Keep its source version at v2.1.2 and ensure the runtime setting resolves that sibling path. To update compatibility metadata without replacing the existing AC clone or its `.git` directory:

```bash
mkdir -p /root/ac-v2.1.2-pair-staging
unzip -q artificial-consciousness-component-v2.1.2.zip -d /root/ac-v2.1.2-pair-staging
cp /root/ac-v2.1.2-pair-staging/artificial-consciousness-component/OCHA_COMPONENT_RELEASE.json /root/artificial-consciousness-component/OCHA_COMPONENT_RELEASE.json
rm -rf /root/ac-v2.1.2-pair-staging
```

No AC Python source is changed by this release.

## 4. Install dependencies and diagnose before startup

```bash
cd /root/ocha-lidya-bot-v1.10.70
npm install --no-audit --no-fund
npm run wa:diagnose
```

Check that `whatsapp.authMode` is `pairing` (or `qr` if QR login is desired) and that `whatsapp.pairingNumber` is the correct international number, digits only, including country code. Do not display this number in public logs.

## 5. Start one instance

```bash
npm start
```

In pairing mode, Ocha requests the code when Baileys reports `connecting` or emits the QR readiness event. If the code request fails and a QR payload exists, the QR is printed as a fallback. On the phone select WhatsApp → Linked devices → Link a device → Link with phone number instead, then enter the code; for the QR fallback, use Link a device and scan it.

Never paste the pairing code or QR into chat, issue trackers or support logs. If WhatsApp returns 403, preserve the auth directory and stop repeated pairing/restart attempts. A successful local test suite does not prove that WhatsApp will accept the account or session.

## 6. Optional service manager update

If the application is managed by systemd, update the service `WorkingDirectory` and `ExecStart` to `/root/ocha-lidya-bot-v1.10.70`. Do not run a second instance at the same time against the same session directory. Keep one owner-controlled process and observe logs with `journalctl -u <service-name> -f`.
