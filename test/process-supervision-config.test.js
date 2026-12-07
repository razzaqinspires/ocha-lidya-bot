import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ecosystem = require(path.join(ROOT, 'ecosystem.config.cjs'));

test('PM2 configuration runs exactly one fork-mode Ocha process without file watching', () => {
  assert.equal(Array.isArray(ecosystem.apps), true);
  assert.equal(ecosystem.apps.length, 1);
  const app = ecosystem.apps[0];
  assert.equal(app.name, 'ocha-lidya-bot');
  assert.equal(app.cwd, ROOT);
  assert.equal(app.script, './src/index.js');
  assert.equal(app.instances, 1);
  assert.equal(app.exec_mode, 'fork');
  assert.equal(app.watch, false);
  assert.equal(app.autorestart, true);
  assert.ok(Number(app.max_restarts) > 0);
  assert.ok(Number(app.kill_timeout) >= 10_000);
});

test('PM2 start helper verifies source before startOrReload and saves its process list', async () => {
  const script = await fs.readFile(path.join(ROOT, 'scripts/pm2-start.sh'), 'utf8');
  assert.match(script, /node --check src\/index\.js/);
  assert.match(script, /npm run wa:diagnose/);
  assert.match(script, /npm run private-runtime:verify/);
  assert.match(script, /pm2 startOrReload ecosystem\.config\.cjs --only ocha-lidya-bot --update-env/);
  assert.match(script, /pm2 save/);
});
