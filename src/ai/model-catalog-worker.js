import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { initializeProviderKeys } from './providers.js';
import { getModelCatalogStatus, startModelCatalogScheduler, stopModelCatalogScheduler } from './model-catalog.js';
import { logger } from '../core/logger.js';
import { resolveDataPath } from '../core/storage-paths.js';
import { acquireProcessLock, readProcessIdentity } from './process-lock.js';
import { installFetchObserver } from '../core/whatsapp-traffic-guard.js';

const DATA_DIR = resolveDataPath();
const LOCK_FILE = path.join(DATA_DIR, 'ai-model-catalog-worker.lock');
const STATUS_FILE = path.join(DATA_DIR, 'ai-model-catalog-worker.json');
const HEARTBEAT_MS = 30_000;
const STARTUP_TIMEOUT_MS = 120_000;
const MAX_HEARTBEAT_FAILURES = 3;
const STARTED_AT = new Date().toISOString();
const PROCESS_IDENTITY_PROMISE = readProcessIdentity(process.pid);
let heartbeatTimer = null;
let workerLock = null;
let stopping = false;
let lifecycle = 'REQUESTED';
let heartbeatFailures = 0;

function notifyManager(type, details = {}) {
  if (typeof process.send !== 'function' || !process.connected) return;
  try {
    process.send({ type, pid: process.pid, lifecycle, at: new Date().toISOString(), ...details });
  } catch {}
}

async function writeStatus(nextLifecycle, extra = {}) {
  lifecycle = nextLifecycle;
  const processIdentity = await PROCESS_IDENTITY_PROMISE;
  const catalog = await getModelCatalogStatus().catch(() => ({}));
  const running = !['STOPPED', 'FAILED'].includes(lifecycle);
  const healthy = lifecycle === 'HEALTHY';
  const status = {
    schemaVersion: 2,
    pid: process.pid,
    processIdentity,
    startedAt: STARTED_AT,
    heartbeatAt: new Date().toISOString(),
    lifecycle,
    running,
    healthy,
    active: running,
    schedulerActive: healthy,
    mode: 'detached-node-worker',
    checkedAt: catalog.checkedAt || null,
    nextRunAt: catalog.scheduler?.nextRunAt || catalog.nextCheckAt || null,
    ...extra,
  };
  const temp = `${STATUS_FILE}.${process.pid}.${crypto.randomUUID()}.tmp`;
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(status, null, 2)}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temp, STATUS_FILE);
  await fs.chmod(STATUS_FILE, 0o600);
  return status;
}

async function heartbeat() {
  if (stopping || !workerLock) return;
  try {
    if (!(await workerLock.isOwned())) {
      logger.error(
        { pid: process.pid },
        'AI model catalog worker lost lock ownership; stopping to prevent concurrent writes',
      );
      await cleanup('lock-ownership-lost', 1);
      return;
    }
    await writeStatus(lifecycle);
    heartbeatFailures = 0;
  } catch (error) {
    heartbeatFailures += 1;
    logger.warn({ err: error, failures: heartbeatFailures }, 'AI model catalog worker heartbeat update failed');
    if (heartbeatFailures >= MAX_HEARTBEAT_FAILURES) await cleanup('heartbeat-failed', 1);
  }
}

function startHeartbeat() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    void heartbeat();
  }, HEARTBEAT_MS);
  heartbeatTimer.unref?.();
}

async function withTimeout(promise, timeoutMs, code) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`AI model catalog worker startup exceeded ${timeoutMs}ms`);
          error.code = code;
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function cleanup(signal, exitCode = 0) {
  if (stopping) return;
  stopping = true;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
  stopModelCatalogScheduler();

  if (workerLock) {
    try {
      if (await workerLock.isOwned()) {
        await writeStatus(exitCode === 0 ? 'STOPPED' : 'FAILED', {
          stoppedAt: new Date().toISOString(),
          stopSignal: signal || null,
          exitCode,
        });
      }
    } catch (error) {
      logger.warn({ err: error }, 'AI model catalog worker could not persist terminal lifecycle status');
    }
    try {
      await workerLock.release();
    } catch (error) {
      logger.warn({ err: error }, 'AI model catalog worker lock release failed');
    }
    workerLock = null;
  }
  notifyManager(exitCode === 0 ? 'STOPPED' : 'FAILED', { signal, exitCode });
  process.exit(exitCode);
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  installFetchObserver();
  workerLock = await acquireProcessLock(LOCK_FILE, { owner: 'ai-model-catalog-detached-worker' });
  if (!workerLock) {
    notifyManager('DUPLICATE_LOCK', { message: 'another worker owns the lock' });
    logger.info({ pid: process.pid }, 'Autonomous AI model catalog worker already active; duplicate worker exits');
    process.exit(0);
    return;
  }

  const processIdentity = await PROCESS_IDENTITY_PROMISE;
  if (!processIdentity || !Number.isSafeInteger(processIdentity.startTicks)) {
    const error = new Error('Verified Linux process identity is unavailable; worker cannot report HEALTHY');
    error.code = 'WORKER_PROCESS_IDENTITY_UNAVAILABLE';
    throw error;
  }

  notifyManager('LOCK_ACQUIRED');
  await writeStatus('INITIALIZING');
  startHeartbeat();
  notifyManager('INITIALIZING');

  await withTimeout(
    (async () => {
      await initializeProviderKeys({ skipTelemetry: true });
      const scheduler = await startModelCatalogScheduler({
        refreshAtStartup: true,
        keepAlive: true,
        awaitInitialRefresh: true,
      });
      if (!scheduler.active) {
        const error = new Error('AI model catalog scheduler did not become active');
        error.code = 'MODEL_CATALOG_SCHEDULER_INACTIVE';
        throw error;
      }
      if (!(await workerLock.isOwned())) {
        const error = new Error('AI model catalog worker lost its lock during startup');
        error.code = 'MODEL_CATALOG_LOCK_LOST';
        throw error;
      }
      await writeStatus('HEALTHY', { schedulerActive: true, healthyAt: new Date().toISOString() });
      notifyManager('HEALTHY', { schedulerActive: true });
      logger.info(
        { pid: process.pid, intervalHours: 24, mode: 'detached' },
        'Independent AI model catalog worker started and healthy',
      );
    })(),
    STARTUP_TIMEOUT_MS,
    'MODEL_CATALOG_WORKER_STARTUP_TIMEOUT',
  );
}

process.once('SIGINT', () => {
  void cleanup('SIGINT');
});
process.once('SIGTERM', () => {
  void cleanup('SIGTERM');
});
process.once('SIGHUP', () => {
  void cleanup('SIGHUP');
});
process.on('unhandledRejection', error => {
  logger.error({ err: error }, 'AI model catalog worker unhandled rejection');
  void cleanup('unhandled-rejection', 1);
});
process.on('uncaughtException', error => {
  logger.fatal({ err: error }, 'AI model catalog worker uncaught exception');
  void cleanup('uncaught-exception', 1);
});

main().catch(error => {
  logger.error({ err: error, code: error?.code || null }, 'Independent AI model catalog worker startup failed');
  void cleanup(error?.code || 'startup-failed', 1);
});
