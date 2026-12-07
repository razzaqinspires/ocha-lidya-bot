import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUARD = path.join(ROOT, 'scripts', 'nadi-parent-guard.py');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitUntil(predicate, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await delay(40);
  }
  return false;
}

async function processHasExited(pid) {
  try {
    const raw = await fs.readFile(`/proc/${pid}/stat`, 'utf8');
    const close = raw.lastIndexOf(')');
    const state = raw
      .slice(close + 1)
      .trim()
      .split(/\s+/)[0];
    return state === 'Z' || state === 'X';
  } catch (error) {
    if (error.code === 'ENOENT') return true;
    try {
      process.kill(pid, 0);
      return false;
    } catch (killError) {
      return killError.code === 'ESRCH';
    }
  }
}

test('local NADI wrapper arms Linux parent-death signal and exits when Ocha parent exits', async t => {
  if (process.platform !== 'linux') {
    t.skip('PR_SET_PDEATHSIG is Linux-specific');
    return;
  }
  const python = process.env.PYTHON_BIN || 'python3';
  const probe = spawn(python, ['--version'], { stdio: 'ignore' });
  const available = await new Promise(resolve => probe.once('close', code => resolve(code === 0)));
  if (!available) {
    t.skip('python3 is unavailable');
    return;
  }

  const parentSource = `
    import fs from 'node:fs/promises';
    import { spawn } from 'node:child_process';
    const raw = await fs.readFile('/proc/' + process.pid + '/stat', 'utf8');
    const close = raw.lastIndexOf(')');
    const fields = raw.slice(close + 1).trim().split(/\\s+/);
    const startTicks = Number(fields[19]);
    const child = spawn(${JSON.stringify(python)}, [${JSON.stringify(GUARD)}], {
      env: { ...process.env, OCHA_NADI_PARENT_PID: String(process.pid), OCHA_NADI_PARENT_START_TICKS: String(startTicks), OCHA_NADI_PARENT_GUARD_TEST: '1' },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    process.stdout.write('CHILD_PID:' + child.pid + '\\n');
    child.stdout.pipe(process.stdout);
    setInterval(() => {}, 1000);
  `;
  const parent = spawn(process.execPath, ['--input-type=module', '-e', parentSource], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let errors = '';
  let childPid = null;
  parent.stdout.setEncoding('utf8').on('data', chunk => {
    output += chunk;
  });
  parent.stderr.setEncoding('utf8').on('data', chunk => {
    errors += chunk;
  });
  try {
    const armed = await waitUntil(
      () =>
        output.includes('PARENT_GUARD_ARMED') ||
        output.includes('PARENT_GUARD_UNAVAILABLE') ||
        parent.exitCode !== null ||
        parent.signalCode !== null,
    );
    if (!armed || output.includes('PARENT_GUARD_UNAVAILABLE')) {
      t.skip(errors || 'Parent-death signal could not be armed on this host');
      return;
    }
    childPid = Number(output.match(/CHILD_PID:(\d+)/)?.[1]);
    assert.ok(Number.isSafeInteger(childPid) && childPid > 1, output);
    assert.match(output, /PARENT_GUARD_ARMED/);
    parent.kill('SIGTERM');
    await new Promise(resolve => parent.once('close', resolve));
    const exited = await waitUntil(() => processHasExited(childPid), 2_000);
    assert.equal(exited, true, 'NADI wrapper did not exit after its owning parent process terminated');
  } finally {
    if (parent.exitCode === null && parent.signalCode === null) parent.kill('SIGKILL');
    if (childPid && !(await processHasExited(childPid))) {
      try {
        process.kill(childPid, 'SIGKILL');
      } catch {}
    }
  }
});
