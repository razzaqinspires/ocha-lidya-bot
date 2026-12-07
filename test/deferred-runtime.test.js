import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeferredRuntime } from '../src/runtime/deferred-runtime.js';

test('deferred runtime does not start until explicitly requested and forwards lifecycle calls', async () => {
  const calls = [];
  const deferred = createDeferredRuntime(async () => {
    calls.push('start');
    return {
      pause: reason => calls.push(`pause:${reason}`),
      resume: reason => calls.push(`resume:${reason}`),
      flush: async reason => {
        calls.push(`flush:${reason}`);
        return { ok: true };
      },
      close: async () => calls.push('close'),
    };
  });

  assert.deepEqual(deferred.status, { started: false, ready: false, paused: false, closed: false });
  deferred.pause('source batch');
  assert.deepEqual(calls, []);
  const service = await deferred.start();
  assert.ok(service);
  assert.deepEqual(calls, ['start', 'pause:source batch']);
  deferred.resume('source batch settled');
  assert.deepEqual(await deferred.flush('pre-restart'), { ok: true });
  assert.deepEqual(calls, ['start', 'pause:source batch', 'resume:source batch settled', 'flush:pre-restart']);
  await deferred.close();
  assert.equal(calls.at(-1), 'close');
  assert.deepEqual(deferred.status, { started: true, ready: false, paused: false, closed: true });
});

test('deferred runtime close before startup prevents optional service initialization', async () => {
  let started = false;
  const deferred = createDeferredRuntime(async () => {
    started = true;
    return {};
  });
  await deferred.close();
  assert.equal(await deferred.start(), null);
  assert.equal(started, false);
  assert.equal(deferred.status.closed, true);
});

test('deferred runtime keeps a single start promise when several callers race', async () => {
  let starts = 0;
  const deferred = createDeferredRuntime(async () => {
    starts += 1;
    await Promise.resolve();
    return { flush: async () => ({ ok: true }) };
  });
  const [left, right] = await Promise.all([deferred.start(), deferred.start()]);
  assert.equal(left, right);
  assert.equal(starts, 1);
});
