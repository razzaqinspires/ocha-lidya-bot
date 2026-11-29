import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGitAccessFailure,
  getGitSyncRetryDelayMs,
  isGitCredentialFailure,
} from '../src/core/git-auth-policy.js';

test('classifies rejected GitHub credentials without exposing credential content', () => {
  assert.equal(
    classifyGitAccessFailure('remote: Invalid username or token.\nfatal: Authentication failed'),
    'github_pat_rejected',
  );
  assert.equal(classifyGitAccessFailure('remote: HTTP 403 Forbidden'), 'github_pat_rejected');
  assert.equal(isGitCredentialFailure('github_pat_missing'), true);
  assert.equal(isGitCredentialFailure('github_pat_rejected'), true);
  assert.equal(isGitCredentialFailure('github_remote_unreachable'), false);
});

test('classifies GitHub network failures separately from authentication failures', () => {
  assert.equal(classifyGitAccessFailure('Could not resolve host: github.com'), 'github_remote_unreachable');
  assert.equal(
    classifyGitAccessFailure('', Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })),
    'github_remote_timeout',
  );
});

test('Git retry backoff is exponential and bounded', () => {
  assert.equal(getGitSyncRetryDelayMs(1), 15_000);
  assert.equal(getGitSyncRetryDelayMs(2), 30_000);
  assert.equal(getGitSyncRetryDelayMs(3), 60_000);
  assert.equal(getGitSyncRetryDelayMs(20), 300_000);
});

test('Ocha Git watcher handles private .env rotation before private-publication exclusion', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../src/core/auto-git-sync.js', import.meta.url), 'utf8');
  const handler = source.indexOf("if (relative === '.env')");
  const privateExclusion = source.indexOf('if (isPrivatePublicationPath(relative)) return;', handler);
  assert.ok(handler >= 0);
  assert.ok(privateExclusion > handler);
});
