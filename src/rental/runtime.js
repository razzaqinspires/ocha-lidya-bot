import { runMonitoredBackgroundTask } from '../core/whatsapp-traffic-guard.js';
import { maintainRentals } from './service.js';
import { logger } from '../core/logger.js';
import { processRentalMembershipActions } from './dashboard-actions.js';

let timer = null;
let running = false;
let task = Promise.resolve();
let intervalMs = 60_000;
let latest = {
  active: false,
  startedAt: null,
  lastRunAt: null,
  lastSuccessAt: null,
  lastError: null,
  lastDurationMs: null,
  consecutiveFailures: 0,
  lastWhatsAppStatus: null,
  lastMembershipActions: null,
};

const asBoolean = value => value === true;
const parseTime = value => {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Project the existing WhatsApp runtime heartbeat into an operator-facing state.
 * This is deliberately conservative: application `open` alone is not enough;
 * the active socket and native WebSocket must both be verifiably open.
 */
export function summarizeWhatsAppRuntime(snapshot, now = Date.now()) {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      botStatus: 'UNKNOWN',
      botActive: false,
      connectionState: 'unknown',
      socketPresent: false,
      transportState: 'UNKNOWN',
      reconnectPending: false,
      reconnectAttempt: 0,
      startInFlight: false,
      recoveryInFlight: false,
      interventionRequired: false,
      connectedAt: null,
      lastInboundAt: null,
      connectionStateAgeMs: null,
      processUptimeSeconds: null,
      eventLoopDelayMs: null,
      lastDisconnectAt: null,
      lastDisconnectStatusCode: null,
    };
  }

  const connectionState = String(snapshot.connectionState || 'unknown').toLowerCase();
  const socket = snapshot.socket && typeof snapshot.socket === 'object' ? snapshot.socket : null;
  const socketPresent = Boolean(socket);
  const readyState = Number.isInteger(socket?.readyState) ? socket.readyState : null;
  const transportOpen = socket?.isOpen === true || readyState === 1;
  const transportConnecting = socket?.isConnecting === true || readyState === 0;
  const transportClosing = socket?.isClosing === true || readyState === 2;
  const transportClosed = socket?.isClosed === true || readyState === 3;
  const transportState = !socket
    ? 'ABSENT'
    : transportOpen
      ? 'OPEN'
      : transportConnecting
        ? 'CONNECTING'
        : transportClosing
          ? 'CLOSING'
          : transportClosed
            ? 'CLOSED'
            : 'UNKNOWN';

  const reconnectPending = asBoolean(snapshot.reconnectPending);
  const startInFlight = asBoolean(snapshot.startInFlight);
  const recoveryInFlight = asBoolean(snapshot.recoveryInFlight);
  const interventionRequired = asBoolean(snapshot.interventionRequired?.active);
  const transitionPending =
    reconnectPending || startInFlight || recoveryInFlight || connectionState === 'connecting' || transportConnecting;

  let botStatus = 'UNKNOWN';
  if (interventionRequired) botStatus = 'DEGRADED';
  else if (connectionState === 'open' && socketPresent && transportOpen) botStatus = 'ACTIVE';
  else if (connectionState === 'open') botStatus = 'DEGRADED';
  else if (transitionPending) botStatus = 'CONNECTING';
  else if (['close', 'closed', 'disconnected'].includes(connectionState) || !socketPresent) botStatus = 'INACTIVE';

  const stateSinceMs = parseTime(snapshot.connectionStateSinceAt);
  const lastDisconnect =
    snapshot.lastDisconnect && typeof snapshot.lastDisconnect === 'object' ? snapshot.lastDisconnect : null;

  return {
    botStatus,
    botActive: botStatus === 'ACTIVE',
    connectionState,
    socketPresent,
    transportState,
    transportReadyState: readyState,
    socketGeneration: Number.isSafeInteger(snapshot.socketGeneration) ? snapshot.socketGeneration : null,
    reconnectPending,
    reconnectAttempt: Number.isSafeInteger(snapshot.reconnectAttempt) ? snapshot.reconnectAttempt : 0,
    startInFlight,
    recoveryInFlight,
    interventionRequired,
    interventionReason: interventionRequired
      ? String(snapshot.interventionRequired?.reason || 'owner_review_required').slice(0, 120)
      : null,
    connectedAt: snapshot.connectedAt || null,
    lastInboundAt: snapshot.lastInboundAt || null,
    connectionStateAgeMs: stateSinceMs === null ? null : Math.max(0, now - stateSinceMs),
    processUptimeSeconds: Number.isFinite(snapshot.processUptimeSeconds) ? snapshot.processUptimeSeconds : null,
    eventLoopDelayMs:
      snapshot.eventLoopDelayMs && typeof snapshot.eventLoopDelayMs === 'object' ? snapshot.eventLoopDelayMs : null,
    lastDisconnectAt: lastDisconnect?.at || null,
    lastDisconnectStatusCode:
      lastDisconnect?.statusCode != null && Number.isFinite(Number(lastDisconnect.statusCode))
        ? Number(lastDisconnect.statusCode)
        : null,
  };
}

