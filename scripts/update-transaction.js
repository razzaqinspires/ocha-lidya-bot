import 'dotenv/config';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  OCHA_CANONICAL_BRANCH,
  OCHA_CANONICAL_REMOTE,
  compareStableVersions,
  dependencyContractChanged,
  evaluateUpdateGate,
  normalizeCanonicalRemote,
} from '../src/runtime/update-policy.js';
import {
  inspectOchaHostProcesses,
  inspectOchaRuntimeLock,
  readPm2OchaEntries,
} from '../src/runtime/process-inspection.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_OUTPUT = 64_000;
const CHECK_ONLY = process.argv.includes('--check');
const HELP = process.argv.includes('--help');

function run(command, args, { cwd = ROOT, env = process.env, timeoutMs = 120_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer;
    let killTimer;
    let unknownTimer;
    let timeoutTriggered = false;
    const cap = (current, chunk) => (current + String(chunk || '')).slice(-MAX_OUTPUT);
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(killTimer);
      clearTimeout(unknownTimer);
      if (error) reject(error);
      else resolve(result);
    };
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout = cap(stdout, chunk);
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      stderr = cap(stderr, chunk);
    });
    child.once('error', error => finish(error));
    child.once('close', code => finish(null, { code: code ?? 1, stdout, stderr, timedOut: timeoutTriggered }));
    timer = setTimeout(() => {
      timeoutTriggered = true;
      try {
        child.kill('SIGTERM');
      } catch {}
      killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {}
        unknownTimer = setTimeout(() => {
          const error = new Error('Child process termination could not be confirmed');
          error.code = 'EUPDATEPROCESSUNKNOWN';
          error.processMayStillBeRunning = true;
          finish(error);
        }, 3_000);
      }, 1_500);
    }, timeoutMs);
    timer.unref?.();
  });
}

async function git(args, options = {}) {
  const result = await run('git', args, options);
  if (result.code !== 0) {
    const error = new Error(`git_${args[0]}_failed`);
    error.code = 'EGITCOMMAND';
    error.result = result;
    throw error;
  }
  return result;
}

async function readGitFile(ref, file) {
  const result = await run('git', ['show', `${ref}:${file}`]);
  if (result.code !== 0) return null;
  return result.stdout;
}

