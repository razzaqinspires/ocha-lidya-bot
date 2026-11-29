/**
 * Shared, secret-safe classification for optional GitHub synchronization.
 * This module never receives or logs the token itself.
 */
export function classifyGitAccessFailure(stderr, error = null) {
  if (error?.code === 'ETIMEDOUT') return 'github_remote_timeout';
  if (
    /invalid username or token|authentication failed|permission to .* denied|could not read username|http[^\n]*403|http[^\n]*401/i.test(
      String(stderr || ''),
    )
  ) {
    return 'github_pat_rejected';
  }
  return 'github_remote_unreachable';
}

export function isGitCredentialFailure(reason) {
  return reason === 'github_pat_missing' || reason === 'github_pat_rejected';
}

export function getGitSyncRetryDelayMs(failureCount, { baseMs = 15_000, maxMs = 5 * 60_000 } = {}) {
  const count = Math.max(1, Math.min(16, Math.trunc(Number(failureCount) || 1)));
  return Math.min(maxMs, baseMs * 2 ** Math.min(5, count - 1));
}
