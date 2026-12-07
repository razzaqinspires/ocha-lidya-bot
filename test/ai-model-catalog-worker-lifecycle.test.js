import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { acquireProcessLock, isProcessIdentityVerifiedAlive, readProcessIdentity } from '../src/ai/process-lock.js';
import { evaluateModelCatalogWorkerStatus } from '../src/ai/model-catalog-worker-manager.js';
import { formatModelCatalogWorkerStatus } from '../src/ai/model-catalog-worker-status.js';

async function withTempLock(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-worker-lock-'));
  const lockPath = path.join(root, 'worker.lock');
  try {
    await run(lockPath, root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test('process lock grants one owner and releases only its own token', async () => {
  await withTempLock(async lockPath => {
    const first = await acquireProcessLock(lockPath, { owner: 'test-worker' });
    assert.ok(first);
    assert.equal(await first.isOwned(), true);
    const second = await acquireProcessLock(lockPath, { owner: 'duplicate-worker' });
    assert.equal(second, null);
    assert.equal(await first.release(), true);
    assert.equal(
      await fs.stat(lockPath).then(
        () => true,
        () => false,
      ),
      false,
    );
  });
});

test('process lock does not delete a replacement owner during release', async () => {
  await withTempLock(async lockPath => {
    const first = await acquireProcessLock(lockPath, { owner: 'original' });
    assert.ok(first);
    const replacementPath = `${lockPath}.replacement`;
    await fs.writeFile(replacementPath, JSON.stringify({ pid: process.pid, token: 'replacement-token' }));
    await fs.rename(replacementPath, lockPath);
    assert.equal(await first.release(), false);
    const current = JSON.parse(await fs.readFile(lockPath, 'utf8'));
    assert.equal(current.token, 'replacement-token');
  });
});

test('process lock reclaims a lock whose owner PID is no longer alive', async () => {
  await withTempLock(async lockPath => {
    await fs.writeFile(
      lockPath,
      JSON.stringify({
        schemaVersion: 1,
        pid: 2_000_000_000,
        token: 'dead-owner-token',
        owner: 'crashed-worker',
        startedAt: new Date(0).toISOString(),
        processIdentity: { pid: 2_000_000_000, startTicks: 1, commandHash: 'dead' },
      }),
    );
    const lock = await acquireProcessLock(lockPath, { owner: 'replacement-worker' });
    assert.ok(lock);
    assert.equal(await lock.isOwned(), true);
    await lock.release();
  });
});

test('legacy lock with a live PID is treated conservatively instead of being stolen', async () => {
  await withTempLock(async lockPath => {
    await fs.writeFile(lockPath, JSON.stringify({ pid: process.pid, startedAt: new Date(0).toISOString() }));
    const lock = await acquireProcessLock(lockPath, { owner: 'new-worker', staleAfterMs: 1 });
    assert.equal(lock, null);
  });
});

test('malformed lock is not reclaimed until its stale grace period has elapsed', async () => {
  await withTempLock(async (lockPath, root) => {
    await fs.writeFile(lockPath, '{partial');
    const recent = await acquireProcessLock(lockPath, { owner: 'new-worker', staleAfterMs: 60_000 });
    assert.equal(recent, null);
    const old = new Date(Date.now() - 120_000);
    await fs.utimes(lockPath, old, old);
    const recovered = await acquireProcessLock(lockPath, { owner: 'recovered-worker', staleAfterMs: 60_000 });
    assert.ok(recovered);
    assert.equal(await recovered.isOwned(), true);
    await recovered.release();
  });
});

test('process identity binds PID to Linux process start time and command fingerprint', async t => {
  const identity = await readProcessIdentity(process.pid);
  if (!identity) {
    t.skip('Linux /proc process identity is unavailable on this platform');
    return;
  }
  assert.equal(identity.pid, process.pid);
  assert.equal(Number.isSafeInteger(identity.startTicks), true);
  assert.equal(typeof identity.commandHash, 'string');
  assert.equal(await isProcessIdentityVerifiedAlive({ pid: process.pid, processIdentity: identity }), true);
  assert.equal(
    await isProcessIdentityVerifiedAlive({
      pid: process.pid,
      processIdentity: { ...identity, startTicks: identity.startTicks + 1 },
    }),
    false,
  );
});

test('concurrent contenders cannot both acquire an initially empty lock', async () => {
  await withTempLock(async lockPath => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) => acquireProcessLock(lockPath, { owner: `contender-${index}` })),
    );
    const winners = results.filter(Boolean);
    assert.equal(winners.length, 1);
    await winners[0].release();
  });
});

