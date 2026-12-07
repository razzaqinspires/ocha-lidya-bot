import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { logger } from '../core/logger.js';
import { isProcessIdentityVerifiedAlive } from './process-lock.js';
import { runMonitoredBackgroundTask } from '../core/whatsapp-traffic-guard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA_DIR = path.resolve(ROOT, 'data');
const STATUS_FILE = path.join(DATA_DIR, 'ai-model-catalog-worker.json');
const LOG_DIR = path.join(DATA_DIR, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'ai-model-catalog-worker.log');
const WORKER_SCRIPT = fileURLToPath(new URL('./model-catalog-worker.js', import.meta.url));
const HEARTBEAT_MAX_AGE_MS = 90_000;
const STARTUP_HANDSHAKE_TIMEOUT_MS = 8_000;
const SUPERVISOR_INTERVAL_MS = 60_000;
const WORKER_HARD_STALE_MS = 5 * 60_000;
let supervisorTimer = null;
let supervisorInFlight = false;
let supervisorFailureCount = 0;
let supervisorRetryAt = 0;

function pidIsAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function readWorkerStatus() {
  try {
    return JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
  } catch {
    return null;
  }
}

export async function evaluateModelCatalogWorkerStatus(status, now = Date.now()) {
  if (!status)
    return {
      status: null,
      processAlive: false,
      identityVerified: false,
      heartbeatFresh: false,
      healthy: false,
      effectiveLifecycle: 'NOT_STARTED',
    };
  const pid = Number(status.pid);
  const pidExists = pidIsAlive(pid);
  const hasIdentity = Number.isSafeInteger(status.processIdentity?.startTicks);
  const identityVerified = Boolean(
    hasIdentity && (await isProcessIdentityVerifiedAlive({ pid, processIdentity: status.processIdentity })),
  );
  // If identity metadata exists, a reused PID is not the original worker.
  // Legacy records without identity remain conservatively occupied while the PID exists.
  const processAlive = hasIdentity ? identityVerified : pidExists;
  const heartbeatAt = Date.parse(status.heartbeatAt || '');
  const heartbeatAgeMs = Number.isFinite(heartbeatAt) ? Math.max(0, now - heartbeatAt) : Infinity;
  const heartbeatFresh = heartbeatAgeMs <= HEARTBEAT_MAX_AGE_MS;
  const healthy = Boolean(
    status.lifecycle === 'HEALTHY' &&
    status.healthy === true &&
    status.schedulerActive === true &&
    processAlive &&
    identityVerified &&
    heartbeatFresh,
  );
  const effectiveLifecycle = !status
    ? 'NOT_STARTED'
    : !processAlive
      ? 'STALE_PROCESS_GONE'
      : !heartbeatFresh
        ? 'STALE_HEARTBEAT'
        : healthy
          ? 'HEALTHY'
          : 'DEGRADED';
  return { status, processAlive, identityVerified, heartbeatFresh, heartbeatAgeMs, healthy, effectiveLifecycle };
}

async function inspectWorkerStatus(status = readWorkerStatus()) {
  return evaluateModelCatalogWorkerStatus(status);
}

export async function getModelCatalogWorkerRuntimeStatus() {
  const evaluation = await inspectWorkerStatus();
  const status = evaluation.status;
  return {
    lifecycle: evaluation.effectiveLifecycle,
    recordedLifecycle: status?.lifecycle || 'NOT_STARTED',
    pid: Number.isSafeInteger(Number(status?.pid)) ? Number(status.pid) : null,
    processAlive: Boolean(evaluation.processAlive),
    identityVerified: Boolean(evaluation.identityVerified),
    heartbeatFresh: Boolean(evaluation.heartbeatFresh),
    heartbeatAgeMs: Number.isFinite(evaluation.heartbeatAgeMs) ? evaluation.heartbeatAgeMs : null,
    healthy: Boolean(evaluation.healthy),
    checkedAt: status?.checkedAt || null,
    nextRunAt: status?.nextRunAt || null,
  };
}

