import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import {
  inspectOchaHostProcesses,
  inspectOchaRuntimeLock,
  readPm2OchaEntries,
} from '../src/runtime/process-inspection.js';
import { classifyRuntimeSupervisor } from '../src/runtime/supervisor-policy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const action = String(process.argv[2] || 'check')
  .trim()
  .toLowerCase();

function run(command, args, { cwd = ROOT, timeoutMs = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (stdout.length < 1_000_000) stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      if (stderr.length < 32_000) stderr += chunk;
    });
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', code => finish({ code: code ?? 1, stdout, stderr }));
    timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {}
      finish({ code: 124, stdout, stderr: `${stderr}\ncommand_timeout`.trim() });
    }, timeoutMs);
    timer.unref?.();
  });
}

async function inspect() {
  const [host, lock, pm2] = await Promise.all([
    inspectOchaHostProcesses({ root: ROOT }),
    inspectOchaRuntimeLock({ root: ROOT }),
    readPm2OchaEntries(),
  ]);
  if (pm2.available && !pm2.ok) {
    return { decision: { action: 'blocked', reason: pm2.reason || 'pm2_inventory_unavailable' }, host, lock, pm2 };
  }
  const decision = classifyRuntimeSupervisor({
    pm2Entries: pm2.ok ? pm2.entries : [],
    hostProcesses: host.processes,
    hostScanComplete: host.complete,
    runtimeLock: lock,
  });
  return { decision, host, lock, pm2 };
}

function summarize(snapshot) {
  return {
    action: snapshot.decision.action,
    reason: snapshot.decision.reason,
    pid: snapshot.decision.pid ?? null,
    pm2Available: snapshot.pm2.available,
    pm2Entries: snapshot.pm2.entries,
    hostProcessCount: snapshot.host.processes.length,
    hostUnreadableCount: snapshot.host.unreadableCount || 0,
    hostScanComplete: snapshot.host.complete,
    runtimeLock: { state: snapshot.lock.state, reason: snapshot.lock.reason || null },
  };
}

async function waitForStartedProcess(timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const snapshot = await inspect();
    if (snapshot.decision.action === 'already_running') return snapshot;
    if (snapshot.decision.action === 'blocked') return snapshot;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return inspect();
}

if (!['check', 'start'].includes(action)) {
  process.stderr.write('Usage: npm run runtime:supervisor -- [check|start]\n');
  process.exit(2);
}

let snapshot;
try {
  snapshot = await inspect();
} catch (error) {
  process.stderr.write(`Runtime supervisor inventory failed: ${error?.code || error?.name || 'Error'}\n`);
  process.exit(1);
}

if (action === 'check') {
  process.stdout.write(`${JSON.stringify(summarize(snapshot), null, 2)}\n`);
  if (snapshot.decision.action === 'blocked') process.exitCode = 1;
  else if (!snapshot.pm2.available) {
    process.stderr.write('PM2 is not installed; no process was started.\n');
    process.exitCode = 2;
  }
} else if (snapshot.decision.action === 'already_running') {
  process.stdout.write(`${JSON.stringify(summarize(snapshot), null, 2)}\n`);
  process.stdout.write('Ocha is already running as one verified PM2 instance. No restart was performed.\n');
} else if (snapshot.decision.action === 'blocked') {
  process.stderr.write(`${JSON.stringify(summarize(snapshot), null, 2)}\n`);
  process.stderr.write('Start refused. Resolve the process/lock ambiguity before starting another WhatsApp socket.\n');
  process.exitCode = 1;
} else if (!snapshot.pm2.available) {
  process.stderr.write('PM2 is not installed; install/configure the selected process manager before starting Ocha.\n');
  process.exitCode = 2;
} else {
  process.stdout.write(`Supervisor preflight: ${snapshot.decision.reason}\n`);
  try {
    const result = await run('sh', ['scripts/pm2-start.sh']);
    process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.code !== 0) process.exitCode = result.code;
    else {
      const verified = await waitForStartedProcess();
      process.stdout.write(`${JSON.stringify(summarize(verified), null, 2)}\n`);
      if (verified.decision.action !== 'already_running') {
        process.stderr.write(
          'PM2 accepted the start request, but a single verified Ocha process was not observed. Check PM2 logs and runtime status.\n',
        );
        process.exitCode = 1;
      }
    }
  } catch (error) {
    process.stderr.write(`Supervisor start failed: ${error?.code || error?.name || 'Error'}\n`);
    process.exitCode = 1;
  }
}
