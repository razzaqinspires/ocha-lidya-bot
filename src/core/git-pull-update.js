import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classifyGitAccessFailure, isGitCredentialFailure } from './git-auth-policy.js';
import { parsePorcelainZ } from './git-utils.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OCHA_REPOSITORY = 'razzaqinspires/ocha-lidya-whatsapp-bot';
const OCHA_REMOTE = `https://github.com/${OCHA_REPOSITORY}.git`;
const OCHA_BRANCH = 'main';
const GIT_PULL_TIMEOUT_MS = 120_000;
const SYNC_DRAIN_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_CHARS = 96_000;

async function resolveAutoPushRuntime() {
  const module = await import('./auto-push-runtime.js');
  return module.getAutoPushRuntime();
}

async function acquireSourceWatcherLock(reason) {
  const module = await import('./plugin-loader.js');
  return module.acquireSourceWatcherMaintenanceLock(reason);
}

function capOutput(current, chunk) {
  const next = current + String(chunk || '');
  return next.length > MAX_OUTPUT_CHARS ? next.slice(-MAX_OUTPUT_CHARS) : next;
}

function runGit(args, { cwd = PROJECT_ROOT, env = process.env, timeoutMs = 20_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer;
    let forceKillTimer;
    let unknownStateTimer;
    let timeoutTriggered = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (forceKillTimer) clearTimeout(forceKillTimer);
      if (unknownStateTimer) clearTimeout(unknownStateTimer);
      if (error) reject(error);
      else resolve(result);
    };
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout = capOutput(stdout, chunk);
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      stderr = capOutput(stderr, chunk);
    });
    child.once('error', error => finish(error));
    child.once('close', code => finish(null, { code: code ?? 1, stdout, stderr, timedOut: timeoutTriggered }));
    if (Number(timeoutMs) > 0) {
      timer = setTimeout(() => {
        timeoutTriggered = true;
        try {
          child.kill('SIGTERM');
        } catch {}
        forceKillTimer = setTimeout(() => {
          try {
            child.kill('SIGKILL');
          } catch {}
          // If the OS never confirms process closure, keep the maintenance lock
          // rather than allowing a possible concurrent Git writer to resume.
          unknownStateTimer = setTimeout(() => {
            const error = new Error('Git process termination could not be confirmed');
            error.code = 'EGITPROCESSUNKNOWN';
            error.processMayStillBeRunning = true;
            finish(error);
          }, 3_000);
        }, 1_500);
      }, timeoutMs);
      timer.unref?.();
    }
  });
}

function normalizeRemote(value) {
  return String(value || '')
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/$/, '')
    .toLowerCase();
}

async function createAskPass(token) {
  const file = path.join(
    os.tmpdir(),
    `ocha-git-pull-askpass-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sh`,
  );
  const script = [
    '#!/bin/sh',
    'case "$1" in',
    '  *Username*) printf "%s\\n" "x-access-token" ;;',
    '  *Password*) printf "%s\\n" "$GITHUB_PAT" ;;',
    '  *) exit 1 ;;',
    'esac',
    '',
  ].join('\n');
  await fs.writeFile(file, script, { mode: 0o700, flag: 'wx' });
  await fs.chmod(file, 0o700).catch(() => {});
  return {
    file,
    env: {
      ...process.env,
      GITHUB_PAT: token,
      GIT_ASKPASS: file,
      GIT_ASKPASS_REQUIRE: 'force',
      GIT_TERMINAL_PROMPT: '0',
      GIT_PAGER: 'cat',
    },
  };
}

