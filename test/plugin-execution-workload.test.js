import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('successful plugin execution is tracked only after execution succeeds and user opts in', async () => {
  const original = process.cwd();
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-plugin-workload-'));
  process.chdir(temp);
  let tracker;
  try {
    const configModule = await import('../src/config.js');
    const executionModule = await import('../src/core/plugin-execution.js');
    tracker = await import('../src/core/menu-workload-tracker.js');
    await configModule.loadConfig();
    // This test exercises ordinary non-Owner plugin execution; request PUBLIC
    // explicitly because production defaults are now fail-closed SELF.
    await configModule.updateConfig(current => { current.mode = 'public'; }, { actor: 'test', reason: 'plugin execution test requires PUBLIC mode' });
    const config = configModule.getConfig();
    const sender = '6281000000000@s.whatsapp.net';
    const message = { sender, chat: sender, isGroup: false, reply: async () => ({ key: { id: 'fallback' } }) };
    const sock = {};

    const before = await tracker.getMenuAnalyticsSnapshot(sender);
    assert.equal(before.userEnabled, false);
    await tracker.setMenuAnalyticsPrivacy(sender, 'on');

    const success = await executionModule.executeRegisteredPlugin({
      sock,
      message,
      plugin: { name: 'profile', category: 'general', execute: async () => ({ ok: true }) },
      parsed: { command: 'profile', args: [], text: '', prefix: '.' },
      config,
      source: 'test'
    });
    assert.equal(success.allowed, true);
    assert.equal((await tracker.getMenuAnalyticsSnapshot(sender)).userCommandUses, 1);

    const failed = await executionModule.executeRegisteredPlugin({
      sock,
      message,
      plugin: { name: 'website', category: 'general', execute: async () => { throw new Error('expected test failure'); } },
      parsed: { command: 'website', args: [], text: '', prefix: '.' },
      config,
      source: 'test'
    });
    assert.equal(failed.allowed, false);
    assert.equal((await tracker.getMenuAnalyticsSnapshot(sender)).userCommandUses, 1, 'failed command execution must not affect recommendations');
  } finally {
    await tracker?.shutdownMenuRecommendationWorker().catch(() => {});
    process.chdir(original);
    await fs.rm(temp, { recursive: true, force: true });
  }
});