async function loadPackageFromGit(ref) {
  const content = await readGitFile(ref, 'package.json');
  if (!content) return null;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function createAskPass(token) {
  const file = path.join(os.tmpdir(), `ocha-update-askpass-${process.pid}-${crypto.randomUUID()}.sh`);
  return fs
    .writeFile(
      file,
      [
        '#!/bin/sh',
        'case "$1" in',
        '  *Username*) printf "%s\\n" "x-access-token" ;;',
        '  *Password*) printf "%s\\n" "$GITHUB_PAT" ;;',
        '  *) exit 1 ;;',
        'esac',
        '',
      ].join('\n'),
      { mode: 0o700, flag: 'wx' },
    )
    .then(async () => {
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
    });
}

async function readRepositoryState() {
  const [root, branch, origin, status, head, gitDir] = await Promise.all([
    git(['rev-parse', '--show-toplevel']),
    git(['branch', '--show-current']),
    git(['remote', 'get-url', 'origin']),
    git(['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    git(['rev-parse', 'HEAD']),
    git(['rev-parse', '--absolute-git-dir']),
  ]);
  return {
    root: path.resolve(root.stdout.trim()),
    branch: branch.stdout.trim(),
    origin: origin.stdout.trim(),
    dirty: status.stdout.length > 0,
    head: head.stdout.trim(),
    gitDir: path.resolve(gitDir.stdout.trim()),
  };
}

async function inspectRuntimeStopped() {
  const [host, lock, pm2] = await Promise.all([
    inspectOchaHostProcesses({ root: ROOT }),
    inspectOchaRuntimeLock({ root: ROOT }),
    readPm2OchaEntries(),
  ]);
  const pm2Healthy =
    !pm2.available || (pm2.ok && !pm2.entries.some(entry => !['stopped', 'errored'].includes(entry.status)));
  const runtimeStopped =
    host.supported && host.complete && host.processes.length === 0 && ['absent', 'stale'].includes(lock.state);
  return {
    runtimeStopped,
    pm2Stopped: pm2Healthy,
    reason: !host.supported
      ? 'host_process_scan_unsupported'
      : !host.complete
        ? 'host_process_scan_incomplete'
        : host.processes.length
          ? 'ocha_process_still_running'
          : !['absent', 'stale'].includes(lock.state)
            ? `runtime_lock_${lock.state}`
            : !pm2Healthy
              ? pm2.reason || 'pm2_instance_still_running'
              : null,
    hostProcessCount: host.processes.length,
    lock: { state: lock.state, reason: lock.reason || null },
    pm2: { available: pm2.available, ok: pm2.ok, reason: pm2.reason || null, entries: pm2.entries },
  };
}

async function getChangedFiles(from, to) {
  const result = await git(['diff', '--name-only', '--no-renames', `${from}..${to}`]);
  return [...new Set(result.stdout.split(/\r?\n/).filter(Boolean))];
}

async function validateUpdatedTree() {
  const checks = [
    ['syntax', process.execPath, ['scripts/check-syntax.js'], 120_000],
    ['tests', process.execPath, ['--test'], 360_000],
    ['documentation', process.execPath, ['scripts/validate-docs.js'], 120_000],
    ['publication-audit', process.execPath, ['scripts/publication-audit.js'], 120_000],
    ['private-runtime-integrity', process.execPath, ['scripts/install-private-runtime.js', '--verify-only'], 120_000],
  ];
  const results = [];
  for (const [name, command, args, timeoutMs] of checks) {
    const result = await run(command, args, { timeoutMs });
    results.push({ name, code: result.code, timedOut: result.timedOut });
    if (result.code !== 0 || result.timedOut) return { ok: false, results };
  }
  return { ok: true, results };
}

async function writeUpdateLock(gitDir) {
  const lockPath = path.join(gitDir, 'ocha-terminal-update.lock');
  const token = crypto.randomUUID();
  const handle = await fs.open(lockPath, 'wx', 0o600);
  try {
    await handle.writeFile(`${JSON.stringify({ pid: process.pid, token, startedAt: new Date().toISOString() })}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  return {
    lockPath,
    async release() {
      let current;
      try {
        current = JSON.parse(await fs.readFile(lockPath, 'utf8'));
      } catch {
        return false;
      }
      if (current?.token !== token || current?.pid !== process.pid) return false;
      await fs.unlink(lockPath);
      return true;
    },
  };
}

function printHelp() {
  process.stdout.write(
    [
      'Ocha safe source update',
      '  npm run update:check   Fetch and validate update eligibility without merging',
      '  npm run update         Apply a verified fast-forward update while Ocha is stopped',
      '',
      'Required gates: canonical origin/main, clean worktree, GITHUB_PAT, stopped Ocha/PM2 process,',
      'strictly newer package version, fast-forward ancestry, unchanged dependency contract,',
      'pre-update Git bundle, and post-update syntax/tests/docs/publication/private-runtime checks.',
      'No credentials, sessions, data, or private runtime files are reset or deleted.',
      'The update never starts or restarts Ocha automatically.',
    ].join('\n') + '\n',
  );
}

if (HELP) {
  printHelp();
} else {
  let lockLease;
  let askPass;
  let preserveLock = false;
  let transactionStarted = false;
  let previousHead = null;
  let fetchedHead = null;
  try {
    const initial = await readRepositoryState();
    if (initial.root !== ROOT) throw new Error('repository_root_mismatch');
    const updateLockPath = path.join(initial.gitDir, 'ocha-terminal-update.lock');
    if (
      await fs.lstat(updateLockPath).then(
        () => true,
        () => false,
      )
    )
      throw new Error('update_already_running');
    lockLease = await writeUpdateLock(initial.gitDir);

    const runtime = await inspectRuntimeStopped();
    const token = String(process.env.GITHUB_PAT || '').trim();
    if (!token) throw new Error('github_pat_missing');
    if (initial.branch !== OCHA_CANONICAL_BRANCH) throw new Error('branch_not_canonical');
    if (normalizeCanonicalRemote(initial.origin) !== OCHA_CANONICAL_REMOTE) throw new Error('origin_not_canonical');
    if (initial.dirty) throw new Error('worktree_not_clean');
    if (!runtime.runtimeStopped || !runtime.pm2Stopped) throw new Error(runtime.reason || 'ocha_runtime_not_stopped');

    previousHead = initial.head;
    askPass = await createAskPass(token);
    const fetch = await git(['-c', 'credential.helper=', 'fetch', '--no-tags', 'origin', OCHA_CANONICAL_BRANCH], {
      env: askPass.env,
      timeoutMs: 120_000,
    });
    if (fetch.timedOut) throw new Error('github_fetch_timeout');

    const [currentPackage, remotePackage, headResult, ancestry] = await Promise.all([
      loadPackageFromGit('HEAD'),
      loadPackageFromGit('FETCH_HEAD'),
      git(['rev-parse', 'FETCH_HEAD']),
      run('git', ['merge-base', '--is-ancestor', 'HEAD', 'FETCH_HEAD']),
    ]);
    fetchedHead = headResult.stdout.trim();
    if (!currentPackage?.version || !remotePackage?.version) throw new Error('version_unverifiable');
    if (!/^[a-f0-9]{40,64}$/i.test(fetchedHead)) throw new Error('remote_head_unverifiable');
    const changedFiles = await getChangedFiles(previousHead, fetchedHead);
    const contractChanged =
      dependencyContractChanged(currentPackage, remotePackage) ||
      changedFiles.some(file =>
        ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock'].includes(file),
      );
    const gate = evaluateUpdateGate({
      branch: initial.branch,
      origin: initial.origin,
      worktreeClean: true,
      runtimeStopped: runtime.runtimeStopped,
      pm2Stopped: runtime.pm2Stopped,
      currentVersion: currentPackage.version,
      remoteVersion: remotePackage.version,
      fastForward: ancestry.code === 0,
      dependencyContractChanged: contractChanged,
      updateLockAvailable: true,
    });
    if (!gate.ok) {
      process.stdout.write(
        `${JSON.stringify({ eligible: false, reason: gate.reason, currentVersion: currentPackage.version, remoteVersion: remotePackage.version, changedFileCount: changedFiles.length, runtime }, null, 2)}\n`,
      );
      process.exitCode = 1;
    } else if (CHECK_ONLY) {
      process.stdout.write(
        `${JSON.stringify({ eligible: true, currentVersion: currentPackage.version, remoteVersion: remotePackage.version, targetCommit: fetchedHead.slice(0, 12), changedFileCount: changedFiles.length, changedFiles: changedFiles.slice(0, 30), runtime }, null, 2)}\n`,
      );
    } else {
      const backupDirectory = path.join(initial.gitDir, 'ocha-update-backups');
      await fs.mkdir(backupDirectory, { recursive: true, mode: 0o700 });
      const backupPath = path.join(backupDirectory, `ocha-pre-${currentPackage.version}-${Date.now()}.bundle`);
      await git(['bundle', 'create', backupPath, '--all']);
      await fs.chmod(backupPath, 0o600).catch(() => {});

      transactionStarted = true;
      const merge = await git(['merge', '--ff-only', 'FETCH_HEAD'], { timeoutMs: 120_000 });
      if (merge.timedOut) throw new Error('git_merge_timeout');
      const mergedHead = (await git(['rev-parse', 'HEAD'])).stdout.trim();
      if (mergedHead !== fetchedHead) throw new Error('post_merge_head_mismatch');

      const validation = await validateUpdatedTree();
      if (!validation.ok) {
        const currentHead = (await git(['rev-parse', 'HEAD'])).stdout.trim();
        if (currentHead === fetchedHead) {
          await git(['reset', '--hard', previousHead], { timeoutMs: 60_000 });
          const restored = (await git(['rev-parse', 'HEAD'])).stdout.trim() === previousHead;
          if (!restored) {
            preserveLock = true;
            throw new Error('validation_failed_and_rollback_unverified');
          }
        } else {
          preserveLock = true;
          throw new Error('validation_failed_and_head_changed_unexpectedly');
        }
        process.stderr.write(
          `${JSON.stringify({ update: 'rolled_back', reason: 'post_update_validation_failed', failedChecks: validation.results.filter(item => item.code !== 0 || item.timedOut).map(({ name, code, timedOut }) => ({ name, code, timedOut })) }, null, 2)}\n`,
        );
        process.exitCode = 1;
      } else {
        const finalPackage = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
        process.stdout.write(
          `${JSON.stringify({ update: 'applied', previousVersion: currentPackage.version, currentVersion: finalPackage.version, previousCommit: previousHead.slice(0, 12), currentCommit: fetchedHead.slice(0, 12), changedFileCount: changedFiles.length, backupBundle: path.relative(ROOT, backupPath), validation: validation.results.map(({ name, code, timedOut }) => ({ name, code, timedOut })) }, null, 2)}\n`,
        );
        process.stdout.write(
          'Source update verified. Ocha was not started; run `npm run runtime:supervisor -- start` after reviewing the report.\n',
        );
      }
    }
  } catch (error) {
    if (error?.processMayStillBeRunning) preserveLock = true;
    const reason = String(error?.message || error)
      .replace(/[^a-zA-Z0-9_.:-]/g, '_')
      .slice(0, 120);
    if (transactionStarted && previousHead && !preserveLock) {
      try {
        const currentHead = (await git(['rev-parse', 'HEAD'])).stdout.trim();
        if (currentHead === fetchedHead) await git(['reset', '--hard', previousHead], { timeoutMs: 60_000 });
      } catch {
        preserveLock = true;
      }
    }
    process.stderr.write(`Safe update refused/failed: ${reason}\n`);
    if (reason === 'remote_version_not_newer')
      process.stderr.write(
        'The configured GitHub main is older than this local source. Do not pull or downgrade; reconcile the release source first.\n',
      );
    process.exitCode = 1;
  } finally {
    if (askPass?.file) await fs.rm(askPass.file, { force: true }).catch(() => {});
    if (lockLease && !preserveLock) await lockLease.release().catch(() => {});
    else if (preserveLock)
      process.stderr.write(
        'Update lock retained fail-closed because process/rollback state could not be verified. Inspect Git and remove the lock only after manual verification.\n',
      );
  }
}
