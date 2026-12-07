import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRuntimeSupervisor } from '../src/runtime/supervisor-policy.js';
import { isOchaEntrypoint, mayBeOchaEntrypoint } from '../src/runtime/process-inspection.js';

const activeLock = { state: 'active', pid: 4100 };
const onlineEntry = { name: 'ocha-lidya-bot', pid: 4100, status: 'online', instances: 1, execMode: 'fork' };
const matchingProcess = { pid: 4100, startTicks: 99 };

test('verified single PM2 process with matching runtime lock is already running', () => {
  assert.deepEqual(
    classifyRuntimeSupervisor({
      pm2Entries: [onlineEntry],
      hostProcesses: [matchingProcess],
      runtimeLock: activeLock,
    }),
    { action: 'already_running', reason: 'single_verified_pm2_instance', pid: 4100 },
  );
});

test('multiple PM2 entries are blocked', () => {
  assert.equal(
    classifyRuntimeSupervisor({
      pm2Entries: [onlineEntry, { ...onlineEntry, pid: 4101 }],
      hostProcesses: [],
      runtimeLock: { state: 'absent' },
    }).reason,
    'multiple_pm2_app_entries',
  );
});

test('multiple host instances are blocked even if PM2 is empty', () => {
  assert.equal(
    classifyRuntimeSupervisor({
      pm2Entries: [],
      hostProcesses: [matchingProcess, { pid: 4101 }],
      runtimeLock: { state: 'absent' },
    }).reason,
    'multiple_ocha_host_processes',
  );
});

test('unmanaged live process is never adopted or duplicated', () => {
  assert.equal(
    classifyRuntimeSupervisor({
      pm2Entries: [],
      hostProcesses: [matchingProcess],
      runtimeLock: { state: 'absent' },
    }).reason,
    'unmanaged_or_mismatched_ocha_process',
  );
});

test('unverifiable runtime lock fails closed', () => {
  assert.equal(classifyRuntimeSupervisor({ runtimeLock: { state: 'unknown' } }).reason, 'runtime_lock_unverifiable');
});

test('single stopped PM2 app can be started when no process or lock remains', () => {
  assert.deepEqual(
    classifyRuntimeSupervisor({
      pm2Entries: [{ ...onlineEntry, pid: 0, status: 'stopped' }],
      hostProcesses: [],
      runtimeLock: { state: 'absent' },
    }),
    { action: 'start_existing_app', reason: 'registered_pm2_app_stopped' },
  );
});

test('empty inventory can request one managed first start', () => {
  assert.deepEqual(classifyRuntimeSupervisor({ runtimeLock: { state: 'absent' } }), {
    action: 'start_new_app',
    reason: 'no_active_ocha_process',
  });
});

test('incomplete host scan cannot start a second WhatsApp socket', () => {
  assert.equal(classifyRuntimeSupervisor({ hostScanComplete: false }).reason, 'host_process_scan_incomplete');
});

test('process scanner prefilters unrelated processes before reading their working directory', () => {
  assert.equal(mayBeOchaEntrypoint(['node', '/usr/lib/node_modules/pm2/lib/Daemon.js']), false);
  assert.equal(mayBeOchaEntrypoint(['node', 'server.js']), false);
  assert.equal(mayBeOchaEntrypoint(['node', 'src/index.js']), true);
  assert.equal(mayBeOchaEntrypoint(['node', '/opt/ocha/src/index.js']), true);
});

test('process entrypoint check resolves relative and absolute command paths against the selected root', () => {
  const root = '/srv/ocha-lidya-bot';
  assert.equal(isOchaEntrypoint(['node', 'src/index.js'], root, root), true);
  assert.equal(isOchaEntrypoint(['node', '/srv/ocha-lidya-bot/src/index.js'], '/tmp', root), true);
  assert.equal(isOchaEntrypoint(['node', 'src/index.js'], '/srv/other-bot', root), false);
});
