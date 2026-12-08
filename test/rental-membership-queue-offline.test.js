import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const databaseUrl = pathToFileURL(path.join(root, 'src/core/database.js')).href;
const repositoryUrl = pathToFileURL(path.join(root, 'src/core/repository.js')).href;
const actionsUrl = pathToFileURL(path.join(root, 'src/rental/dashboard-actions.js')).href;

test('offline membership maintenance reports the backlog and leaves queued actions untouched', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-rental-membership-offline-'));
  const program = `
    import assert from 'node:assert/strict';
    const { initializeDatabase } = await import(${JSON.stringify(databaseUrl)});
    const repository = await import(${JSON.stringify(repositoryUrl)});
    const { processRentalMembershipActions } = await import(${JSON.stringify(actionsUrl)});
    await initializeDatabase();
    const action = {
      id: 'MEM-OFFLINE-TEST',
      groupJid: '120363123456789012@g.us',
      actorJid: '6281234567890@s.whatsapp.net',
      targetJid: '6289876543210@s.whatsapp.net',
      action: 'promote', status: 'pending', requestedAt: new Date().toISOString(),
      startedAt: null, completedAt: null, result: null, error: null, schemaVersion: 1
    };
    await repository.putRecord('rental.membership-action', action.id, action, { source: 'test' });
    const result = await processRentalMembershipActions(() => null, {
      connectionStatus: { botStatus: 'INACTIVE', botActive: false, connectionState: 'close' }
    });
    const stored = await repository.getRecord('rental.membership-action', action.id);
    assert.equal(result.processed, 0);
    assert.equal(result.queuedAtStart, 1);
    assert.equal(result.pending, 1);
    assert.equal(result.skipped, 'whatsapp_inactive');
    assert.equal(stored.status, 'pending');
    assert.equal(stored.completedAt, null);
  `;
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
      cwd: temp,
      encoding: 'utf8',
      timeout: 20_000,
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});
