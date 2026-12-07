# Upgrade to Ocha v1.10.77

Target path: `/root/ocha-lidya-bot` (in-place only). Do not create a version-named production directory. The operator ZIP is a source overlay and does not include `.git`, `.env`, `config/runtime.json`, Node dependencies, session data, databases, or logs.

## Before replacing source

1. Stop the currently running manual `npm start` / `node src/index.js` process with its existing terminal `Ctrl+C`. Do not start PM2 while the manual process still owns the single-instance lock.
2. Back up `config/runtime.json`, `.env`, `data/`, `sessions/`, and any local provider/AC configuration. Preserve the existing `.git` directory if this is a real clone.
3. Verify the source checkout root is `/root/ocha-lidya-bot` and check `git status` before an in-place overlay. Do not discard local edits.

## Apply source in-place

Upload the operator ZIP to `/tmp`, then extract it at `/root` so its `ocha-lidya-bot/` folder overlays the existing directory:

```sh
cd /root
unzip -o /tmp/ocha-lidya-bot-v1.10.77-operator.zip -d /root
cd /root/ocha-lidya-bot
npm install --no-audit --no-fund
node --check src/index.js
npm run wa:diagnose
npm run private-runtime:verify
```

Restore any backed-up operator-only configuration only if it was accidentally replaced; the archive intentionally excludes `.env`, `data/`, `sessions/`, and `config/runtime.json`. Keep the independent AC source at the configured sibling path `../artificial-consciousness-component`. The standalone AC archive is separate; it contains compatibility metadata only changed to Ocha v1.10.77 and unchanged Python source.

## Start under PM2

```sh
cd /root/ocha-lidya-bot
sh scripts/pm2-start.sh
pm2 status
npm run runtime:status

The runtime status JSON also includes `eventLoopDelayMs.meanMs`, `p95Ms`, and `maxMs`; these are diagnostics, not automatic restart triggers.
pm2 logs ocha-lidya-bot --lines 100
```

The PM2 profile uses one fork-mode process. Do not use multiple instances or cluster mode. The host inspected during this incident does not run systemd as PID 1. `pm2 save` alone does not launch the PM2 daemon after host reboot: configure the hosting provider's startup hook to execute `cd /root/ocha-lidya-bot && sh scripts/pm2-start.sh`. Only use `@reboot` cron if a cron daemon is actually installed and running.

## Expected status

`npm run wa:diagnose` now reports host preflight and live WhatsApp runtime separately. A running healthy bot should show `SOCKET_OPEN` in `npm run runtime:status`; `PROCESS_STOPPED`, `PROCESS_HEARTBEAT_STALE`, `INTERVENTION_REQUIRED`, and `PROCESS_RUNNING_SOCKET_NOT_OPEN` are not online states. Do not delete credentials in response to a watchdog warning. Review the disconnect status code and preserve the existing 401-only auth quarantine policy.

Live WhatsApp connection, PM2 host startup hook, reboot recovery and VPS rollout must be verified on the operator host after installation.