function cloneStatus(value) {
  return value && typeof value === 'object' ? structuredClone(value) : value;
}

function readRuntimeSnapshot(getRuntimeStatus) {
  if (typeof getRuntimeStatus !== 'function') return { snapshot: null, error: null };
  try {
    return { snapshot: getRuntimeStatus(), error: null };
  } catch (error) {
    return { snapshot: null, error: error?.name || 'RuntimeStatusReadError' };
  }
}

function getAvailableSocket(getSocket, runtimeStatus, runtimeStatusEnabled) {
  if (runtimeStatusEnabled && runtimeStatus?.botActive !== true) return null;
  try {
    return typeof getSocket === 'function' ? getSocket() : getSocket;
  } catch {
    return null;
  }
}

export function startRentalScheduler(
  getSocket,
  { intervalMs: requestedIntervalMs = 60_000, runImmediately = true, getRuntimeStatus = null } = {},
) {
  if (timer) return { ...getRentalSchedulerStatus(), reused: true };

  intervalMs = Math.max(15_000, Number(requestedIntervalMs) || 60_000);
  latest = {
    active: true,
    startedAt: new Date().toISOString(),
    lastRunAt: null,
    lastSuccessAt: null,
    lastError: null,
    lastDurationMs: null,
    consecutiveFailures: 0,
    lastWhatsAppStatus: null,
    lastMembershipActions: null,
  };

  const run = () => {
    if (running) return task;
    running = true;
    task = runMonitoredBackgroundTask('rental-maintenance', async () => {
      const runStartedAt = Date.now();
      const runtimeRead = readRuntimeSnapshot(getRuntimeStatus);
      const whatsapp = summarizeWhatsAppRuntime(runtimeRead.snapshot, runStartedAt);
      if (runtimeRead.error) whatsapp.runtimeStatusReadError = runtimeRead.error;

      const sock = getAvailableSocket(getSocket, whatsapp, typeof getRuntimeStatus === 'function');
      if (whatsapp.botActive && !sock) {
        whatsapp.botStatus = 'DEGRADED';
        whatsapp.botActive = false;
        whatsapp.socketReferenceAvailable = false;
      } else {
        whatsapp.socketReferenceAvailable = Boolean(sock);
      }

      const result = await maintainRentals(() => sock);
      const membership = await processRentalMembershipActions(() => sock, {
        limit: 8,
        connectionStatus: typeof getRuntimeStatus === 'function' ? whatsapp : null,
      });
      const durationMs = Math.max(0, Date.now() - runStartedAt);

      latest.lastRunAt = result.checkedAt;
      latest.lastSuccessAt = result.checkedAt;
      latest.lastDurationMs = durationMs;
      latest.lastError = null;
      latest.consecutiveFailures = 0;
      latest.lastWhatsAppStatus = cloneStatus(whatsapp);
      latest.lastMembershipActions = cloneStatus(membership);

      logger.info(
        {
          ...result,
          process: { status: 'RUNNING', pid: process.pid, uptimeSeconds: Math.floor(process.uptime()) },
          whatsapp,
          scheduler: { active: Boolean(timer), running: true, intervalMs, durationMs },
          membershipActions: membership,
        },
        'Autonomous rental lifecycle maintenance completed',
      );
    })
      .catch(error => {
        latest.lastRunAt = new Date().toISOString();
        latest.lastError = String(error?.message || error).slice(0, 240);
        latest.lastDurationMs = null;
        latest.consecutiveFailures += 1;
        logger.error(
          {
            err: error,
            process: { status: 'RUNNING', pid: process.pid, uptimeSeconds: Math.floor(process.uptime()) },
            whatsapp: cloneStatus(latest.lastWhatsAppStatus),
            scheduler: {
              active: Boolean(timer),
              running: true,
              intervalMs,
              consecutiveFailures: latest.consecutiveFailures,
            },
          },
          'Autonomous rental lifecycle maintenance failed; next cycle will retry',
        );
      })
      .finally(() => {
        running = false;
      });
    return task;
  };

  if (runImmediately) void run();
  timer = setInterval(run, intervalMs);
  timer.unref?.();
  return getRentalSchedulerStatus();
}

export function stopRentalScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
  latest.active = false;
  return getRentalSchedulerStatus();
}

export function getRentalSchedulerStatus() {
  return {
    ...latest,
    active: Boolean(timer),
    running,
    intervalMs,
    lastWhatsAppStatus: cloneStatus(latest.lastWhatsAppStatus),
    lastMembershipActions: cloneStatus(latest.lastMembershipActions),
  };
}
