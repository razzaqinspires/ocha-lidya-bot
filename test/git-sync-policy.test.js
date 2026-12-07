import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRunAutoGitSync,
  canScheduleAutoGitSync,
  lockAndDrainAutoGitServices,
  releaseAutoGitMaintenanceLock,
} from '../src/core/git-sync-policy.js';

const active = { stopped: false, suspended: false, maintenanceLocked: false, active: true, authBlocked: false };

test('normal auto-push may run and schedule when its lane is active', () => {
  assert.equal(canRunAutoGitSync(active), true);
  assert.equal(canScheduleAutoGitSync(active), true);
});

test('Owner Git maintenance lock blocks scheduled, automatic, manual and forced pushes', () => {
  const locked = { ...active, maintenanceLocked: true };
  assert.equal(canScheduleAutoGitSync(locked), false);
  assert.equal(canRunAutoGitSync(locked), false);
  assert.equal(canRunAutoGitSync(locked, { force: true }), false);
});

test('maintenance lock remains authoritative while source watcher pause is released', () => {
  const state = { ...active, suspended: false, maintenanceLocked: true };
  assert.equal(canScheduleAutoGitSync(state), false);
  assert.equal(canRunAutoGitSync(state, { force: true }), false);
});

test('after maintenance lock release the configured lane can resume without changing enabled state', () => {
  assert.equal(canScheduleAutoGitSync(active), true);
  assert.equal(canRunAutoGitSync(active), true);
  assert.equal(canRunAutoGitSync({ ...active, active: false }, { force: true }), true);
});

test('stopped, auth-blocked and source-suspended lanes retain their own restrictions', () => {
  assert.equal(canScheduleAutoGitSync({ ...active, stopped: true }), false);
  assert.equal(canRunAutoGitSync({ ...active, authBlocked: true }, { force: true }), false);
  assert.equal(canScheduleAutoGitSync({ ...active, suspended: true }), false);
  assert.equal(canRunAutoGitSync({ ...active, suspended: true }), false);
  assert.equal(canRunAutoGitSync({ ...active, suspended: true }, { force: true }), true);
});

test('dual-lane maintenance coordinator locks both services and drains before returning', async () => {
  const events = [];
  const services = Object.fromEntries(
    ['ocha', 'ac'].map(name => [
      name,
      {
        setMaintenanceLock(locked, reason, options) {
          events.push([name, 'lock', locked, reason, options]);
        },
        async waitForIdle(options) {
          events.push([name, 'drain', options.timeoutMs]);
          return { ok: true };
        },
      },
    ]),
  );
  const result = await lockAndDrainAutoGitServices(services, 'test pull', { timeoutMs: 1234 });
  assert.equal(result.ok, true);
  assert.deepEqual(
    events.map(event => event.slice(0, 3)),
    [
      ['ocha', 'lock', true],
      ['ac', 'lock', true],
      ['ocha', 'drain', 1234],
      ['ac', 'drain', 1234],
    ],
  );
  releaseAutoGitMaintenanceLock(services, 'pull complete', { sync: false });
  assert.deepEqual(
    events.slice(-2).map(event => [event[0], event[1], event[2], event[4]?.sync]),
    [
      ['ocha', 'lock', false, false],
      ['ac', 'lock', false, false],
    ],
  );
});

test('dual-lane maintenance coordinator rolls back both locks when a drain rejects', async () => {
  const events = [];
  const services = {
    ocha: {
      setMaintenanceLock(locked, reason, options) {
        events.push(['ocha', locked, options?.sync]);
      },
      async waitForIdle() {
        return { ok: true };
      },
    },
    ac: {
      setMaintenanceLock(locked, reason, options) {
        events.push(['ac', locked, options?.sync]);
      },
      async waitForIdle() {
        throw new Error('drain failed');
      },
    },
  };
  const result = await lockAndDrainAutoGitServices(services, 'test pull');
  assert.deepEqual(result, { ok: false, reason: 'auto_push_drain_failed' });
  assert.deepEqual(events, [
    ['ocha', true, undefined],
    ['ac', true, undefined],
    ['ocha', false, true],
    ['ac', false, true],
  ]);
});

test('dual-lane maintenance coordinator fails closed when lock setup throws and releases acquired lane', async () => {
  const events = [];
  const services = {
    ocha: {
      setMaintenanceLock(locked, reason, options) {
        events.push(['ocha', locked, options?.sync]);
      },
      async waitForIdle() {
        return { ok: true };
      },
    },
    ac: {
      setMaintenanceLock() {
        throw new Error('unexpected');
      },
      async waitForIdle() {
        return { ok: true };
      },
    },
  };
  const result = await lockAndDrainAutoGitServices(services, 'test pull');
  assert.deepEqual(result, { ok: false, reason: 'maintenance_lock_setup_failed' });
  assert.deepEqual(events, [
    ['ocha', true, undefined],
    ['ocha', false, true],
  ]);
});