async function readPackageVersion(root) {
  try {
    const parsed = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
}

function classifyPullError(result, error) {
  if (error?.code === 'ETIMEDOUT') return 'github_remote_timeout';
  const stderr = String(result?.stderr || error?.stderr || '');
  if (
    /not possible to fast-forward|cannot fast-forward|divergent branches|would be overwritten by merge|local changes to the following files/i.test(
      stderr,
    )
  ) {
    return 'git_pull_non_fast_forward_or_local_conflict';
  }
  const auth = classifyGitAccessFailure(stderr, error);
  if (isGitCredentialFailure(auth)) return auth;
  if (auth === 'github_remote_timeout') return auth;
  if (/could not resolve host|failed to connect|network is unreachable|connection timed out/i.test(stderr)) {
    return 'github_remote_unreachable';
  }
  return 'git_pull_failed';
}

function safeErrorReason(error) {
  const code = String(error?.code || '');
  if (code === 'ETIMEDOUT') return 'github_remote_timeout';
  if (code === 'EGITPROCESSUNKNOWN') return 'git_pull_process_state_unknown';
  if (code === 'ENOENT') return 'git_binary_unavailable';
  return 'git_operation_failed';
}

export function createOchaGitPullService({
  root = PROJECT_ROOT,
  repository = OCHA_REPOSITORY,
  remoteUrl = OCHA_REMOTE,
  branch = OCHA_BRANCH,
  tokenProvider = () => process.env.GITHUB_PAT,
  runtimeProvider = resolveAutoPushRuntime,
  sourceWatcherLockProvider = acquireSourceWatcherLock,
  runCommand = runGit,
  askPassFactory = createAskPass,
  drainTimeoutMs = SYNC_DRAIN_TIMEOUT_MS,
} = {}) {
  const projectRoot = path.resolve(root);
  let inFlight = false;

  async function inspectRepository() {
    const top = await runCommand(['rev-parse', '--show-toplevel'], { cwd: projectRoot });
    if (top.code !== 0 || path.resolve(top.stdout.trim()) !== projectRoot) {
      return { ok: false, reason: 'ocha_git_root_mismatch' };
    }
    const currentBranch = await runCommand(['branch', '--show-current'], { cwd: projectRoot });
    if (currentBranch.code !== 0 || currentBranch.stdout.trim() !== branch) {
      return { ok: false, reason: 'ocha_branch_mismatch', branch: currentBranch.stdout.trim() || null };
    }
    const origin = await runCommand(['remote', 'get-url', 'origin'], { cwd: projectRoot });
    if (origin.code !== 0 || normalizeRemote(origin.stdout) !== normalizeRemote(remoteUrl)) {
      return { ok: false, reason: 'ocha_origin_mismatch' };
    }
    return { ok: true, branch, repository };
  }

  async function readWorktree() {
    const status = await runCommand(['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: projectRoot });
    if (status.code !== 0) return { ok: false, reason: 'git_status_failed' };
    return { ok: true, paths: parsePorcelainZ(status.stdout) };
  }

  async function pull() {
    if (inFlight) return { ok: false, reason: 'git_update_already_running' };
    inFlight = true;
    let maintenanceLocked = false;
    let preserveMaintenanceLock = false;
    let pullCommandStarted = false;
    let askPass;
    let runtime;
    let sourceWatcherLease;

    try {
      const token = String(tokenProvider() || '').trim();
      if (!token) return { ok: false, reason: 'github_pat_missing' };

      runtime = await runtimeProvider();
      if (
        !runtime ||
        typeof runtime.pauseForRemoteUpdate !== 'function' ||
        typeof runtime.resumeAfterRemoteUpdate !== 'function'
      ) {
        return { ok: false, reason: 'auto_push_runtime_not_ready' };
      }

      const repositoryCheck = await inspectRepository();
      if (!repositoryCheck.ok) return repositoryCheck;

      // Freeze source application first. If a previous transactional batch is
      // already pending/flushing, abort before touching either Git lane.
      const watcherLock = await sourceWatcherLockProvider('Owner .gitpull');
      if (!watcherLock?.ok || typeof watcherLock.release !== 'function') {
        return {
          ok: false,
          reason: watcherLock?.reason || 'source_watcher_not_ready',
          pendingSourceFiles: watcherLock?.pendingFiles ?? null,
        };
      }
      sourceWatcherLease = watcherLock;

      const pause = await runtime.pauseForRemoteUpdate('Owner .gitpull', { timeoutMs: drainTimeoutMs });
      if (!pause?.ok) return { ok: false, reason: pause?.reason || 'auto_push_drain_failed' };
      maintenanceLocked = true;

      // Re-check after the current auto-push operations have fully drained.
      const worktree = await readWorktree();
      if (!worktree.ok) return worktree;
      if (worktree.paths.length) {
        return {
          ok: false,
          reason: 'dirty_worktree',
          dirtyPathCount: worktree.paths.length,
          dirtyPaths: worktree.paths.slice(0, 8),
        };
      }

      const before = await runCommand(['rev-parse', 'HEAD'], { cwd: projectRoot });
      if (before.code !== 0 || !/^[a-f0-9]{40,64}$/i.test(before.stdout.trim())) {
        return { ok: false, reason: 'local_head_unavailable' };
      }

      askPass = await askPassFactory(token);
      pullCommandStarted = true;
      const result = await runCommand(
        ['-c', 'credential.helper=', 'pull', '--ff-only', '--no-rebase', '--no-autostash', 'origin', branch],
        {
          cwd: projectRoot,
          env: askPass.env,
          timeoutMs: GIT_PULL_TIMEOUT_MS,
        },
      );
      if (result.timedOut) {
        // The Git process has closed (runGit only returns a timedOut result after
        // the close event), so inspect the resulting checkout instead of guessing
        // whether the remote fast-forward completed before the timeout.
        let remoteUpdated = null;
        let currentCommit = null;
        let workingTreeClean = null;
        try {
          const [afterTimeout, timeoutWorktree] = await Promise.all([
            runCommand(['rev-parse', 'HEAD'], { cwd: projectRoot }),
            readWorktree(),
          ]);
          if (afterTimeout.code === 0 && /^[a-f0-9]{40,64}$/i.test(afterTimeout.stdout.trim())) {
            currentCommit = afterTimeout.stdout.trim().slice(0, 12);
            remoteUpdated = afterTimeout.stdout.trim() !== before.stdout.trim();
          }
          if (timeoutWorktree.ok) workingTreeClean = timeoutWorktree.paths.length === 0;
        } catch {}
        return {
          ok: false,
          reason: 'github_remote_timeout',
          remoteUpdated,
          currentCommit,
          workingTreeClean,
        };
      }
      if (result.code !== 0) {
        return { ok: false, reason: classifyPullError(result) };
      }

      const after = await runCommand(['rev-parse', 'HEAD'], { cwd: projectRoot });
      if (after.code !== 0 || !/^[a-f0-9]{40,64}$/i.test(after.stdout.trim())) {
        return { ok: false, reason: 'post_pull_head_unavailable', remoteUpdated: true };
      }
      const beforeHead = before.stdout.trim();
      const afterHead = after.stdout.trim();
      const changed =
        beforeHead === afterHead
          ? { commitCount: 0, files: [] }
          : await (async () => {
              const [count, names] = await Promise.all([
                runCommand(['rev-list', '--count', `${beforeHead}..${afterHead}`], { cwd: projectRoot }),
                runCommand(['diff', '--name-only', '--no-renames', `${beforeHead}..${afterHead}`], {
                  cwd: projectRoot,
                }),
              ]);
              return {
                commitCount: count.code === 0 ? Number.parseInt(count.stdout.trim(), 10) || 0 : null,
                files: names.code === 0 ? [...new Set(names.stdout.split(/\r?\n/).filter(Boolean))] : [],
              };
            })();

      const finalWorktree = await readWorktree();
      if (!finalWorktree.ok || finalWorktree.paths.length) {
        return {
          ok: false,
          reason: 'post_pull_worktree_not_clean',
          remoteUpdated: true,
          dirtyPathCount: finalWorktree.paths?.length ?? null,
        };
      }

      const version = await readPackageVersion(projectRoot);
      return {
        ok: true,
        repository,
        branch,
        previousCommit: beforeHead.slice(0, 12),
        currentCommit: afterHead.slice(0, 12),
        commitCount: changed.commitCount,
        changedFileCount: changed.files.length,
        changedFiles: changed.files.slice(0, 12),
        moreChangedFiles: Math.max(0, changed.files.length - 12),
        version,
        upToDate: beforeHead === afterHead,
        dependenciesChanged: changed.files.some(file =>
          ['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].includes(file),
        ),
        output: String(result.stdout || result.stderr || '')
          .trim()
          .slice(0, 1200),
      };
    } catch (error) {
      preserveMaintenanceLock = Boolean(error?.processMayStillBeRunning);
      return { ok: false, reason: safeErrorReason(error), maintenanceLockRetained: preserveMaintenanceLock };
    } finally {
      if (askPass?.file) await fs.rm(askPass.file, { force: true }).catch(() => {});
      if (maintenanceLocked && !preserveMaintenanceLock) {
        // Never schedule a publish after a pull attempt: its Git state may be
        // partially advanced or require operator inspection. Preflight failures
        // (before git pull starts) may safely resume the pre-existing push queue.
        try {
          runtime?.resumeAfterRemoteUpdate?.('Owner .gitpull selesai', { sync: !pullCommandStarted });
        } catch {}
      }
      if (sourceWatcherLease && !preserveMaintenanceLock) {
        try {
          sourceWatcherLease.release();
        } catch {}
      }
      inFlight = false;
    }
  }

  async function status() {
    const repositoryCheck = await inspectRepository();
    if (!repositoryCheck.ok) return repositoryCheck;
    const [head, worktree, statuses] = await Promise.all([
      runCommand(['rev-parse', '--short=12', 'HEAD'], { cwd: projectRoot }),
      readWorktree(),
      Promise.resolve(runtimeProvider())
        .then(runtime => runtime?.getStatus?.('all') || null)
        .catch(() => null),
    ]);
    return {
      ok: head.code === 0 && worktree.ok,
      repository,
      branch,
      commit: head.code === 0 ? head.stdout.trim() : null,
      clean: worktree.ok ? worktree.paths.length === 0 : false,
      dirtyPathCount: worktree.paths?.length ?? null,
      autoPush: statuses,
    };
  }

  return Object.freeze({ pull, status });
}

const defaultService = createOchaGitPullService();

export async function pullOchaRepository() {
  return defaultService.pull();
}

export async function getOchaGitPullStatus() {
  return defaultService.status();
}

export const OCHA_GIT_PULL_TARGET = Object.freeze({
  repository: OCHA_REPOSITORY,
  remote: OCHA_REMOTE,
  branch: OCHA_BRANCH,
});
