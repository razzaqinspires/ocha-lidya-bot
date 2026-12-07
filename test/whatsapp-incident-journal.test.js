import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  appendWhatsAppIncident,
  readRecentWhatsAppIncidents,
  WHATSAPP_INCIDENT_JOURNAL_ARCHIVES,
  WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES,
} from '../src/runtime/whatsapp-incident-journal.js';

test('incident journal stores only allow-listed operational fields', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-'));
  try {
    const result = await appendWhatsAppIncident(
      {
        event: 'connection_closed',
        statusCode: '405',
        generation: 4,
        reason: 'websocket_failure 628123456789 bearer-secret',
        errorName: 'Bearer-secret 628123456789',
        jid: '628123456789@s.whatsapp.net',
        message: 'private message',
        token: 'secret',
      },
      { root, now: () => 1_800_000_000_000 },
    );
    const line = JSON.parse(await fs.readFile(result.file, 'utf8'));
    assert.equal(line.event, 'connection_closed');
    assert.equal(line.statusCode, 405);
    assert.equal(line.generation, 4);
    assert.equal(line.reason, 'websocket');
    assert.equal(line.errorName, 'OtherError');
    assert.equal('jid' in line, false);
    assert.equal('message' in line, false);
    assert.equal('token' in line, false);
    assert.equal((await fs.stat(result.file)).mode & 0o777, 0o600);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('incident journal rejects unknown event types', async () => {
  await assert.rejects(
    appendWhatsAppIncident({ event: 'send_message', content: 'must-not-log' }),
    /Unsupported WhatsApp incident event/,
  );
});

test('incident journal rotates oversized active logs and retains bounded archives', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-rotate-'));
  const directory = path.join(root, 'data', 'operations');
  const active = path.join(directory, 'whatsapp-incidents.jsonl');
  try {
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(active, 'x'.repeat(WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES), { mode: 0o600 });
    await appendWhatsAppIncident({ event: 'connection_closed', statusCode: 503 }, { root });
    assert.ok((await fs.stat(`${active}.1`)).size >= WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES);
    assert.equal((await fs.readFile(active, 'utf8')).trim().length > 0, true);
    for (let i = 1; i <= WHATSAPP_INCIDENT_JOURNAL_ARCHIVES; i += 1) {
      await fs.writeFile(active, 'x'.repeat(WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES), { mode: 0o600 });
      await appendWhatsAppIncident({ event: 'connection_closed', statusCode: 503 }, { root });
    }
    await assert.rejects(fs.access(`${active}.${WHATSAPP_INCIDENT_JOURNAL_ARCHIVES + 1}`));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('incident journal rejects a symlink at the active journal path', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-symlink-'));
  const directory = path.join(root, 'data', 'operations');
  const outside = path.join(root, 'outside.jsonl');
  try {
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(outside, 'preserve');
    await fs.symlink(outside, path.join(directory, 'whatsapp-incidents.jsonl'));
    await assert.rejects(appendWhatsAppIncident({ event: 'connection_closed' }, { root }), /symlinks are rejected/);
    assert.equal(await fs.readFile(outside, 'utf8'), 'preserve');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('operator reader returns only the last bounded allow-listed incident fields', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-read-'));
  try {
    await appendWhatsAppIncident(
      { event: 'connection_closed', statusCode: 405, generation: 2, reason: 'revision_rejected' },
      { root },
    );
    const result = await readRecentWhatsAppIncidents({ root, limit: 1 });
    assert.equal(result.incidents.length, 1);
    assert.equal(result.incidents[0].event, 'connection_closed');
    assert.equal(result.incidents[0].statusCode, 405);
    assert.equal('id' in result.incidents[0], false);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('incident journal reader rejects a parent-directory symlink outside the app root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-parent-'));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-wa-journal-outside-'));
  try {
    await fs.mkdir(path.join(outside, 'operations'), { recursive: true });
    await fs.writeFile(
      path.join(outside, 'operations', 'whatsapp-incidents.jsonl'),
      '{"schemaVersion":1,"event":"connection_closed"}\n',
    );
    await fs.mkdir(path.join(root, 'data'), { recursive: true });
    await fs.symlink(path.join(outside, 'operations'), path.join(root, 'data', 'operations'), 'dir');
    await assert.rejects(readRecentWhatsAppIncidents({ root }), /escapes the application root/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  }
});
