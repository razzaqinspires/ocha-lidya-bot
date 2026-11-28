import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('menu workload tracker stores only pseudonymous command metadata and supports opt-out/reset', async () => {
  const original = process.cwd();
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-menu-workload-'));
  process.chdir(temp);
  let tracker;
  try {
    const url = pathToFileURL(path.join(root, 'src/core/menu-workload-tracker.js')).href;
    tracker = await import(`${url}?run=${Date.now()}`);
    const beforeOptIn = await tracker.getMenuAnalyticsSnapshot('6283193905842@s.whatsapp.net');
    assert.equal(beforeOptIn.userEnabled, false, 'personalized tracking must be opt-in by default');
    await tracker.setMenuAnalyticsPrivacy('6283193905842@s.whatsapp.net', 'on');
    await tracker.recordMenuView('6283193905842@s.whatsapp.net');
    await tracker.recordMenuCategoryOpen('6283193905842@s.whatsapp.net', 'games');
    await tracker.recordMenuCommandUsage({
      sender: '6283193905842@s.whatsapp.net',
      command: 'tictactoe',
      category: 'games',
    });
    await tracker.recordMenuCommandUsage({
      sender: '6281000000000@s.whatsapp.net',
      command: 'website',
      category: 'general',
    });

    const file = path.join(temp, 'data/private/menu-analytics.json');
    const key = path.join(temp, 'data/private/menu-analytics.key');
    const raw = await fs.readFile(file, 'utf8');
    assert.doesNotMatch(raw, /6283193905842|6281000000000/);
    assert.equal((await fs.stat(key)).mode & 0o777, 0o600);
    assert.equal((await fs.stat(path.join(temp, 'data/private'))).mode & 0o777, 0o700);

    const snapshot = await tracker.getMenuAnalyticsSnapshot('6283193905842@s.whatsapp.net');
    assert.equal(snapshot.userCommandUses, 1);
    assert.equal(snapshot.userMenuViews, 1);
    assert.equal(snapshot.categoryOpens.games, 1);
    assert.equal(snapshot.totalCommandUses, 1, 'commands from users who have not opted in must not be tracked');

    const ranked = await tracker.recommendMenuCommands({
      sender: '6283193905842@s.whatsapp.net',
      candidates: [
        { name: 'tictactoe', category: 'games' },
        { name: 'website', category: 'general' },
        { name: 'profile', category: 'general' },
      ],
      limit: 2,
    });
    assert.equal(ranked.length, 2);
    assert.ok(ranked.every(item => typeof item.score === 'number'));

    const optedOut = await tracker.setMenuAnalyticsPrivacy('6283193905842@s.whatsapp.net', 'off');
    assert.equal(optedOut.enabled, false);
    assert.equal(optedOut.retainedEvents, 0);
    await tracker.recordMenuCommandUsage({
      sender: '6283193905842@s.whatsapp.net',
      command: 'menu',
      category: 'general',
    });
    assert.equal((await tracker.getMenuAnalyticsSnapshot('6283193905842@s.whatsapp.net')).userCommandUses, 0);

    await tracker.setMenuAnalyticsPrivacy('6283193905842@s.whatsapp.net', 'on');
    await tracker.recordMenuCommandUsage({
      sender: '6283193905842@s.whatsapp.net',
      command: 'profile',
      category: 'general',
    });
    await tracker.setMenuAnalyticsPrivacy('6283193905842@s.whatsapp.net', 'reset');
    assert.equal((await tracker.getMenuAnalyticsSnapshot('6283193905842@s.whatsapp.net')).userCommandUses, 0);
  } finally {
    try {
      await tracker?.shutdownMenuRecommendationWorker();
    } catch {}
    process.chdir(original);
    await fs.rm(temp, { recursive: true, force: true });
  }
});
