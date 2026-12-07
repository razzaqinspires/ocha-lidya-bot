# Ocha process supervision with PM2

Ocha v1.10.77 includes a single-process PM2 profile. It is intended for the operator VPS where `systemd` is not PID 1. PM2 supervises the Node process; the WhatsApp reconnect watchdog is responsible for the Baileys socket inside that process. These are separate layers.

## Start or reload

From `/root/ocha-lidya-bot`, after dependencies and the paired private runtime are installed:

```sh
sh scripts/pm2-start.sh
```

This runs a syntax check, `npm run wa:diagnose`, private-runtime integrity verification, starts or reloads `ocha-lidya-bot` from `ecosystem.config.cjs`, then saves the PM2 process list. Check with:

```sh
pm2 status
pm2 logs ocha-lidya-bot --lines 100
npm run runtime:status
```

The application uses `instances: 1`, `exec_mode: fork`, and `watch: false`. Do not set PM2 cluster mode or multiple instances because Ocha uses one runtime lock, one WhatsApp auth directory and one active socket. Stop any manually running `npm start` process before starting PM2.

## Host reboot behavior

`pm2 save` stores the process list. It does not guarantee that the PM2 daemon itself starts when the machine/container restarts. On this operator VPS, `systemctl` reported that systemd is not the init system, so a systemd service must not be assumed. Configure the hosting provider's supported boot/startup hook to execute:

```sh
cd /root/ocha-lidya-bot && sh scripts/pm2-start.sh
```

Only use a crontab `@reboot` hook when a cron daemon is actually present and enabled in that environment. Do not add periodic restarts; the process supervisor should restart only after an exit/crash.

## Operations

```sh
pm2 describe ocha-lidya-bot
pm2 logs ocha-lidya-bot --lines 200
npm run runtime:status
npm run wa:diagnose
```

`wa:diagnose` performs host preflight and separately reports the live runtime. `runtime:status` checks the persisted heartbeat against the live PID identity and current socket state, and reports event-loop delay mean/p95/max metrics. A stale model-catalog JSON file is not proof that its detached worker still exists.

## Safety

Do not delete `sessions/`, `creds.json`, `data/`, or runtime lock records to recover from a socket problem. 401/403/411/440/500 intervention policies remain explicit. A process restart by PM2 does not itself authorize credentials reset.