function spawnWorker() {
  fs.mkdirSync(LOG_DIR, { recursive: true, mode: 0o700 });
  const descriptor = fs.openSync(LOG_FILE, 'a', 0o600);
  fs.chmodSync(LOG_FILE, 0o600);
  try {
    return spawn(process.execPath, [WORKER_SCRIPT], {
      cwd: ROOT,
      env: process.env,
      detached: true,
      stdio: ['ignore', descriptor, descriptor, 'ipc'],
      windowsHide: true,
    });
  } finally {
    fs.closeSync(descriptor);
  }
}

async function waitForWorkerHandshake(child, timeoutMs = STARTUP_HANDSHAKE_TIMEOUT_MS) {
  return new Promise(resolve => {
    let settled = false;
    let latest = 'SPAWNING';
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener('message', onMessage);
      child.removeListener('error', onError);
      child.removeListener('exit', onExit);
      resolve(result);
    };
    const onMessage = message => {
      if (!message || typeof message !== 'object') return;
      latest = String(message.lifecycle || message.type || latest);
      if (message.type === 'HEALTHY') finish({ state: 'HEALTHY', pid: child.pid || message.pid || null, message });
      else if (message.type === 'DUPLICATE_LOCK')
        finish({ state: 'DEGRADED', pid: child.pid || message.pid || null, reason: 'worker-lock-already-owned' });
      else if (message.type === 'FAILED') finish({ state: 'FAILED', pid: child.pid || message.pid || null, message });
    };
    const onError = error => finish({ state: 'FAILED', pid: child.pid || null, error });
    const onExit = (code, signal) => finish({ state: 'FAILED', pid: child.pid || null, exitCode: code, signal });
    const timer = setTimeout(() => finish({ state: latest, pid: child.pid || null, timedOut: true }), timeoutMs);
    child.on('message', onMessage);
    child.once('error', onError);
    child.once('exit', onExit);
  });
}

