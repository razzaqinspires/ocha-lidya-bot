import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

function parseProcStat(value) {
  const close = String(value || '').lastIndexOf(')');
  if (close < 0) return null;
  const fields = value
    .slice(close + 1)
    .trim()
    .split(/\s+/);
  const startTicks = Number(fields[19]);
  return Number.isSafeInteger(startTicks) && startTicks >= 0 ? startTicks : null;
}

export function mayBeOchaEntrypoint(argv = []) {
  return argv.some(argument => {
    if (!argument || argument.startsWith('-')) return false;
    if (path.isAbsolute(argument)) return /(?:^|\/)src\/index\.js$/.test(argument);
    const normalized = argument.replace(/^\.\//, '').replace(/\\/g, '/');
    return normalized === 'src/index.js' || normalized.endsWith('/src/index.js');
  });
}

export function isOchaEntrypoint(argv, cwd, root) {
  const expected = path.resolve(root, 'src', 'index.js');
  return argv.some(argument => {
    if (!argument || argument.startsWith('-')) return false;
    const candidate = path.isAbsolute(argument) ? path.resolve(argument) : path.resolve(cwd || root, argument);
    return candidate === expected;
  });
}

async function readLinuxProcess(pid, root) {
  const procRoot = `/proc/${pid}`;
  let rawCommand;
  try {
    rawCommand = await fs.readFile(path.join(procRoot, 'cmdline'), 'utf8');
  } catch (error) {
    if (['ENOENT', 'ESRCH', 'ENOTDIR'].includes(error?.code)) return null;
    if (['EACCES', 'EPERM'].includes(error?.code)) return { pid: Number(pid), unreadable: true };
    return null;
  }
  const argv = rawCommand.split('\0').filter(Boolean);
  if (!mayBeOchaEntrypoint(argv)) return null;

  try {
    const [stat, cwd] = await Promise.all([
      fs.readFile(path.join(procRoot, 'stat'), 'utf8'),
      fs.readlink(path.join(procRoot, 'cwd')),
    ]);
    if (!isOchaEntrypoint(argv, cwd, root)) return null;
    const close = stat.lastIndexOf(')');
    const fields =
      close >= 0
        ? stat
            .slice(close + 1)
            .trim()
            .split(/\s+/)
        : [];
    const state = fields[0] || null;
    const startTicks = parseProcStat(stat);
    if (!startTicks || ['Z', 'X'].includes(state)) return null;
    return { pid: Number(pid), startTicks, state, cwd, argv0: path.basename(argv[0] || '') };
  } catch (error) {
    if (['ENOENT', 'ESRCH', 'ENOTDIR'].includes(error?.code)) return null;
    if (['EACCES', 'EPERM'].includes(error?.code)) return { pid: Number(pid), unreadable: true };
    return null;
  }
}

export async function inspectOchaHostProcesses({ root = process.cwd() } = {}) {
  const projectRoot = path.resolve(root);
  if (process.platform !== 'linux') {
    return {
      supported: false,
      complete: false,
      processes: [],
      reason: 'linux_procfs_required_for_verified_process_scan',
    };
  }
  let entries;
  try {
    entries = await fs.readdir('/proc');
  } catch (error) {
    return { supported: true, complete: false, processes: [], reason: error?.code || 'procfs_unavailable' };
  }
  const pids = entries.filter(entry => /^\d+$/.test(entry));
  const inspected = await Promise.all(pids.map(pid => readLinuxProcess(pid, projectRoot)));
  const processes = inspected.filter(Boolean);
  const unreadable = processes.filter(item => item.unreadable);
  return {
    supported: true,
    complete: unreadable.length === 0,
    processes: processes.filter(item => !item.unreadable),
    unreadableCount: unreadable.length,
  };
}

async function inspectPid(pid, root) {
  const numericPid = Number(pid);
  if (!Number.isSafeInteger(numericPid) || numericPid <= 1) return { state: 'invalid' };
  if (process.platform === 'linux') {
    const info = await readLinuxProcess(numericPid, root);
    if (!info) return { state: 'stale' };
    if (info.unreadable) return { state: 'unknown' };
    return { state: 'active', startTicks: info.startTicks, process: info };
  }
  try {
    process.kill(numericPid, 0);
    return { state: 'unknown' };
  } catch (error) {
    return error?.code === 'EPERM' ? { state: 'unknown' } : { state: 'stale' };
  }
}

export async function inspectOchaRuntimeLock({ root = process.cwd() } = {}) {
  const projectRoot = path.resolve(root);
  const lockPath = path.join(projectRoot, 'data', 'runtime', 'ocha-main.lock');
  let stat;
  try {
    stat = await fs.lstat(lockPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { state: 'absent', path: lockPath };
    return { state: 'unknown', reason: error?.code || 'lock_stat_failed', path: lockPath };
  }
  if (stat.isSymbolicLink() || !stat.isFile())
    return { state: 'invalid', reason: 'lock_not_regular_file', path: lockPath };
  if (stat.size > 16 * 1024) return { state: 'invalid', reason: 'lock_too_large', path: lockPath };

  let record;
  try {
    record = JSON.parse(await fs.readFile(lockPath, 'utf8'));
  } catch (error) {
    return { state: 'invalid', reason: error?.code || 'lock_json_invalid', path: lockPath };
  }
  const pid = Number(record?.pid);
  if (!Number.isSafeInteger(pid) || pid <= 1) return { state: 'invalid', reason: 'lock_pid_invalid', path: lockPath };

  const owner = await inspectPid(pid, projectRoot);
  if (owner.state === 'active') {
    if (record.startTicks != null && String(record.startTicks) !== String(owner.startTicks)) {
      return { state: 'stale', reason: 'pid_reused', pid, path: lockPath };
    }
    return { state: 'active', pid, startTicks: owner.startTicks, path: lockPath };
  }
  if (owner.state === 'unknown')
    return { state: 'unknown', reason: 'lock_owner_identity_unavailable', pid, path: lockPath };
  return { state: 'stale', reason: 'lock_owner_not_running', pid, path: lockPath };
}

export async function readPm2OchaEntries({ timeoutMs = 10_000 } = {}) {
  return new Promise(resolve => {
    const child = spawn('pm2', ['jlist'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {}
      finish({ available: true, ok: false, reason: 'pm2_list_timeout', entries: [] });
    }, timeoutMs);
    timer.unref?.();
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (stdout.length < 2_000_000) stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      if (stderr.length < 16_000) stderr += chunk;
    });
    child.once('error', error => {
      finish(
        error?.code === 'ENOENT'
          ? { available: false, ok: false, reason: 'pm2_not_installed', entries: [] }
          : { available: true, ok: false, reason: 'pm2_spawn_failed', entries: [] },
      );
    });
    child.once('close', code => {
      if (code !== 0)
        return finish({
          available: true,
          ok: false,
          reason: 'pm2_list_failed',
          entries: [],
          detail: stderr.slice(-1000),
        });
      try {
        const parsed = JSON.parse(stdout);
        if (!Array.isArray(parsed)) throw new Error('not_array');
        finish({
          available: true,
          ok: true,
          entries: parsed
            .filter(item => item?.name === 'ocha-lidya-bot')
            .map(item => ({
              name: item.name,
              pid: Number(item.pid) || 0,
              status: String(item.pm2_env?.status || 'unknown').toLowerCase(),
              instances: Number(item.pm2_env?.instances) || 1,
              execMode: String(item.pm2_env?.exec_mode || 'unknown'),
            })),
        });
      } catch {
        finish({ available: true, ok: false, reason: 'pm2_list_json_invalid', entries: [] });
      }
    });
  });
}
