import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function loadIsolatedGuard(suffix) {
  const moduleUrl = `${pathToFileURL(path.resolve('src/core/whatsapp-traffic-guard.js')).href}?case=${suffix}`;
  return import(moduleUrl);
}

async function temporaryPaths() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-traffic-guard-'));
  return {
    directory,
    stateFilePath: path.join(directory, 'state.json'),
    auditFilePath: path.join(directory, 'traffic.jsonl'),
  };
}

const quietLogger = { warn() {}, error() {}, info() {} };

test('outbound wrapper applies per-chat limits and records source context without message content', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`chat-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({
        enabled: true,
        maxGlobalPerMinute: 20,
        maxPerChatPerMinute: 2,
        maxUnattributedPerMinute: 4,
        duplicateWindowMs: 0,
      }),
    });
    const sent = [];
    const sock = {
      sendMessage: async (jid, content) => {
        sent.push({ jid, content });
        return { key: { id: `msg-${sent.length}` } };
      },
    };
    await guard.wrapWhatsAppSocket(sock);
    await guard.runWithOutboundContext({ kind: 'inbound', source: 'unit-test', inbound: true }, async () => {
      await sock.sendMessage('123@g.us', { text: 'first' });
      await sock.sendMessage('123@g.us', { text: 'second' });
      const blocked = await sock.sendMessage('123@g.us', { text: 'third' });
      assert.equal(blocked, null);
    });
    assert.equal(sent.length, 2);
    const snapshot = guard.getWhatsAppTrafficSnapshot();
    assert.equal(snapshot.outbound.sent, 2);
    assert.equal(snapshot.outbound.suppressed, 1);
    await guard.flushWhatsAppTrafficAudit();
    const audit = await fs.readFile(paths.auditFilePath, 'utf8');
    assert.match(audit, /outbound_sent/);
    assert.doesNotMatch(audit, /first|second|third|123@g\.us/);
    assert.match(audit, /payloadRef/);
    assert.doesNotMatch(audit, /payloadHash/);
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('unattributed background bursts are bounded and identical payloads are deduplicated', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`unattributed-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({
        enabled: true,
        maxGlobalPerMinute: 20,
        maxPerChatPerMinute: 20,
        maxUnattributedPerMinute: 1,
        duplicateWindowMs: 30_000,
      }),
    });
    const sent = [];
    const sock = {
      sendMessage: async (jid, content) => {
        sent.push(content);
        return { key: { id: `msg-${sent.length}` } };
      },
    };
    await guard.wrapWhatsAppSocket(sock);
    await sock.sendMessage('111@s.whatsapp.net', { text: 'background one' });
    const unknownBlocked = await sock.sendMessage('222@s.whatsapp.net', { text: 'background two' });
    assert.equal(unknownBlocked, null);

    await guard.runWithOutboundContext({ kind: 'inbound', source: 'duplicate-test', inbound: true }, async () => {
      await sock.sendMessage('333@s.whatsapp.net', { text: 'same response' });
      const duplicate = await sock.sendMessage('333@s.whatsapp.net', { text: 'same response' });
      assert.equal(duplicate, null);
    });
    assert.equal(sent.length, 2);
    const codes = guard.getWhatsAppTrafficSnapshot().alerts.map(item => item.code);
    assert.ok(codes.includes('unattributed_background_burst'));
    assert.ok(codes.includes('duplicate_payload'));
    await guard.flushWhatsAppTrafficAudit();
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('HTTP 429 opens a persisted circuit that remains closed to sends after process reload', async () => {
  const paths = await temporaryPaths();
  try {
    const first = await loadIsolatedGuard(`circuit-a-${Date.now()}`);
    await first.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({
        enabled: true,
        autoPauseOnRateLimit: true,
        rateLimitCooldownMs: 900_000,
        duplicateWindowMs: 0,
      }),
    });
    const failing = {
      sendMessage: async () => {
        const error = new Error('Too many requests');
        error.statusCode = 429;
        throw error;
      },
    };
    await first.wrapWhatsAppSocket(failing);
    await assert.rejects(
      () =>
        first.runWithOutboundContext({ kind: 'inbound', source: '429-test', inbound: true }, () =>
          failing.sendMessage('444@s.whatsapp.net', { text: 'test' }),
        ),
      /Too many requests/,
    );
    await first.flushWhatsAppTrafficAudit();

    const second = await loadIsolatedGuard(`circuit-b-${Date.now()}`);
    await second.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({
        enabled: true,
        autoPauseOnRateLimit: true,
        rateLimitCooldownMs: 900_000,
        duplicateWindowMs: 0,
      }),
    });
    const delivered = [];
    const healthy = {
      sendMessage: async (...args) => {
        delivered.push(args);
        return { key: { id: 'should-not-send' } };
      },
    };
    await second.wrapWhatsAppSocket(healthy);
    const blocked = await second.runWithOutboundContext(
      { kind: 'inbound', source: 'after-restart', inbound: true },
      () => healthy.sendMessage('444@s.whatsapp.net', { text: 'still paused' }),
    );
    assert.equal(blocked, null);
    assert.equal(delivered.length, 0);
    const pausedSnapshot = second.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(pausedSnapshot.circuitOpen, true);
    assert.equal(pausedSnapshot.pauseKind, 'rate_limit');
    assert.equal(pausedSnapshot.lastPauseStatusCode, 429);
    await second.flushWhatsAppTrafficAudit();
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('manual pause persists and can be explicitly resumed; background tasks are observable', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`manual-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({ enabled: true, duplicateWindowMs: 0 }),
    });
    await guard.pauseWhatsAppOutbound('test pause');
    assert.equal(guard.getWhatsAppTrafficSnapshot().outbound.manuallyPaused, true);
    await guard.resumeWhatsAppOutbound();
    assert.equal(guard.getWhatsAppTrafficSnapshot().outbound.manuallyPaused, false);

    await guard.runMonitoredBackgroundTask('unit-task', async () => 'ok');
    await assert.rejects(
      () =>
        guard.runMonitoredBackgroundTask('failing-task', async () => {
          throw Object.assign(new Error('x'), { code: 'TEST_FAIL' });
        }),
      /x/,
    );
    const tasks = guard.getWhatsAppTrafficSnapshot().backgroundTasks;
    assert.equal(tasks.find(item => item.name === 'unit-task').completed, 1);
    assert.equal(tasks.find(item => item.name === 'failing-task').failed, 1);
    await guard.flushWhatsAppTrafficAudit();
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('sendMessage delegating to relayMessage is authorized and counted exactly once', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`nested-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({
        enabled: true,
        maxGlobalPerMinute: 20,
        maxPerChatPerMinute: 5,
        maxUnattributedPerMinute: 4,
        duplicateWindowMs: 30_000,
      }),
    });
    const sent = [];
    const sock = {
      async sendMessage(jid, content) {
        return this.relayMessage(jid, content);
      },
      async relayMessage(jid, message) {
        sent.push({ jid, message });
        return `message-${sent.length}`;
      },
    };
    await guard.wrapWhatsAppSocket(sock);
    await guard.runWithOutboundContext(
      { kind: 'inbound', source: 'nested-transport-test', inbound: true },
      async () => {
        await sock.sendMessage('555@s.whatsapp.net', { text: 'one logical message' });
      },
    );
    assert.equal(sent.length, 1);
    assert.equal(guard.getWhatsAppTrafficSnapshot().outbound.attemptedLastMinute, 1);
    assert.equal(guard.getWhatsAppTrafficSnapshot().outbound.sent, 1);
    await guard.flushWhatsAppTrafficAudit();
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('fetch observer attributes external calls to the active task and persists threshold alerts', async () => {
  const paths = await temporaryPaths();
  const originalFetch = globalThis.fetch;
  try {
    const guard = await loadIsolatedGuard(`fetch-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({ enabled: true, fetchWarnPerHostPerMinute: 5, fetchWarnGlobalPerMinute: 20 }),
    });
    globalThis.fetch = async () => ({ status: 200, ok: true });
    assert.equal(guard.installFetchObserver(), true);
    await guard.runWithOutboundContext({ kind: 'background', source: 'unit-fetch-worker' }, async () => {
      for (let index = 0; index < 5; index += 1)
        await globalThis.fetch('https://api.example.test/v1/models?token=never-log-this');
    });
    const snapshot = guard.getWhatsAppTrafficSnapshot();
    assert.equal(snapshot.fetch.totalLastMinute, 5);
    assert.deepEqual(snapshot.fetch.sources, [{ source: 'unit-fetch-worker', count: 5 }]);
    assert.ok(snapshot.alerts.some(item => item.code === 'fetch_host_volume_threshold'));
    await guard.flushWhatsAppTrafficAudit();
    const audit = await guard.readRecentWhatsAppTrafficAudit({ limit: 10 });
    assert.ok(audit.some(item => item.code === 'fetch_host_volume_threshold'));
    assert.doesNotMatch(await fs.readFile(paths.auditFilePath, 'utf8'), /never-log-this/);
  } finally {
    globalThis.fetch = originalFetch;
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('HTTP 403 fail-closes outbound until explicit owner resume', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`forbidden-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({ enabled: true, autoPauseOnRateLimit: true, duplicateWindowMs: 0 }),
    });
    const sock = {
      sendMessage: async () => {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
      },
    };
    await guard.wrapWhatsAppSocket(sock);
    await assert.rejects(
      () =>
        guard.runWithOutboundContext({ kind: 'inbound', source: '403-test', inbound: true }, () =>
          sock.sendMessage('666@s.whatsapp.net', { text: 'test' }),
        ),
      /Forbidden/,
    );
    const deniedSnapshot = guard.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(deniedSnapshot.manuallyPaused, true);
    assert.equal(deniedSnapshot.pauseKind, 'access_denied');
    assert.equal(deniedSnapshot.lastPauseStatusCode, 403);
    assert.equal(deniedSnapshot.lastPauseSource, '403-test');
    const blocked = await guard.runWithOutboundContext({ kind: 'inbound', source: 'after-403', inbound: true }, () =>
      sock.sendMessage('666@s.whatsapp.net', { text: 'blocked until review' }),
    );
    assert.equal(blocked, null);
    await guard.resumeWhatsAppOutbound();
    assert.equal(guard.getWhatsAppTrafficSnapshot().outbound.manuallyPaused, false);
    await guard.flushWhatsAppTrafficAudit();
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('pause source, reason, status code and transition history persist across owner resume', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`pause-diagnostics-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      getPolicy: () => ({ enabled: true, duplicateWindowMs: 0 }),
    });
    await guard.pauseWhatsAppOutbound('WhatsApp connection rejected/replaced (440); owner review required', {
      kind: 'connection_rejected',
      source: 'connection.update',
      statusCode: 440,
    });

    const paused = guard.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(paused.manuallyPaused, true);
    assert.equal(paused.pauseKind, 'connection_rejected');
    assert.equal(paused.lastPauseKind, 'connection_rejected');
    assert.equal(paused.lastPauseSource, 'connection.update');
    assert.equal(paused.lastPauseStatusCode, 440);
    assert.ok(paused.lastPauseAt);

    const persisted = JSON.parse(await fs.readFile(paths.stateFilePath, 'utf8'));
    assert.equal(persisted.pauseKind, 'connection_rejected');
    assert.equal(persisted.lastPauseStatusCode, 440);

    await guard.resumeWhatsAppOutbound({ source: 'command:guard' });
    const resumed = guard.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(resumed.manuallyPaused, false);
    assert.equal(resumed.pauseKind, null);
    assert.equal(resumed.lastPauseKind, 'connection_rejected');
    assert.equal(resumed.lastPauseStatusCode, 440);
    assert.equal(resumed.lastTransition, 'resumed');

    await guard.flushWhatsAppTrafficAudit();
    const history = await guard.readRecentWhatsAppTrafficAudit({ limit: 20, sinceMs: 24 * 60 * 60_000 });
    const pauseEvent = history.find(item => item.code === 'manual_outbound_pause');
    const resumeEvent = history.find(item => item.event === 'outbound_resumed');
    assert.equal(pauseEvent.pauseKind, 'connection_rejected');
    assert.equal(pauseEvent.reason, 'WhatsApp connection rejected/replaced (440); owner review required');
    assert.equal(pauseEvent.statusCode, 440);
    assert.equal(resumeEvent.pauseKind, 'connection_rejected');
    assert.equal(resumeEvent.source, 'command:guard');
    assert.equal(JSON.stringify(history).includes('chatRef'), false);
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('legacy persisted pause state remains readable and is classified as unknown', async () => {
  const paths = await temporaryPaths();
  try {
    await fs.writeFile(
      paths.stateFilePath,
      JSON.stringify({
        manualPaused: true,
        pauseUntil: 0,
        pauseReason: 'legacy pause reason',
        updatedAt: '2026-12-04T12:00:00.000Z',
      }),
    );
    const guard = await loadIsolatedGuard(`legacy-pause-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({ logger: quietLogger, ...paths, getPolicy: () => ({ enabled: true }) });
    const snapshot = guard.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(snapshot.manuallyPaused, true);
    assert.equal(snapshot.pauseReason, 'legacy pause reason');
    assert.equal(snapshot.pauseKind, 'legacy_unknown');
    assert.equal(snapshot.lastPauseKind, 'legacy_unknown');
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('expired rate-limit circuit records an automatic resume transition', async () => {
  const paths = await temporaryPaths();
  try {
    await fs.writeFile(
      paths.stateFilePath,
      JSON.stringify({
        manualPaused: false,
        pauseUntil: Date.now() - 1,
        pauseReason: 'expired test cooldown',
        pauseKind: 'rate_limit',
        pausedAt: '2026-12-04T12:00:00.000Z',
        lastPauseReason: 'expired test cooldown',
        lastPauseKind: 'rate_limit',
        lastPauseAt: '2026-12-04T12:00:00.000Z',
        updatedAt: '2026-12-04T12:00:00.000Z',
      }),
    );
    const guard = await loadIsolatedGuard(`auto-resume-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({ logger: quietLogger, ...paths, getPolicy: () => ({ enabled: true }) });
    const snapshot = guard.getWhatsAppTrafficSnapshot().outbound;
    assert.equal(snapshot.circuitOpen, false);
    assert.equal(snapshot.pauseKind, null);
    assert.equal(snapshot.lastPauseKind, 'rate_limit');
    assert.equal(snapshot.lastTransition, 'auto_resumed');
    await guard.flushWhatsAppTrafficAudit();
    const history = await guard.readRecentWhatsAppTrafficAudit({ limit: 20, sinceMs: 24 * 60 * 60_000 });
    assert.ok(history.some(item => item.event === 'outbound_auto_resumed' && item.pauseKind === 'rate_limit'));
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('concurrent pause and resume transitions persist ordered atomic snapshots', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`concurrent-state-${Date.now()}`);
    await guard.initializeWhatsAppTrafficGuard({ logger: quietLogger, ...paths, getPolicy: () => ({ enabled: true }) });

    const operations = Array.from({ length: 40 }, (_, index) =>
      index % 2 === 0
        ? guard.pauseWhatsAppOutbound(`parallel pause ${index}`, { kind: 'owner_manual', source: `parallel:${index}` })
        : guard.resumeWhatsAppOutbound({ source: `parallel:${index}` }),
    );
    const results = await Promise.allSettled(operations);
    assert.ok(results.every(result => result.status === 'fulfilled'));

    const persisted = JSON.parse(await fs.readFile(paths.stateFilePath, 'utf8'));
    assert.equal(persisted.manualPaused, false);
    assert.equal(persisted.pauseKind, null);
    assert.equal(persisted.lastPauseKind, 'owner_manual');
    assert.equal(persisted.lastPauseSource, 'parallel:38');
    assert.equal(persisted.lastTransition, 'resumed');
    assert.ok(persisted.updatedAt);
    assert.equal((await fs.stat(paths.stateFilePath)).mode & 0o777, 0o600);
    assert.equal((await fs.stat(paths.directory)).mode & 0o777, 0o700);

    const leftovers = (await fs.readdir(paths.directory)).filter(name => name.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});

test('state persistence queue recovers after a failed atomic rename', async () => {
  const paths = await temporaryPaths();
  try {
    const guard = await loadIsolatedGuard(`persist-recovery-${Date.now()}`);
    const invalidTarget = path.join(paths.directory, 'blocked-target');
    await fs.mkdir(invalidTarget);
    await guard.initializeWhatsAppTrafficGuard({
      logger: quietLogger,
      ...paths,
      stateFilePath: invalidTarget,
      getPolicy: () => ({ enabled: true }),
    });

    await assert.rejects(() =>
      guard.pauseWhatsAppOutbound('test persistence failure', { kind: 'owner_manual', source: 'test:failure' }),
    );
    assert.deepEqual(
      (await fs.readdir(paths.directory)).filter(name => name.includes('.tmp')),
      [],
    );

    await guard.initializeWhatsAppTrafficGuard({ stateFilePath: path.join(paths.directory, 'recovered-state.json') });
    await guard.resumeWhatsAppOutbound({ source: 'test:queue-recovery' });
    const recovered = JSON.parse(await fs.readFile(path.join(paths.directory, 'recovered-state.json'), 'utf8'));
    assert.equal(recovered.manualPaused, false);
    assert.equal(recovered.lastTransition, 'resumed');
  } finally {
    await fs.rm(paths.directory, { recursive: true, force: true });
  }
});
