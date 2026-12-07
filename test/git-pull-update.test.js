import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createOchaGitPullService } from '../src/core/git-pull-update.js';

const REPOSITORY = 'razzaqinspires/ocha-lidya-whatsapp-bot';
const REMOTE = `https://github.com/${REPOSITORY}.git`;
const BEFORE = 'a'.repeat(40);
const AFTER = 'b'.repeat(40);

async function setup(
  t,
  {
    statusOutput = '',
    pullResult = { code: 0, stdout: 'Updating aaaaaaa..bbbbbbb\nFast-forward\n', stderr: '' },
    pauseResult = { ok: true },
    pullError = null,
    branch = 'main',
    remote = REMOTE,
    token = 'test-token-do-not-log',
    delayPull = null,
    sourceWatcherLockResult = { ok: true },
  } = {},
) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-git-pull-test-'));
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ version: '1.10.76' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const calls = [];
  let headReads = 0;
  const runtimeCalls = [];
  const sourceWatcherCalls = [];
  const runtime = {
    async pauseForRemoteUpdate(reason, options) {
      runtimeCalls.push(['pause', reason, options]);
      return pauseResult;
    },
    resumeAfterRemoteUpdate(reason, options) {
      runtimeCalls.push(['resume', reason, options]);
    },
    async getStatus() {
      return { ocha: { enabled: true, maintenanceLocked: false }, ac: { enabled: true, maintenanceLocked: false } };
    },
  };
  const runCommand = async (args, options = {}) => {
    calls.push({ args, options });
    const joined = args.join(' ');
    if (joined === 'rev-parse --show-toplevel') return { code: 0, stdout: root, stderr: '' };
    if (joined === 'branch --show-current') return { code: 0, stdout: `${branch}\n`, stderr: '' };
    if (joined === 'remote get-url origin') return { code: remote === null ? 2 : 0, stdout: remote || '', stderr: '' };
    if (joined === 'status --porcelain=v1 -z --untracked-files=all')
      return { code: 0, stdout: statusOutput, stderr: '' };
    if (joined === 'rev-parse HEAD') {
      headReads += 1;
      return { code: 0, stdout: `${headReads === 1 ? BEFORE : AFTER}\n`, stderr: '' };
    }
    if (joined.includes(' pull ')) {
      if (delayPull) await delayPull();
      if (pullError) throw pullError;
      return pullResult;
    }
    if (joined.startsWith('rev-list --count')) return { code: 0, stdout: '2\n', stderr: '' };
    if (joined.startsWith('diff --name-only')) return { code: 0, stdout: 'src/index.js\npackage.json\n', stderr: '' };
    if (joined === 'rev-parse --short=12 HEAD') return { code: 0, stdout: 'bbbbbbbbbbbb\n', stderr: '' };
    throw new Error(`Unexpected git command in test: ${joined}`);
  };
  const sourceWatcherLockProvider = async reason => {
    sourceWatcherCalls.push(['acquire', reason]);
    if (!sourceWatcherLockResult.ok) return sourceWatcherLockResult;
    return {
      ok: true,
      release() {
        sourceWatcherCalls.push(['release']);
        return true;
      },
    };
  };
  const askPassFactory = async () => {
    const file = path.join(root, 'temporary-askpass.sh');
    await fs.writeFile(file, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
    return { file, env: { GITHUB_PAT: token, GIT_ASKPASS: file } };
  };
  const service = createOchaGitPullService({
    root,
    tokenProvider: () => token,
    runtimeProvider: () => runtime,
    sourceWatcherLockProvider,
    runCommand,
    askPassFactory,
    drainTimeoutMs: 100,
  });
  return { root, calls, runtimeCalls, sourceWatcherCalls, runtime, service };
}

test('owner pull uses only canonical Ocha origin and an ff-only, no-autostash Git pull', async t => {
  const state = await setup(t);
  const result = await state.service.pull();
  assert.equal(result.ok, true);
  assert.equal(result.repository, REPOSITORY);
  assert.equal(result.branch, 'main');
  assert.equal(result.previousCommit, BEFORE.slice(0, 12));
  assert.equal(result.currentCommit, AFTER.slice(0, 12));
  assert.equal(result.commitCount, 2);
  assert.equal(result.changedFileCount, 2);
  assert.equal(result.version, '1.10.76');
  assert.equal(result.dependenciesChanged, true);

  const pullCall = state.calls.find(call => call.args.includes('pull'));
  assert.ok(pullCall);
  assert.ok(pullCall.args.includes('--ff-only'));
  assert.ok(pullCall.args.includes('--no-rebase'));
  assert.ok(pullCall.args.includes('--no-autostash'));
  assert.equal(pullCall.args.includes('--force'), false);
  assert.equal(pullCall.args.at(-2), 'origin');
  assert.equal(pullCall.args.at(-1), 'main');
  assert.deepEqual(
    state.runtimeCalls.map(call => call[0]),
    ['pause', 'resume'],
  );
  assert.equal(state.runtimeCalls[1][2].sync, false, 'downloaded remote source must not be queued for auto-push');
  assert.deepEqual(
    state.sourceWatcherCalls.map(call => call[0]),
    ['acquire', 'release'],
    'source watcher lock is held across Git pull',
  );
  await assert.rejects(fs.access(path.join(state.root, 'temporary-askpass.sh')));
});

test('dirty working tree aborts before network pull and restores normal auto-push scheduling', async t => {
  const state = await setup(t, { statusOutput: ' M src/local.js\0?? notes.txt\0' });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'dirty_worktree');
  assert.equal(result.dirtyPathCount, 2);
  assert.equal(
    state.calls.some(call => call.args.includes('pull')),
    false,
  );
  assert.equal(state.runtimeCalls.at(-1)[0], 'resume');
  assert.equal(state.runtimeCalls.at(-1)[2].sync, true);
});

