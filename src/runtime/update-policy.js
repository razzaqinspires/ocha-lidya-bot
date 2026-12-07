export const OCHA_CANONICAL_REMOTE = 'https://github.com/razzaqinspires/ocha-lidya-whatsapp-bot.git';
export const OCHA_CANONICAL_BRANCH = 'main';

export function normalizeCanonicalRemote(value) {
  const raw = String(value || '').trim();
  if (!raw || /[\s\0]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:' ||
      url.hostname.toLowerCase() !== 'github.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return null;
    const pathname = url.pathname
      .replace(/\/$/, '')
      .replace(/\.git$/i, '')
      .toLowerCase();
    return pathname === '/razzaqinspires/ocha-lidya-whatsapp-bot' ? OCHA_CANONICAL_REMOTE : null;
  } catch {
    return null;
  }
}

export function parseStableVersion(value) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/.exec(String(value || ''));
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease: match[4] || '' };
}

export function compareStableVersions(left, right) {
  const a = parseStableVersion(left);
  const b = parseStableVersion(right);
  if (!a || !b) return null;
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] > b[key]) return 1;
    if (a[key] < b[key]) return -1;
  }
  if (!a.prerelease && b.prerelease) return 1;
  if (a.prerelease && !b.prerelease) return -1;
  if (a.prerelease === b.prerelease) return 0;
  return a.prerelease > b.prerelease ? 1 : -1;
}

export function dependencyContractChanged(localPackage, remotePackage) {
  const keys = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides', 'engines'];
  return keys.some(key => JSON.stringify(localPackage?.[key] || {}) !== JSON.stringify(remotePackage?.[key] || {}));
}

export function evaluateUpdateGate({
  branch,
  origin,
  worktreeClean,
  runtimeStopped,
  pm2Stopped,
  currentVersion,
  remoteVersion,
  fastForward,
  dependencyContractChanged: dependencyChange = false,
  updateLockAvailable = true,
} = {}) {
  if (!updateLockAvailable) return { ok: false, reason: 'update_already_running' };
  if (branch !== OCHA_CANONICAL_BRANCH) return { ok: false, reason: 'branch_not_canonical' };
  if (normalizeCanonicalRemote(origin) !== OCHA_CANONICAL_REMOTE) return { ok: false, reason: 'origin_not_canonical' };
  if (worktreeClean !== true) return { ok: false, reason: 'worktree_not_clean' };
  if (runtimeStopped !== true) return { ok: false, reason: 'ocha_runtime_not_stopped' };
  if (pm2Stopped !== true) return { ok: false, reason: 'pm2_instance_not_stopped' };
  const versionOrder = compareStableVersions(remoteVersion, currentVersion);
  if (versionOrder === null) return { ok: false, reason: 'version_unverifiable' };
  if (versionOrder <= 0) return { ok: false, reason: 'remote_version_not_newer' };
  if (fastForward !== true) return { ok: false, reason: 'update_not_fast_forward' };
  if (dependencyChange) return { ok: false, reason: 'dependency_contract_change_requires_manual_review' };
  return { ok: true, reason: 'update_preflight_passed' };
}
