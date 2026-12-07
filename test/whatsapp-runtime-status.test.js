import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readProcessIdentity } from '../src/ai/process-lock.js';
import { readWhatsAppRuntimeStatus, writeWhatsAppRuntimeStatus } from '../src/runtime/whatsapp-runtime-status.js';

async function withRoot(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-runtime-'));
  try {
    await run(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test('runtime status verifies live process identity and an OPEN native WebSocket', async () => {
  const identity = await readProcessIdentity(process.pid);
  if (!identity) return;
  await withRoot(async root => {
    await writeWhatsAppRuntimeStatus(
      {
        schemaVersion: 1,
        pid: process.pid,
        processIdentity: identity,
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        connectionState: 'open',
        socket: { isOpen: true, readyState: 1 },
        socketGeneration: 3,
      },
      { root },
    );
    const status = await readWhatsAppRuntimeStatus({ root });
    assert.equal(status.processAlive, true);
    assert.equal(status.heartbeatFresh, true);
    assert.equal(status.liveState, 'SOCKET_OPEN');
  });
});

test('runtime status rejects stale files that point at a dead or reused PID', async () => {
  await withRoot(async root => {
    await writeWhatsAppRuntimeStatus(
      {
        schemaVersion: 1,
        pid: 2_000_000_000,
        processIdentity: { pid: 2_000_000_000, startTicks: 1, commandHash: 'dead-process' },
        updatedAt: new Date().toISOString(),
        connectionState: 'open',
        socket: { isOpen: true, readyState: 1 },
      },
      { root },
    );
    const status = await readWhatsAppRuntimeStatus({ root });
    assert.equal(status.processAlive, false);
    assert.equal(status.liveState, 'PROCESS_STOPPED');
  });
});

test('runtime status distinguishes an old heartbeat from a live process', async () => {
  const identity = await readProcessIdentity(process.pid);
  if (!identity) return;
  await withRoot(async root => {
    await writeWhatsAppRuntimeStatus(
      {
        schemaVersion: 1,
        pid: process.pid,
        processIdentity: identity,
        updatedAt: new Date(Date.now() - 120_000).toISOString(),
        connectionState: 'open',
        socket: { isOpen: true, readyState: 1 },
      },
      { root },
    );
    const status = await readWhatsAppRuntimeStatus({ root });
    assert.equal(status.processAlive, true);
    assert.equal(status.heartbeatFresh, false);
    assert.equal(status.liveState, 'PROCESS_HEARTBEAT_STALE');
  });
});

test('runtime status shows an explicit owner-intervention state', async () => {
  const identity = await readProcessIdentity(process.pid);
  if (!identity) return;
  await withRoot(async root => {
    await writeWhatsAppRuntimeStatus(
      {
        schemaVersion: 1,
        pid: process.pid,
        processIdentity: identity,
        updatedAt: new Date().toISOString(),
        connectionState: 'closed',
        interventionRequired: { active: true, reason: 'whatsapp_disconnect_requires_owner_review:440' },
      },
      { root },
    );
    const status = await readWhatsAppRuntimeStatus({ root });
    assert.equal(status.liveState, 'INTERVENTION_REQUIRED');
    assert.equal(status.reason, 'whatsapp_disconnect_requires_owner_review:440');
  });
});