async function terminateVerifiedStaleWorker(current) {
  const pid = Number(current.status?.pid);
  if (
    !current.identityVerified ||
    !Number.isSafeInteger(pid) ||
    pid <= 0 ||
    current.heartbeatAgeMs < WORKER_HARD_STALE_MS
  )
    return false;
  if (!(await isProcessIdentityVerifiedAlive({ pid, processIdentity: current.status.processIdentity }))) return true;
  try {
    process.kill(pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await new Promise(resolve => setTimeout(resolve, 3_000));
  if (!(await isProcessIdentityVerifiedAlive({ pid, processIdentity: current.status.processIdentity }))) return true;
  try {
    process.kill(pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await new Promise(resolve => setTimeout(resolve, 500));
  return !(await isProcessIdentityVerifiedAlive({ pid, processIdentity: current.status.processIdentity }));
}

function scheduleSupervisorRetry() {
  supervisorFailureCount += 1;
  const delay = Math.min(10 * 60_000, 15_000 * 2 ** Math.min(supervisorFailureCount - 1, 5));
  supervisorRetryAt = Date.now() + delay;
  return delay;
}

export async function ensureModelCatalogWorkerStarted() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const existing = await inspectWorkerStatus();
  if (existing.healthy) {
    return {
      active: true,
      healthy: true,
      started: false,
      state: 'HEALTHY',
      pid: Number(existing.status.pid),
      heartbeatAt: existing.status.heartbeatAt,
    };
  }

  if (
    existing.processAlive &&
    existing.identityVerified &&
    !existing.heartbeatFresh &&
    existing.heartbeatAgeMs >= WORKER_HARD_STALE_MS
  ) {
    const stopped = await terminateVerifiedStaleWorker(existing);
    if (!stopped) {
      return {
        active: false,
        healthy: false,
        started: false,
        state: 'DEGRADED',
        pid: Number(existing.status.pid),
        reason: 'stale-worker-could-not-be-stopped',
      };
    }
  } else if (existing.processAlive) {
    return {
      active: false,
      healthy: false,
      started: false,
      state: existing.effectiveLifecycle,
      pid: Number(existing.status.pid),
      reason: existing.identityVerified ? 'heartbeat-or-health-check-failed' : 'legacy-or-unverified-process-identity',
    };
  }

  const child = spawnWorker();
  child.unref();
  child.channel?.unref?.();
  const handshake = await waitForWorkerHandshake(child);
  if (handshake.state !== 'HEALTHY') {
    logger.warn(
      {
        pid: handshake.pid,
        state: handshake.state,
        timedOut: Boolean(handshake.timedOut),
        reason: handshake.reason || null,
      },
      'Detached AI model catalog worker has not reached HEALTHY state',
    );
    return {
      active: false,
      healthy: false,
      started: true,
      state: handshake.state,
      pid: handshake.pid,
      logFile: LOG_FILE,
      reason: handshake.reason || (handshake.timedOut ? 'startup-handshake-timeout' : 'startup-not-confirmed'),
    };
  }
  return { active: true, healthy: true, started: true, state: 'HEALTHY', pid: handshake.pid, logFile: LOG_FILE };
}

export function startModelCatalogWorkerSupervisor({ intervalMs = SUPERVISOR_INTERVAL_MS } = {}) {
  if (supervisorTimer) return { active: true, started: false, intervalMs };
  const effectiveInterval = Math.max(10_000, Number(intervalMs) || SUPERVISOR_INTERVAL_MS);
  supervisorTimer = setInterval(() => {
    if (supervisorInFlight) return;
    void runMonitoredBackgroundTask('ai-model-catalog-worker-supervisor', async () => {
      supervisorInFlight = true;
      try {
        if (Date.now() < supervisorRetryAt) return;
        const current = await inspectWorkerStatus();
        if (current.healthy) {
          supervisorFailureCount = 0;
          supervisorRetryAt = 0;
          return;
        }
        if (current.processAlive && current.heartbeatFresh) return;
        if (current.processAlive && current.identityVerified && current.heartbeatAgeMs >= WORKER_HARD_STALE_MS) {
          const stopped = await terminateVerifiedStaleWorker(current);
          if (!stopped) {
            const delay = scheduleSupervisorRetry();
            logger.warn(
              { pid: current.status.pid, retryInMs: delay },
              'Stale AI model catalog worker could not be stopped safely',
            );
            throw Object.assign(new Error('Stale worker could not be stopped safely'), {
              code: 'MODEL_CATALOG_STALE_WORKER_UNSAFE',
            });
          }
        } else if (current.processAlive) {
          return;
        }
        const result = await ensureModelCatalogWorkerStarted();
        if (result.healthy) {
          supervisorFailureCount = 0;
          supervisorRetryAt = 0;
        } else {
          const delay = scheduleSupervisorRetry();
          logger.warn(
            { state: result.state, reason: result.reason || null, retryInMs: delay },
            'AI model catalog worker supervisor could not confirm a healthy worker',
          );
          throw Object.assign(new Error('Worker health was not confirmed'), {
            code: result.reason || 'MODEL_CATALOG_WORKER_DEGRADED',
          });
        }
      } catch (error) {
        if (!supervisorRetryAt || supervisorRetryAt <= Date.now()) scheduleSupervisorRetry();
        logger.error(
          { code: error?.code || error?.name || 'UNKNOWN', retryAt: new Date(supervisorRetryAt).toISOString() },
          'AI model catalog worker supervisor failed',
        );
        throw error;
      } finally {
        supervisorInFlight = false;
      }
    }).catch(() => {});
  }, effectiveInterval);
  supervisorTimer.unref?.();
  return { active: true, started: true, intervalMs: effectiveInterval };
}

export function stopModelCatalogWorkerSupervisor() {
  if (supervisorTimer) clearInterval(supervisorTimer);
  supervisorTimer = null;
  supervisorFailureCount = 0;
  supervisorRetryAt = 0;
  return true;
}
