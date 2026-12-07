import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OCHA_CANONICAL_REMOTE,
  compareStableVersions,
  dependencyContractChanged,
  evaluateUpdateGate,
  normalizeCanonicalRemote,
} from '../src/runtime/update-policy.js';

const eligible = {
  branch: 'main',
  origin: OCHA_CANONICAL_REMOTE,
  worktreeClean: true,
  runtimeStopped: true,
  pm2Stopped: true,
  currentVersion: '1.10.77',
  remoteVersion: '1.10.80',
  fastForward: true,
  dependencyContractChanged: false,
  updateLockAvailable: true,
};

test('canonical repository accepts only the exact HTTPS origin', () => {
  assert.equal(
    normalizeCanonicalRemote('https://github.com/razzaqinspires/ocha-lidya-whatsapp-bot.git'),
    OCHA_CANONICAL_REMOTE,
  );
  assert.equal(
    normalizeCanonicalRemote('https://github.com/razzaqinspires/ocha-lidya-whatsapp-bot'),
    OCHA_CANONICAL_REMOTE,
  );
  assert.equal(normalizeCanonicalRemote('git@github.com:razzaqinspires/ocha-lidya-whatsapp-bot.git'), null);
  assert.equal(
    normalizeCanonicalRemote('https://user:token@github.com/razzaqinspires/ocha-lidya-whatsapp-bot.git'),
    null,
  );
  assert.equal(normalizeCanonicalRemote('https://github.com/other/repo.git'), null);
});

test('stable semantic versions compare by numeric components and prerelease', () => {
  assert.equal(compareStableVersions('1.10.80', '1.10.77'), 1);
  assert.equal(compareStableVersions('1.10.7', '1.10.70'), -1);
  assert.equal(compareStableVersions('1.10.80-rc.1', '1.10.80'), -1);
  assert.equal(compareStableVersions('not-a-version', '1.0.0'), null);
});

test('dependency contract changes require manual review', () => {
  assert.equal(dependencyContractChanged({ dependencies: { a: '1' } }, { dependencies: { a: '2' } }), true);
  assert.equal(dependencyContractChanged({ dependencies: { a: '1' } }, { dependencies: { a: '1' } }), false);
});

test('valid fast-forward release passes the complete update gate', () => {
  assert.deepEqual(evaluateUpdateGate(eligible), { ok: true, reason: 'update_preflight_passed' });
});

test('older upstream source is rejected to prevent downgrade', () => {
  assert.equal(evaluateUpdateGate({ ...eligible, remoteVersion: '1.10.61' }).reason, 'remote_version_not_newer');
});

test('running runtime and PM2 are both update blockers', () => {
  assert.equal(evaluateUpdateGate({ ...eligible, runtimeStopped: false }).reason, 'ocha_runtime_not_stopped');
  assert.equal(evaluateUpdateGate({ ...eligible, pm2Stopped: false }).reason, 'pm2_instance_not_stopped');
});

test('dirty, divergent, alternate-branch and dependency updates are rejected', () => {
  assert.equal(evaluateUpdateGate({ ...eligible, worktreeClean: false }).reason, 'worktree_not_clean');
  assert.equal(evaluateUpdateGate({ ...eligible, fastForward: false }).reason, 'update_not_fast_forward');
  assert.equal(evaluateUpdateGate({ ...eligible, branch: 'dev' }).reason, 'branch_not_canonical');
  assert.equal(
    evaluateUpdateGate({ ...eligible, dependencyContractChanged: true }).reason,
    'dependency_contract_change_requires_manual_review',
  );
});

test('concurrent update lease is rejected', () => {
  assert.equal(evaluateUpdateGate({ ...eligible, updateLockAvailable: false }).reason, 'update_already_running');
});