test('non-fast-forward or authentication failure is reported safely and never disables auto-push permanently', async t => {
  const state = await setup(t, {
    pullResult: { code: 1, stdout: '', stderr: 'fatal: Not possible to fast-forward, aborting.' },
  });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'git_pull_non_fast_forward_or_local_conflict');
  assert.equal(state.runtimeCalls.at(-1)[2].sync, false, 'failed pull attempts must not trigger a new publish');

  const auth = await setup(t, {
    pullResult: { code: 1, stdout: '', stderr: 'fatal: Authentication failed for https://github.com/example/repo.git' },
  });
  const authResult = await auth.service.pull();
  assert.equal(authResult.reason, 'github_pat_rejected');
  assert.equal(
    auth.runtimeCalls.at(-1)[2].sync,
    false,
    'authentication failures after pull starts must not trigger a new publish',
  );
});

test('timed-out Git pull reports the observed checkout state without throwing', async t => {
  const state = await setup(t, {
    pullResult: { code: 124, stdout: '', stderr: 'timed out', timedOut: true },
  });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'github_remote_timeout');
  assert.equal(result.remoteUpdated, true);
  assert.equal(result.currentCommit, AFTER.slice(0, 12));
  assert.equal(result.workingTreeClean, true);
  assert.equal(state.runtimeCalls.at(-1)[0], 'resume');
  assert.equal(state.runtimeCalls.at(-1)[2].sync, false);
});

test('failed pull attempt releases the lock without scheduling a publication', async t => {
  const state = await setup(t, {
    pullResult: { code: 1, stdout: '', stderr: 'fatal: unable to access: connection timed out' },
  });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(state.runtimeCalls.at(-1)[0], 'resume');
  assert.equal(state.runtimeCalls.at(-1)[2].sync, false);
  assert.deepEqual(
    state.sourceWatcherCalls.map(call => call[0]),
    ['acquire', 'release'],
  );
});

test('pending transactional source batch aborts pull before Git runs', async t => {
  const state = await setup(t, {
    sourceWatcherLockResult: { ok: false, reason: 'source_update_batch_active', pendingFiles: 2 },
  });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'source_update_batch_active');
  assert.equal(
    state.calls.some(call => call.args.includes('pull')),
    false,
  );
  assert.equal(state.runtimeCalls.length, 0, 'source batch is checked before auto-push is locked');
  assert.deepEqual(
    state.sourceWatcherCalls.map(call => call[0]),
    ['acquire'],
  );
});

test('wrong branch and wrong remote are rejected before auto-push is paused', async t => {
  const wrongBranch = await setup(t, { branch: 'develop' });
  assert.equal((await wrongBranch.service.pull()).reason, 'ocha_branch_mismatch');
  assert.equal(wrongBranch.runtimeCalls.length, 0);

  const wrongRemote = await setup(t, { remote: 'git@github.com:razzaqinspires/ocha-lidya-whatsapp-bot.git' });
  assert.equal((await wrongRemote.service.pull()).reason, 'ocha_origin_mismatch');
  assert.equal(wrongRemote.runtimeCalls.length, 0);
});

test('concurrent owner pull requests are rejected while the first request holds the update lock', async t => {
  let releasePull;
  const gate = new Promise(resolve => {
    releasePull = resolve;
  });
  const state = await setup(t, { delayPull: () => gate });
  const first = state.service.pull();
  await new Promise(resolve => setImmediate(resolve));
  const second = await state.service.pull();
  assert.equal(second.reason, 'git_update_already_running');
  releasePull();
  assert.equal((await first).ok, true);
});

test('missing token and unavailable auto-push runtime fail closed without running Git pull', async t => {
  const missingToken = await setup(t, { token: '' });
  assert.equal((await missingToken.service.pull()).reason, 'github_pat_missing');
  assert.equal(
    missingToken.calls.some(call => call.args.includes('pull')),
    false,
  );

  const state = await setup(t);
  const noRuntime = createOchaGitPullService({
    root: state.root,
    tokenProvider: () => 'test-token',
    runtimeProvider: () => null,
    runCommand: async args => {
      if (args.join(' ') === 'rev-parse --show-toplevel') return { code: 0, stdout: state.root, stderr: '' };
      if (args.join(' ') === 'branch --show-current') return { code: 0, stdout: 'main', stderr: '' };
      if (args.join(' ') === 'remote get-url origin') return { code: 0, stdout: REMOTE, stderr: '' };
      throw new Error('Git pull must not run');
    },
  });
  assert.equal((await noRuntime.pull()).reason, 'auto_push_runtime_not_ready');
});

test('status is read-only and does not acquire the auto-push maintenance lock', async t => {
  const state = await setup(t);
  const status = await state.service.status();
  assert.equal(status.ok, true);
  assert.equal(status.clean, true);
  assert.equal(status.commit, 'bbbbbbbbbbbb');
  assert.equal(state.runtimeCalls.length, 0);
});

test('unknown Git process termination preserves the maintenance lock fail-closed', async t => {
  const error = new Error('termination not confirmed');
  error.code = 'EGITPROCESSUNKNOWN';
  error.processMayStillBeRunning = true;
  const state = await setup(t, { pullError: error });
  const result = await state.service.pull();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'git_pull_process_state_unknown');
  assert.equal(result.maintenanceLockRetained, true);
  assert.deepEqual(
    state.runtimeCalls.map(call => call[0]),
    ['pause'],
  );
  assert.deepEqual(
    state.sourceWatcherCalls.map(call => call[0]),
    ['acquire'],
    'source watcher must remain locked while Git process state is unknown',
  );
});
