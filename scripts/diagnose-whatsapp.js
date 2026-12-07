import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidInternationalNumber } from '../src/core/connection-policy.js';
import { readWhatsAppRuntimeStatus } from '../src/runtime/whatsapp-runtime-status.js';
import { isProcessIdentityVerifiedAlive } from '../src/ai/process-lock.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const results = [];

function report(level, check, detail) {
  results.push({ level, check, detail });
  const label = level === 'FAIL' ? 'FAIL' : level === 'WARN' ? 'WARN' : 'OK';
  process.stdout.write(`[${label}] ${check}: ${detail}\n`);
}

function nodeAtLeast(actual, minimum = [20, 18, 0]) {
  const values = String(actual)
    .split('.')
    .map(part => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < minimum.length; index += 1) {
    if ((values[index] || 0) > minimum[index]) return true;
    if ((values[index] || 0) < minimum[index]) return false;
  }
  return true;
}

async function resolvePackage(name) {
  try {
    import.meta.resolve(name);
    return true;
  } catch {
    return false;
  }
}

async function nearestWritableDirectory(target) {
  let candidate = path.resolve(target);
  while (true) {
    try {
      const info = await fs.stat(candidate);
      if (info.isDirectory()) {
        await fs.access(candidate, constants.W_OK | constants.X_OK);
        return candidate;
      }
    } catch {}
    const parent = path.dirname(candidate);
    if (parent === candidate) return null;
    candidate = parent;
  }
}

