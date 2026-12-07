import test from 'node:test';
import assert from 'node:assert/strict';
import { launchBackgroundStartupTasks } from '../src/runtime/background-startup.js';

function createLogger() {
  const entries = [];
  return {
    entries,
    info(fields, message) {
      entries.push({ level: 'info', fields, message });
    },
    warn(fields, message) {
      entries.push({ level: 'warn', fields, message });
    },
  };
}

test('background startup launcher returns without waiting for optional services', async () => {
  const logger = createLogger();
  let release;
  let started = false;
  const tasks = launchBackgroundStartupTasks(
    [
      {
        name: 'slow optional service',
        run: () => {
          started = true;
          return new Promise(resolve => {
            release = resolve;
          });
        },
      },
    ],
    { logger },
  );

  assert.equal(tasks.length, 1);
  assert.equal(started, false, 'task is deferred to a microtask, not run inline');
  await Promise.resolve();
  assert.equal(started, true);

  release({ active: true });
  const result = await tasks[0].promise;
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.result, { active: true });
  assert.equal(
    logger.entries.some(entry => entry.level === 'info'),
    true,
  );
});

test('one optional startup failure does not prevent sibling tasks', async () => {
  const logger = createLogger();
  let siblingStarted = false;
  const tasks = launchBackgroundStartupTasks(
    [
      {
        name: 'unavailable service',
        run: async () => {
          throw Object.assign(new Error('offline'), { code: 'EHOSTUNREACH' });
        },
      },
      {
        name: 'healthy service',
        run: async () => {
          siblingStarted = true;
          return 'ready';
        },
      },
    ],
    { logger },
  );

  const results = await Promise.all(tasks.map(task => task.promise));
  assert.equal(results[0].status, 'failed');
  assert.equal(results[0].errorCode, 'EHOSTUNREACH');
  assert.equal(results[1].status, 'ready');
  assert.equal(siblingStarted, true);
  assert.equal(
    logger.entries.some(entry => entry.level === 'warn' && entry.fields.task === 'unavailable service'),
    true,
  );
});

test('invalid background task descriptors fail as isolated task results', async () => {
  const logger = createLogger();
  const [task] = launchBackgroundStartupTasks([{}], { logger });
  const result = await task.promise;
  assert.equal(result.status, 'failed');
  assert.equal(result.errorName, 'TypeError');
});

test('background startup logger never emits arbitrary error messages that may contain secrets', async () => {
  const logger = createLogger();
  const tasks = launchBackgroundStartupTasks(
    [
      {
        name: 'private provider probe',
        run: async () => {
          throw new Error('token=DO_NOT_LOG_THIS_VALUE');
        },
      },
    ],
    { logger },
  );
  const result = await tasks[0].promise;
  assert.equal(result.status, 'failed');
  assert.doesNotMatch(JSON.stringify(logger.entries), /DO_NOT_LOG_THIS_VALUE/);
  assert.equal(
    logger.entries.some(entry => entry.level === 'warn' && entry.fields.errorName === 'Error'),
    true,
  );
});