test('worker health requires HEALTHY lifecycle, verified process identity, and a fresh heartbeat', async () => {
  const identity = await readProcessIdentity(process.pid);
  if (!identity) return;
  const base = {
    pid: process.pid,
    processIdentity: identity,
    lifecycle: 'HEALTHY',
    healthy: true,
    schedulerActive: true,
    heartbeatAt: new Date().toISOString(),
  };
  const healthy = await evaluateModelCatalogWorkerStatus(base);
  assert.equal(healthy.healthy, true);

  const initializing = await evaluateModelCatalogWorkerStatus({ ...base, lifecycle: 'INITIALIZING', healthy: false });
  assert.equal(initializing.healthy, false);

  const stale = await evaluateModelCatalogWorkerStatus({
    ...base,
    heartbeatAt: new Date(Date.now() - 120_000).toISOString(),
  });
  assert.equal(stale.heartbeatFresh, false);
  assert.equal(stale.healthy, false);
  assert.equal(stale.effectiveLifecycle, 'STALE_HEARTBEAT');

  const reusedPid = await evaluateModelCatalogWorkerStatus({
    ...base,
    processIdentity: { ...identity, startTicks: identity.startTicks + 1 },
  });
  assert.equal(reusedPid.processAlive, false);
  assert.equal(reusedPid.healthy, false);
  assert.equal(reusedPid.effectiveLifecycle, 'STALE_PROCESS_GONE');
});

test('concurrent stale-lock recovery serializes reclaimers to one winner', async () => {
  await withTempLock(async lockPath => {
    await fs.writeFile(
      lockPath,
      JSON.stringify({
        schemaVersion: 1,
        pid: 2_000_000_000,
        token: 'dead-owner-token',
        owner: 'crashed-worker',
        startedAt: new Date(0).toISOString(),
        processIdentity: { pid: 2_000_000_000, startTicks: 1, commandHash: 'dead' },
      }),
    );
    const results = await Promise.all(
      Array.from({ length: 24 }, (_, index) => acquireProcessLock(lockPath, { owner: `recovery-contender-${index}` })),
    );
    const winners = results.filter(Boolean);
    assert.equal(winners.length, 1);
    await winners[0].release();
  });
});

test('an abandoned recovery guard fails closed instead of allowing concurrent reclaimers', async () => {
  await withTempLock(async lockPath => {
    await fs.writeFile(`${lockPath}.recovery`, JSON.stringify({ pid: 2_000_000_000, token: 'abandoned-recovery' }));
    const lock = await acquireProcessLock(lockPath, { owner: 'blocked-contender' });
    assert.equal(lock, null);
  });
});

test('separate Node processes contend for one worker lock without duplicate winners', async () => {
  await withTempLock(async lockPath => {
    const moduleUrl = pathToFileURL(path.resolve('src/ai/process-lock.js')).href;
    const source = `
      import { acquireProcessLock } from ${JSON.stringify(moduleUrl)};
      const lock = await acquireProcessLock(process.argv[1], { owner: 'cross-process-test' });
      if (!lock) { process.stdout.write('LOSER\\n'); process.exit(0); }
      process.stdout.write('WINNER\\n');
      await new Promise(resolve => setTimeout(resolve, 150));
      await lock.release();
    `;
    const children = Array.from({ length: 8 }, () =>
      spawn(process.execPath, ['--input-type=module', '-e', source, lockPath], { stdio: ['ignore', 'pipe', 'pipe'] }),
    );
    const outcomes = await Promise.all(
      children.map(
        child =>
          new Promise((resolve, reject) => {
            let output = '';
            let error = '';
            child.stdout.on('data', chunk => {
              output += chunk;
            });
            child.stderr.on('data', chunk => {
              error += chunk;
            });
            child.once('error', reject);
            child.once('close', code =>
              code === 0 ? resolve(output.trim()) : reject(new Error(error || `child exited ${code}`)),
            );
          }),
      ),
    );
    assert.equal(outcomes.filter(value => value === 'WINNER').length, 1, outcomes.join(','));
    assert.equal(outcomes.filter(value => value === 'LOSER').length, 7, outcomes.join(','));
  });
});

test('owner model status distinguishes a running but not healthy worker from a healthy one', () => {
  const initializing = formatModelCatalogWorkerStatus({
    workerActive: false,
    workerHealthy: false,
    workerProcessAlive: true,
    workerLifecycle: 'INITIALIZING',
    workerPid: 19914,
    workerHeartbeatAt: '2026-11-30T00:00:00.000Z',
  });
  assert.match(initializing, /DEGRADED \/ NOT HEALTHY/);
  assert.match(initializing, /INITIALIZING/);
  assert.match(initializing, /PID 19914/);

  const healthy = formatModelCatalogWorkerStatus({
    workerActive: true,
    workerHealthy: true,
    workerProcessAlive: true,
    workerLifecycle: 'HEALTHY',
    workerPid: 20001,
    workerHeartbeatAt: '2026-11-30T00:00:00.000Z',
  });
  assert.match(healthy, /HEALTHY/);
  assert.match(healthy, /PID 20001/);
});