async function inspectRuntimeLock() {
  const lockPath = path.join(ROOT, 'data', 'runtime', 'ocha-main.lock');
  let record;
  try {
    record = JSON.parse(await fs.readFile(lockPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { state: 'absent' };
    return { state: 'unreadable' };
  }
  const pid = Number(record?.pid);
  if (!Number.isSafeInteger(pid) || pid <= 1) return { state: 'invalid' };
  try {
    process.kill(pid, 0);
    if (Number.isSafeInteger(record?.processIdentity?.startTicks)) {
      const verified = await isProcessIdentityVerifiedAlive({
        pid,
        processIdentity: { pid, startTicks: record.processIdentity.startTicks },
      });
      return verified ? { state: 'active', pid } : { state: 'stale', pid };
    }
    if (Number.isSafeInteger(record?.startTicks)) {
      const verified = await isProcessIdentityVerifiedAlive({
        pid,
        processIdentity: { pid, startTicks: record.startTicks },
      });
      return verified ? { state: 'active', pid } : { state: 'stale', pid };
    }
    return { state: 'active-unverified', pid };
  } catch (error) {
    return error?.code === 'EPERM' ? { state: 'active-unverified', pid } : { state: 'stale', pid };
  }
}

report(nodeAtLeast(process.versions.node) ? 'OK' : 'FAIL', 'Node.js', `${process.versions.node} (required >=20.18.0)`);
report(
  PACKAGE.dependencies?.['@whiskeysockets/baileys'] ? 'OK' : 'FAIL',
  'Baileys dependency declaration',
  PACKAGE.dependencies?.['@whiskeysockets/baileys'] || 'missing from package.json',
);
const baileysAvailable = await resolvePackage('@whiskeysockets/baileys');
const qrAvailable = await resolvePackage('qrcode-terminal');
report(
  baileysAvailable ? 'OK' : 'FAIL',
  'Baileys package resolution',
  baileysAvailable ? 'package is resolvable' : 'package is not installed; run npm install --no-audit --no-fund',
);
report(
  qrAvailable ? 'OK' : 'FAIL',
  'QR terminal dependency',
  qrAvailable ? 'package is resolvable' : 'package is not installed; install project dependencies',
);

let whatsapp = null;
try {
  const configModule = await import('../src/config.js');
  await configModule.loadConfig();
  whatsapp = configModule.getConfig()?.whatsapp || null;
  report('OK', 'Application configuration', 'persistent configuration loaded without displaying private values');
} catch (error) {
  report(
    'FAIL',
    'Application configuration',
    `${error?.code || error?.name || 'Error'}: ${String(error?.message || error).slice(0, 220)}`,
  );
}

if (whatsapp) {
  const authMode = String(whatsapp.authMode || '').toLowerCase();
  const validMode = ['pairing', 'qr'].includes(authMode);
  report(validMode ? 'OK' : 'FAIL', 'WhatsApp auth mode', validMode ? authMode : 'must be pairing or qr');

  const supportedBrowsers = new Set(['Chrome', 'Firefox', 'IE', 'Opera', 'Safari', 'Edge']);
  const browserName = String(whatsapp.browserName || '');
  report(
    supportedBrowsers.has(browserName) ? 'OK' : 'FAIL',
    'Baileys browser identity',
    supportedBrowsers.has(browserName)
      ? `${browserName} (supported canonical browser)`
      : 'unsupported browserName; use Chrome, Firefox, IE, Opera, Safari, or Edge',
  );

  const pairingValid =
    authMode !== 'pairing' || isValidInternationalNumber(String(whatsapp.pairingNumber || '').replace(/\D/g, ''));
  report(
    pairingValid ? 'OK' : 'FAIL',
    'Pairing number',
    pairingValid
      ? 'configured and valid; digits are intentionally not displayed'
      : 'pairing mode requires an international number of 8–15 digits',
  );

  const sessionDir = path.resolve(ROOT, String(whatsapp.sessionDir || 'sessions/ocha-lidya'));
  const credsPath = path.join(sessionDir, 'creds.json');
  let sessionPresent = false;
  try {
    const stat = await fs.stat(credsPath);
    sessionPresent = stat.isFile() && stat.size > 0;
  } catch {}
  report(
    sessionPresent ? 'OK' : 'WARN',
    'WhatsApp session',
    sessionPresent
      ? 'credentials file exists; preserve it during routine updates'
      : 'no saved creds.json found; a new QR/pairing flow will be required',
  );

  let writableSessionPath = null;
  try {
    const sessionStat = await fs.stat(sessionDir);
    if (sessionStat.isDirectory()) {
      await fs.access(sessionDir, constants.W_OK | constants.X_OK);
      writableSessionPath = sessionDir;
    }
  } catch {}
  if (!writableSessionPath) writableSessionPath = await nearestWritableDirectory(path.dirname(sessionDir));
  report(
    writableSessionPath ? 'OK' : 'FAIL',
    'Session storage permissions',
    writableSessionPath
      ? 'the session directory or its parent is writable'
      : 'no writable directory found for the session path',
  );
}

const lock = await inspectRuntimeLock();
if (lock.state === 'active')
  report('WARN', 'Runtime lock', `PID ${lock.pid} appears active; do not start a second bot instance`);
else if (lock.state === 'stale')
  report(
    'WARN',
    'Runtime lock',
    `stale lock references PID ${lock.pid}; do not delete it manually until process identity is checked`,
  );
else if (lock.state === 'unreadable' || lock.state === 'invalid')
  report(
    'WARN',
    'Runtime lock',
    'lock file exists but could not be interpreted safely; inspect it before starting another instance',
  );
else report('OK', 'Runtime lock', 'no existing Ocha runtime lock found');

const liveRuntime = await readWhatsAppRuntimeStatus({ root: ROOT });
const liveDetails = liveRuntime.status;
if (liveRuntime.liveState === 'SOCKET_OPEN') {
  report(
    'OK',
    'WhatsApp live runtime',
    `PID ${liveDetails.pid}; process and native WebSocket are verified OPEN; generation ${liveDetails.socketGeneration ?? 'unknown'}`,
  );
} else if (liveRuntime.liveState === 'INTERVENTION_REQUIRED') {
  report(
    'WARN',
    'WhatsApp live runtime',
    `Owner intervention required: ${liveRuntime.reason || 'reason unavailable'}; credentials were not inspected or changed`,
  );
} else if (liveRuntime.liveState === 'PROCESS_STOPPED') {
  report(
    'WARN',
    'WhatsApp live runtime',
    'Ocha main process is not running; this command checks host readiness only and does not start the bot',
  );
} else if (liveRuntime.liveState === 'PROCESS_HEARTBEAT_STALE') {
  report(
    'WARN',
    'WhatsApp live runtime',
    `Process identity exists but runtime heartbeat is stale (${liveRuntime.heartbeatAgeMs ?? 'unknown'} ms)`,
  );
} else {
  report(
    'WARN',
    'WhatsApp live runtime',
    `Live WhatsApp transport is not verified: ${liveRuntime.liveState}${liveRuntime.reason ? ` (${liveRuntime.reason})` : ''}`,
  );
}

const failures = results.filter(item => item.level === 'FAIL').length;
const warnings = results.filter(item => item.level === 'WARN').length;
process.stdout.write(
  `\nHost preflight: ${failures ? 'BLOCKED' : warnings ? 'READY WITH WARNINGS' : 'READY'} (${failures} fail, ${warnings} warning)\n`,
);
process.stdout.write(
  `Live WhatsApp runtime: ${liveRuntime.liveState}${liveRuntime.reason ? ` — ${liveRuntime.reason}` : ''}\n`,
);
process.stdout.write(
  'Diagnostic mode is read-only for the WhatsApp session: it never deletes, renames, or re-pairs credentials.\n',
);
if (failures) process.exitCode = 1;
