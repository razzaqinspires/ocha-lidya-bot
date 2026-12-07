# In-place Upgrade — Ocha v1.10.72

This is an in-place source update for the existing repository `/root/ocha-lidya-bot`. Do not create a version-named repository or deployment directory. The ZIP contains the top-level folder `ocha-lidya-bot/`; extract it into `/root` so files overlay the existing repository.

## Preserve production state

Before extracting, stop the currently running Ocha process using the process manager already configured on the VPS. Do not start a second instance. Preserve these production paths:

- `.env`
- `.git/`
- `data/`
- `sessions/`
- `config/runtime.json`
- any operator-managed files not tracked by this release

The operator archive excludes `.env`, `.git`, `data/`, `sessions/`, and `node_modules/`. It includes a baseline `config/runtime.json`, so back up and restore the production copy around extraction.

## Overlay commands

After uploading `ocha-lidya-bot-v1.10.72-operator.zip` to `/tmp` on the VPS:

```bash
set -e
cd /root/ocha-lidya-bot

cp -a config/runtime.json /tmp/ocha-runtime.json.pre-1.10.72

# Extract the archive's ocha-lidya-bot/ root over the existing repository.
unzip -o /tmp/ocha-lidya-bot-v1.10.72-operator.zip -d /root

# Restore operator-specific non-secret runtime settings.
cp -a /tmp/ocha-runtime.json.pre-1.10.72 /root/ocha-lidya-bot/config/runtime.json

cd /root/ocha-lidya-bot
node -p "require('./package.json').version"
```

The version output must be `1.10.72`. Do not run `git init`, do not add a new remote, and do not create `/root/ocha-lidya-bot-v1.10.72`.

## Validation and restart

Run the focused tests before starting the process:

```bash
node --test \
  test/ai-trigger.test.js \
  test/ai-response-quality.test.js \
  test/ai-turn-guard.test.js \
  test/ai-speed.test.js \
  test/ai-response-repair-integration.test.js \
  test/nadi-runtime.integration.test.js
```

Then start Ocha through the existing process manager. Confirm there is exactly one running bot process and review the first startup logs. Do not paste `.env`, session files, QR payloads, pairing codes, or credential JSON into chat.

## Expected behavior

- Standalone acknowledgements such as “terima kasih”, “oke”, “siap”, and “sudah saya kirim” do not trigger an AI response.
- A concrete request appended to an acknowledgement still enters the AI lane.
- `lanjutkan` remains a valid continuation request.
- Repeated identical model-bound content from the same sender/chat/quoted parent is suppressed for 30 seconds.
- Deterministic local identity, greeting, memory and command-directory responses remain available.
- Generic empty-intent/receipt-style model output gets one bounded repair attempt before a contextual fallback.
- NADI perception remains non-blocking and explicitly requests `persist_stimulus: false`.

This release has not been deployed or live-tested on the VPS. Production WhatsApp behavior and provider/NADI health must be confirmed from the VPS after installation.
