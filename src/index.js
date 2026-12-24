import 'dotenv/config';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, { DisconnectReason, useMultiFileAuthState, Browsers, fetchLatestWaWebVersion } from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { logger, baileysLogger, configureLogger } from './core/logger.js';
import { loadConfig, getConfig, updateConfig } from './core/config.js';
import { loadStore } from './core/store.js';
import { initializeDatabase } from './core/database.js';
import { loadPlugins, watchSourceFiles } from './core/plugin-loader.js';
import { startAutoPushRuntime } from './core/auto-push-runtime.js';
import { dispatch } from './core/dispatcher.js';
import { initializeCommandGovernor } from './core/command-governor.js';
import { configureMessageMonitor, observeIncomingMessage, observeOutgoingMessage, observeMessageUpdates, observeGroupReceipts, getMessageMonitorStats } from './core/message-monitor.js';
import serializer from './lib/serializ_simple.js';
const { serialize, extendSocket, trackSentMessageId, setOutgoingMessageObserver } = serializer;
import { isVerifiedOwnerMessage } from './core/identity.js';
import { authorizeBotAccess } from './core/permissions.js';
import { isBotPrincipalMessage, isBotSelfControlMessage, isBotSelfControlTokenText } from './core/bot-access-policy.js';
import { isGroupHackSecretCodeText } from './core/secret-code-policy.js';
import { initializeContacts, addContactFromPnJid } from './core/contacts.js';
import { initializeGroupMetadata } from './core/group-metadata.js';
import { resolveMessageSenderPn } from './core/jid-resolution.js';
import { ensureGroupMetadata, hydrateParticipatingGroupsOnce, handleGroupsUpsert, handleGroupsUpdate, handleGroupParticipantsUpdate } from './core/group-runtime.js';
import { resumePendingAI, initializeAIHistoryCache, flushAIPersistenceWrites } from './ai/engine.js';
import { initializeUserProfiles } from './ai/user-profiles.js';
import { initializeProviderKeys } from './ai/providers.js';
import { startModelCatalogScheduler, stopModelCatalogScheduler } from './ai/model-catalog.js';
import { ensureModelCatalogWorkerStarted, startModelCatalogWorkerSupervisor, stopModelCatalogWorkerSupervisor } from './ai/model-catalog-worker-manager.js';
import { getReconnectDelay, getBaileysManagedReconnectDecision, getDisconnectDiagnostics, isValidInternationalNumber, normalizePhoneNumber, shouldRequestPairingCode, shouldStopReconnect, shouldRecoverInvalidSession, shouldResetReconnectAttempt, DEFAULT_RECONNECT_STABLE_WINDOW_MS } from './core/connection-policy.js';
import { normalizeLatestWhatsAppWebVersion, formatWhatsAppWebVersion, shouldRecoverWhatsAppWebVersionAfter405, requiresVerifiedLiveVersionBeforePairing, WHATSAPP_WEB_VERSION_SOURCE, WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS } from './core/whatsapp-web-version-policy.js';
import { clearUncommittedPairingArtifacts, isWhatsAppCredentialsRegistered, isWhatsAppWebSocketOpen, quarantineWhatsAppAuthDirectory, waitForWhatsAppWebSocketStable, PAIRING_REQUEST_MAX_ATTEMPTS, PAIRING_REQUEST_RETRY_DELAY_MS } from './core/whatsapp-auth-recovery.js';
import { evaluateAutomaticRuntimeHandoff, DEFAULT_AUTO_HANDOFF_STABLE_MS } from './core/runtime-handoff-policy.js';
import { startCodeLab, stopCodeLab, prepareCodeLabHandoff, cancelCodeLabHandoff, applyHostPreflightResult } from './runtime/code-lab.js';
import { acquireRuntimeLock } from './runtime/single-instance.js';
import { stopNexoraBootstrapScheduler, runNexoraBootstrap } from './runtime/bootstrap-agent.js';
import { startRentalScheduler, stopRentalScheduler } from './rental/runtime.js';
import { startRentalApiServer, stopRentalApiServer } from './rental/http-api.js';
import { handleGroupWelcome, handleGroupLeave } from './core/group-tools.js';
import { getTenantStatus } from './rental/service.js';
import { startConsciousnessRuntime, stopConsciousnessRuntime } from './runtime/consciousness-runtime.js';
import { initializeKernelTelemetry, recordIncomingMessage, setWhatsAppConnection, flushKernelTelemetry } from './runtime/kernel-telemetry.js';
import { classifyReactionTarget, dispatchWithAutoReaction } from './core/auto-reactions.js';
import { initializeACIE } from './acie/index.js';
import { setLlamaOwnerNotifier } from './ai/llama-runtime.js';
import { launchBackgroundStartupTasks } from './runtime/background-startup.js';
import { createDeferredRuntime } from './runtime/deferred-runtime.js';
import { initializeWhatsAppTrafficGuard, installFetchObserver, pauseWhatsAppOutbound, wrapWhatsAppSocket, runWithOutboundContext, flushWhatsAppTrafficAudit } from './core/whatsapp-traffic-guard.js';
import { readProcessIdentity } from './ai/process-lock.js';
import { evaluateWhatsAppSocketHealth, shouldRecoverMissingWhatsAppSocket, waitForWhatsAppCloseEvent, summarizeEventLoopDelay, DEFAULT_WHATSAPP_WATCHDOG_INTERVAL_MS } from './core/whatsapp-runtime-policy.js';
import { writeWhatsAppRuntimeStatus } from './runtime/whatsapp-runtime-status.js';
import { appendWhatsAppIncident, flushWhatsAppIncidentJournal } from './runtime/whatsapp-incident-journal.js';

setOutgoingMessageObserver(observeOutgoingMessage);

const runtimeLock = await acquireRuntimeLock();
if (!runtimeLock.acquired) {
  process.stderr.write(`[OCHA LIDYA] Runtime sudah berjalan pada PID ${runtimeLock.duplicatePid}; proses kedua ditolak agar socket WhatsApp tidak ganda.\n`);
  process.exit(0);
}

const whatsappEventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
whatsappEventLoopDelay.enable();

await initializeDatabase();
try { await initializeACIE({ logger }); }
catch (error) { logger.error({ err: error }, 'ACIE initialization failed; standard Ocha runtime will continue'); }
await initializeKernelTelemetry();
await loadConfig();
await initializeWhatsAppTrafficGuard({ logger, getPolicy: () => getConfig().whatsappTrafficGuard });
installFetchObserver();
if (getConfig().commandGuard?.antiSpam?.enabled) {
  try {
    const guard = await initializeCommandGovernor();
    logger.info({ active: true, trackedUsers: guard.users }, 'Persistent anti-spam sanction registry warmed');
  } catch (error) {
    logger.warn({ err: error }, 'Anti-spam sanction registry warm-up failed; command governor will retry lazily');
  }
}
// Host provisioning belongs to the optional Code Lab subsystem. Mark the
// main runtime as past preflight so Code Lab cannot synchronously probe or
// install Docker/Podman before the WhatsApp socket is created. The actual host
// check is launched after the first socket attempt, independently.
process.env.OCHA_HOST_PREFLIGHT_COMPLETED = '1';
await initializeContacts();
await initializeGroupMetadata();
await initializeProviderKeys();
try {
  const catalog = await startModelCatalogScheduler({ refreshAtStartup: true });
  logger.info({ active: catalog.active, mode: catalog.mode, checkedAt: catalog.checkedAt, nextRunAt: catalog.nextRunAt, intervalHours: catalog.intervalHours }, 'In-process autonomous AI model catalog scheduler active');
} catch (error) {
  logger.warn({ err: error }, 'In-process AI model catalog scheduler could not initialize; it will retry on the next process start');
}
try {
  startModelCatalogWorkerSupervisor();
  void ensureModelCatalogWorkerStarted()
    .then(worker => logger.info({ active: worker.active, healthy: worker.healthy, state: worker.state, workerStarted: worker.started, workerPid: worker.pid, reason: worker.reason || null, logFile: worker.logFile || null }, 'Detached AI model catalog worker lifecycle checked'))
    .catch(error => logger.warn({ err: error }, 'Detached AI model catalog worker could not start; in-process scheduler remains active'));
} catch (error) {
  logger.warn({ err: error }, 'Detached AI model catalog worker supervisor could not initialize; in-process scheduler remains active');
}
try {
  await initializeAIHistoryCache();
  await initializeUserProfiles();
} catch (error) {
  logger.warn({ err: error }, 'AI history cache warm-up deferred');
}
configureLogger(getConfig().logging);
configureMessageMonitor({ color: getConfig().logging.color });
const whatsappConfig = getConfig().whatsapp;
const AUTH_DIR = whatsappConfig.sessionDir;
const AUTH_MODE = whatsappConfig.authMode;
const PAIRING_NUMBER = normalizePhoneNumber(whatsappConfig.pairingNumber || getConfig().bot.expectedNumber || '');
if (AUTH_MODE === 'pairing' && !isValidInternationalNumber(PAIRING_NUMBER)) {
  throw new Error('whatsapp.pairingNumber harus nomor internasional 8-15 digit tanpa +, spasi, atau tanda baca.');
}
await loadStore();
await loadPlugins();
const autoGitSync = createDeferredRuntime(() => startAutoPushRuntime());

let reconnectTimer;
let restartTimer;
let pendingSourceRestartTimer;
let activeSocket;
let socketGeneration = 0;
let reconnectAttempt = 0;
let startInFlight = false;
let restarting = false;
let shutdownInProgress = false;
let credsSaveQueue = Promise.resolve();
let invalidSessionRecoveryUsed = false;
let authRecoveryInFlight = false;
let whatsappConnectionState = 'disconnected';
let whatsappConnectedAt = 0;
let whatsappConnectionStateSinceAt = Date.now();
let whatsappInterventionRequired = null;
let whatsappLastDisconnect = null;
let whatsappLastInboundAt = null;
let whatsappWatchdogTimer = null;
let whatsappRuntimeHeartbeatTimer = null;
let whatsappWatchdogInFlight = false;
let whatsappSocketRecoveryInFlight = false;
let whatsappStatusWriteQueue = Promise.resolve();
const WHATSAPP_MISSING_SOCKET_GRACE_MS = 10_000;
let whatsappMissingSocketSinceAt = null;
let pendingSourceRestartBatch = null;
const runtimeStartedAt = new Date().toISOString();
const runtimeProcessIdentity = await readProcessIdentity(process.pid);
const AUTH_RECOVERY_LEDGER = path.resolve('data/operations/whatsapp-auth-recovery.json');
const AUTH_RECOVERY_COOLDOWN_MS = 15 * 60_000;
const processedIncoming = new Map();
let waWebVersionPromise;
let negotiatedWaWebVersion = null;
let negotiatedWaWebVersionSource = null;
let waWebVersionRequestSequence = 0;
let waWebVersionAppliedSequence = 0;
let waWeb405RecoveryAttempts = 0;
let waWeb405RecoveryInFlight = false;
let authMaterialObserved = false;


function setWhatsAppInterventionRequired(reason, statusCode = null) {
  whatsappInterventionRequired = {
    active: true,
    reason: String(reason || 'owner_intervention_required').slice(0, 160),
    statusCode: statusCode == null ? null : (Number.isFinite(Number(statusCode)) ? Number(statusCode) : null),
    at: new Date().toISOString()
  };
}

function summarizeWebSocketCloseReason(value) {
  const raw = Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
  const clean = raw.replace(/[\r\n\t\0-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return /^[\x20-\x7e]{1,80}$/.test(clean) ? clean : '[non-text-or-overlong]';
}

function getWhatsAppTransportState(sock = activeSocket) {
  if (!sock?.ws) return null;
  const ws = sock.ws;
  const readyState = typeof ws?.readyState === 'number' && Number.isInteger(ws.readyState) ? ws.readyState : null;
  return {
    isOpen: ws?.isOpen === true || readyState === 1,
    isConnecting: ws?.isConnecting === true || readyState === 0,
    isClosing: ws?.isClosing === true || readyState === 2,
    isClosed: ws?.isClosed === true || readyState === 3,
    readyState,
    socketStatus: sock?.status || (typeof sock?.getStatus === 'function' ? sock.getStatus() : null),
    socketStatus: sock?.status || (typeof sock?.getStatus === 'function' ? sock.getStatus() : null)
  };
}

function currentWhatsAppRuntimeSnapshot() {
  const socket = getWhatsAppTransportState();
  return {
    schemaVersion: 1,
    pid: process.pid,
    processIdentity: runtimeProcessIdentity,
    startedAt: runtimeStartedAt,
    updatedAt: new Date().toISOString(),
    connectionState: whatsappConnectionState,
    connectionStateSinceAt: new Date(whatsappConnectionStateSinceAt).toISOString(),
    connectedAt: whatsappConnectedAt ? new Date(whatsappConnectedAt).toISOString() : null,
    socket,
    socketGeneration,
    reconnectPending: Boolean(reconnectTimer),
    reconnectAttempt,
    startInFlight,
    recoveryInFlight: Boolean(authRecoveryInFlight || waWeb405RecoveryInFlight || whatsappSocketRecoveryInFlight),
    interventionRequired: whatsappInterventionRequired,
    lastDisconnect: whatsappLastDisconnect,
    lastInboundAt: whatsappLastInboundAt,
    processUptimeSeconds: Math.floor(process.uptime()),
    eventLoopDelayMs: summarizeEventLoopDelay(whatsappEventLoopDelay)
  };
}

function persistWhatsAppRuntimeStatus(reason = 'heartbeat') {
  const snapshot = currentWhatsAppRuntimeSnapshot();
  whatsappStatusWriteQueue = whatsappStatusWriteQueue
    .catch(() => {})
    .then(() => writeWhatsAppRuntimeStatus(snapshot))
    .catch(error => logger.warn({ reason, code: error?.code || error?.name || 'UNKNOWN' }, 'WhatsApp runtime status could not be persisted'));
  return whatsappStatusWriteQueue;
}

function recordWhatsAppIncident(event, fields = {}) {
  void appendWhatsAppIncident({ event, ...fields }).catch(error => {
    logger.warn({ event, code: error?.code || error?.name || 'UNKNOWN' }, 'WhatsApp incident journal append failed');
  });
}

async function recoverUnhealthyWhatsAppSocket({ sock, health }) {
  if (whatsappSocketRecoveryInFlight || restarting || shutdownInProgress || whatsappInterventionRequired?.active) return;
  whatsappSocketRecoveryInFlight = true;
  logger.error({
    pid: process.pid,
    generation: socketGeneration,
    healthState: health.state,
    reason: health.reason,
    ageMs: health.ageMs,
    wsState: getWhatsAppTransportState(sock)
  }, 'WhatsApp runtime watchdog detected an unhealthy native WebSocket; bounded socket recovery is starting');
  try {
    if (sock && activeSocket === sock) {
      // sock.end() is event-driven and its return value is not a close promise.
      // Attach the waiter first so an immediate close event cannot be missed.
      const closeEvent = waitForWhatsAppCloseEvent(sock.ev, { timeoutMs: 5_000 });
      try {
        // Baileys owns its internal cleanup; do not mutate auth/session files.
        sock.end?.(new Error(`Ocha WhatsApp watchdog recovery: ${health.reason}`));
      } catch (error) {
        logger.warn({ errorName: error?.name || 'Error', reason: health.reason }, 'Baileys socket.end threw during watchdog recovery');
      }
      const closeResult = await closeEvent;
      // connection.update(close) normally detaches and schedules reconnect.
      // If no close event arrived, fail closed instead of opening a second socket
      // while the previous underlying transport may still exist.
      if (!closeResult.closed && activeSocket === sock) {
        setWhatsAppInterventionRequired(`watchdog_${closeResult.reason}; inspect socket and restart process after review`);
        await persistWhatsAppRuntimeStatus('watchdog-close-event-missing');
        logger.error({ generation: socketGeneration }, 'WhatsApp watchdog could not verify that the old socket closed; automatic replacement is blocked to prevent duplicate sessions');
      }
    } else if (!activeSocket && !reconnectTimer && !startInFlight) {
      scheduleReconnect(0);
    }
  } finally {
    whatsappSocketRecoveryInFlight = false;
    await persistWhatsAppRuntimeStatus('watchdog-recovery-finished');
  }
}

async function runWhatsAppRuntimeWatchdog() {
  if (whatsappWatchdogInFlight || shutdownInProgress || restarting) return;
  whatsappWatchdogInFlight = true;
  try {
    const now = Date.now();
    if (!activeSocket) {
      if (whatsappInterventionRequired?.active || reconnectTimer || startInFlight || authRecoveryInFlight || waWeb405RecoveryInFlight || whatsappSocketRecoveryInFlight) {
        whatsappMissingSocketSinceAt = null;
      } else {
        whatsappMissingSocketSinceAt ??= now;
        if (now - whatsappMissingSocketSinceAt >= WHATSAPP_MISSING_SOCKET_GRACE_MS && shouldRecoverMissingWhatsAppSocket({
          socketPresent: false,
          reconnectPending: Boolean(reconnectTimer),
          startInFlight,
          recoveryInFlight: authRecoveryInFlight || waWeb405RecoveryInFlight || whatsappSocketRecoveryInFlight,
          interventionRequired: Boolean(whatsappInterventionRequired?.active),
          restarting,
          shuttingDown: shutdownInProgress
        })) {
          whatsappMissingSocketSinceAt = null;
          logger.error({ pid: process.pid, graceMs: WHATSAPP_MISSING_SOCKET_GRACE_MS }, 'WhatsApp watchdog found no active socket or reconnect timer; scheduling one bounded connection start');
          scheduleReconnect(0);
        }
      }
      await persistWhatsAppRuntimeStatus('watchdog-no-socket');
      return;
    }

    whatsappMissingSocketSinceAt = null;
    const transport = getWhatsAppTransportState(activeSocket);
    if (transport?.socketStatus === 'reconnecting') {
      await persistWhatsAppRuntimeStatus('watchdog-baileys-managed-reconnect');
      return;
    }

    const health = evaluateWhatsAppSocketHealth({
      socketPresent: true,
      connectionState: whatsappConnectionState,
      stateSinceAt: whatsappConnectionStateSinceAt,
      wsState: transport,
      now
    });
    if (health.action === 'RECOVER') {
      await recoverUnhealthyWhatsAppSocket({ sock: activeSocket, health });
    } else {
      await persistWhatsAppRuntimeStatus(`watchdog-${health.state.toLowerCase()}`);
    }
  } catch (error) {
    logger.warn({ errorName: error?.name || 'Error' }, 'WhatsApp runtime watchdog cycle failed');
  } finally {
    whatsappWatchdogInFlight = false;
  }
}

function startWhatsAppRuntimeMonitoring() {
  clearInterval(whatsappRuntimeHeartbeatTimer);
  clearInterval(whatsappWatchdogTimer);
  void persistWhatsAppRuntimeStatus('runtime-started');
  whatsappRuntimeHeartbeatTimer = setInterval(() => {
    void persistWhatsAppRuntimeStatus('runtime-heartbeat');
  }, 10_000);
  whatsappRuntimeHeartbeatTimer.unref?.();
  whatsappWatchdogTimer = setInterval(() => {
    void runWhatsAppRuntimeWatchdog();
  }, DEFAULT_WHATSAPP_WATCHDOG_INTERVAL_MS);
  whatsappWatchdogTimer.unref?.();
}

async function fetchCompatibleWhatsAppWebVersion({ reason = 'startup' } = {}) {
  const requestSequence = ++waWebVersionRequestSequence;
  try {
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8_000) : undefined;
    const result = await fetchLatestWaWebVersion(signal ? { signal } : {});
    const normalized = normalizeLatestWhatsAppWebVersion(result);
    if (normalized.version) {
      if (requestSequence >= waWebVersionAppliedSequence) {
        negotiatedWaWebVersion = normalized.version;
        negotiatedWaWebVersionSource = normalized.source;
        waWebVersionAppliedSequence = requestSequence;
      }
      logger.info({
        waWebVersion: formatWhatsAppWebVersion(normalized.version),
        source: normalized.source,
        reason,
        requestSequence
      }, 'WhatsApp Web revision tervalidasi dari metadata live');
      return normalized.version;
    }
    logger.warn({ reason, validation: normalized.reason }, 'Revisi WhatsApp Web live tidak dapat diverifikasi; revisi Baileys bawaan tidak akan dianggap sebagai versi terbaru');
  } catch (error) {
    logger.warn({ reason, errorName: error?.name || 'Error', statusCode: Number(error?.output?.statusCode) || null }, 'Pengambilan revisi WhatsApp Web live gagal');
  }
  return null;
}

async function getCompatibleWhatsAppWebVersion() {
  if (!waWebVersionPromise) waWebVersionPromise = fetchCompatibleWhatsAppWebVersion({ reason: 'startup-background-discovery' });
  return waWebVersionPromise;
}

async function refreshCompatibleWhatsAppWebVersion() {
  const version = await fetchCompatibleWhatsAppWebVersion({ reason: 'http-405-client-version-recovery' });
  if (version) waWebVersionPromise = Promise.resolve(version);
  return version;
}

async function recoverWhatsAppWebVersionAfter405({
  socketVersion = null,
  socketVersionSource = null,
  diagnostics = {}
} = {}) {
  if (waWeb405RecoveryInFlight || restarting || shutdownInProgress) return;
  waWeb405RecoveryInFlight = true;
  try {
    if (waWeb405RecoveryAttempts >= WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS) {
      setWhatsAppInterventionRequired('whatsapp_405_revision_recovery_exhausted', 405);
      await persistWhatsAppRuntimeStatus('intervention-required-405');
      logger.error({
        recoveryAttempts: waWeb405RecoveryAttempts,
        maxAttempts: WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
        socketWaWebVersion: formatWhatsAppWebVersion(socketVersion),
        socketWaWebVersionSource: socketVersionSource,
        ...diagnostics
      }, 'WhatsApp masih menolak koneksi dengan 405 setelah batas pemulihan revisi tercapai; reconnect otomatis dihentikan dan seluruh kredensial dipertahankan');
      return;
    }

    const refreshedVersion = await refreshCompatibleWhatsAppWebVersion();
    // A 405 recovery must use a newly fetched live revision. A startup cache is
    // not sufficient evidence after the server has rejected the current socket.
    const candidateVersion = refreshedVersion;
    const candidateSource = refreshedVersion ? WHATSAPP_WEB_VERSION_SOURCE : null;
    const shouldRecover = shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: waWeb405RecoveryAttempts,
      maxAttempts: WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
      currentVersion: socketVersion,
      currentSource: socketVersionSource,
      candidateVersion,
      candidateSource
    });

    if (!shouldRecover) {
      setWhatsAppInterventionRequired('whatsapp_405_no_verified_live_revision', 405);
      await persistWhatsAppRuntimeStatus('intervention-required-405');
      logger.error({
        recoveryAttempts: waWeb405RecoveryAttempts,
        maxAttempts: WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
        socketWaWebVersion: formatWhatsAppWebVersion(socketVersion),
        socketWaWebVersionSource: socketVersionSource,
        candidateWaWebVersion: formatWhatsAppWebVersion(candidateVersion),
        candidateWaWebVersionSource: candidateSource,
        metadataRefreshSucceeded: Boolean(refreshedVersion),
        ...diagnostics
      }, 'HTTP 405 tidak dapat dipulihkan dengan revisi WhatsApp Web baru yang tervalidasi; reconnect otomatis dihentikan dan credentials/session tidak diubah');
      return;
    }

    negotiatedWaWebVersion = candidateVersion;
    negotiatedWaWebVersionSource = candidateSource;
    waWeb405RecoveryAttempts += 1;
    reconnectAttempt = 0;
    logger.warn({
      attempt: waWeb405RecoveryAttempts,
      maxAttempts: WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
      previousVersion: formatWhatsAppWebVersion(socketVersion),
      previousSource: socketVersionSource,
      nextVersion: formatWhatsAppWebVersion(candidateVersion),
      nextSource: candidateSource,
      ...diagnostics
    }, 'HTTP 405 diperlakukan sebagai kemungkinan revisi client_too_old; sesi dipertahankan dan satu reconnect akan memakai revisi WhatsApp Web live yang tervalidasi');
    scheduleReconnect(405);
  } finally {
    waWeb405RecoveryInFlight = false;
  }
}

// Rental scheduler and HTTP dashboard are optional local services; start after the first WhatsApp socket attempt.

function isDuplicateIncoming(key) {
  const id = key?.id;
  if (!id) return false;
  const identity = `${key.remoteJid || ''}:${id}`;
  const now = Date.now();
  const previous = processedIncoming.get(identity);
  if (previous && now - previous < 10 * 60_000) return true;
  processedIncoming.set(identity, now);
  if (processedIncoming.size > 5000) {
    for (const [storedId, timestamp] of processedIncoming) {
      if (now - timestamp > 10 * 60_000 || processedIncoming.size > 4000) processedIncoming.delete(storedId);
      else break;
    }
  }
  return false;
}

let restartBatchInFlight = false;

function runCommand(command, args, { timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: process.cwd(), env: process.env, stdio: 'inherit', windowsHide: true });
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve();
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch {}
      finish(new Error(`${command} exceeded ${timeoutMs} ms`));
    }, timeoutMs);
    timer.unref?.();
    child.once('error', finish);
    child.once('close', (code, signal) => code === 0 ? finish() : finish(new Error(`${command} exited with ${code ?? signal}`)));
  });
}

async function closeSocketForHandoff() {
  const socket = activeSocket;
  activeSocket = undefined;
  if (!socket) return;
  const ws = socket.ws;
  let closeListener;
  const closed = new Promise(resolve => {
    const timer = setTimeout(resolve, 1800);
    closeListener = () => { clearTimeout(timer); resolve(); };
    ws?.once?.('close', closeListener);
    if (ws?.readyState === 3) closeListener();
  });
  try { socket.end?.(new Error('Controlled source update handoff')); }
  catch (error) { logger.warn({ message: error.message }, 'WhatsApp socket close during source handoff failed'); }
  await closed;
  if (closeListener) ws?.removeListener?.('close', closeListener);
}

function mergePendingSourceRestart(current, incoming) {
  const left = Array.isArray(current?.files) ? current.files : [];
  const right = Array.isArray(incoming?.files) ? incoming.files : [incoming?.file].filter(Boolean);
  return {
    files: [...new Set([...left, ...right])],
    requiresInstall: Boolean(current?.requiresInstall || incoming?.requiresInstall),
    requiresRestart: true,
    coreFiles: [...new Set([...(current?.coreFiles || []), ...(incoming?.coreFiles || [])])]
  };
}

function schedulePendingSourceRestart() {
  if (!pendingSourceRestartBatch || pendingSourceRestartTimer || restarting || shutdownInProgress) return;
  if (whatsappConnectionState !== 'open' || !activeSocket?.user?.id || authRecoveryInFlight) return;
  const connectedForMs = whatsappConnectedAt ? Date.now() - whatsappConnectedAt : 0;
  const waitMs = Math.max(0, DEFAULT_AUTO_HANDOFF_STABLE_MS - connectedForMs);
  pendingSourceRestartTimer = setTimeout(() => {
    pendingSourceRestartTimer = undefined;
    if (whatsappConnectionState !== 'open' || !activeSocket?.user?.id || authRecoveryInFlight) return;
    const batch = pendingSourceRestartBatch;
    pendingSourceRestartBatch = null;
    if (batch) void requestControlledRestart(batch);
  }, waitMs);
}

async function requestControlledRestart(batch = {}) {
  if (restarting || shutdownInProgress || restartBatchInFlight) return;
  const files = Array.isArray(batch.files) ? batch.files : [batch.file].filter(Boolean);
  const decision = evaluateAutomaticRuntimeHandoff({
    connectionState: whatsappConnectionState,
    authenticated: Boolean(activeSocket?.user?.id),
    connectedForMs: whatsappConnectedAt ? Date.now() - whatsappConnectedAt : 0,
    fileCount: files.length,
    authRecoveryInProgress: authRecoveryInFlight
  });

  if (!decision.allowed) {
    if (decision.mode === 'manual') {
      logger.warn({ fileCount: files.length, sample: files.slice(0, 12) }, 'Bulk source update detected; automatic handoff is disabled. Keep WhatsApp runtime intact and perform one operator-controlled restart after reviewing the update.');
      return;
    }
    pendingSourceRestartBatch = mergePendingSourceRestart(pendingSourceRestartBatch, batch);
    logger.warn({ reason: decision.reason, fileCount: files.length, connectedForMs: whatsappConnectedAt ? Date.now() - whatsappConnectedAt : 0 }, 'Source handoff deferred; WhatsApp pairing/authentication is protected from process restart');
    schedulePendingSourceRestart();
    return;
  }

  restarting = true;
  restartBatchInFlight = true;
  logger.warn({ pid: process.pid, files, requiresInstall: Boolean(batch.requiresInstall) }, 'A small stable core source update batch was approved for serialized runtime handoff');
  clearTimeout(restartTimer);
  restartTimer = setTimeout(async () => {
    let child;
    try {
      const latestDecision = evaluateAutomaticRuntimeHandoff({
        connectionState: whatsappConnectionState,
        authenticated: Boolean(activeSocket?.user?.id),
        connectedForMs: whatsappConnectedAt ? Date.now() - whatsappConnectedAt : 0,
        fileCount: files.length,
        authRecoveryInProgress: authRecoveryInFlight
      });
      if (!latestDecision.allowed) {
        restarting = false;
        restartBatchInFlight = false;
        pendingSourceRestartBatch = mergePendingSourceRestart(pendingSourceRestartBatch, batch);
        logger.warn({ reason: latestDecision.reason }, 'Source handoff cancelled because WhatsApp state changed before commit');
        schedulePendingSourceRestart();
        return;
      }

      if (batch.requiresInstall) {
        logger.info({ files }, 'Dependency manifest changed; reconciling Node dependencies before restart');
        await runCommand('npm', ['install', '--no-audit', '--no-fund']);
      }

      const publication = await autoGitSync.flush('pre-restart controlled source update');
      const failedPublications = Object.entries(publication || {}).filter(([, result]) => result?.ok === false);
      if (failedPublications.length) {
        logger.warn({ targets: failedPublications.map(([target, result]) => ({ target, reason: result.reason || 'unknown' })) }, 'Source update continues; one or more auto-push lanes remain local and will retry on the next startup/change');
      }

      const hostBootstrapChanged = files.some(file => {
        const relative = path.relative(process.cwd(), path.resolve(file)).replaceAll(path.sep, '/');
        return relative.startsWith('scripts/bootstrap/');
      });
      child = spawn(process.execPath, process.argv.slice(1), {
        cwd: process.cwd(),
        env: {
          ...process.env,
          OCHA_HANDOFF_FROM_PID: String(process.pid),
          OCHA_BOOTSTRAP_HANDOFF_CONSUMED: '0',
          OCHA_HOST_BOOTSTRAP_FORCE: hostBootstrapChanged ? '1' : '0'
        },
        detached: true,
        stdio: 'inherit',
        windowsHide: true
      });

      child.once('error', error => {
        restarting = false;
        restartBatchInFlight = false;
        logger.error({ err: error, files }, 'Replacement process could not be spawned; current process remains active');
      });

      await once(child, 'spawn');
      const handoff = await prepareCodeLabHandoff(child.pid);
      await closeSocketForHandoff();
      await stopConsciousnessRuntime();
      await runtimeLock.release();
      logger.warn({ oldPid: process.pid, replacementPid: child.pid, files, tunnelPreserved: Boolean(handoff.preserved), tunnelPid: handoff.tunnelPid || null }, 'Runtime handoff committed; old process releases its lock before replacement connects');
      child.unref();
      process.exit(0);
    } catch (error) {
      if (child?.pid && child.exitCode === null && child.signalCode === null) {
        try { child.kill('SIGTERM'); } catch {}
        const closeWait = new Promise(resolve => {
          const timer = setTimeout(resolve, 1800);
          child.once('close', () => { clearTimeout(timer); resolve(); });
        });
        await closeWait;
        if (child.exitCode === null && child.signalCode === null) {
          try { child.kill('SIGKILL'); } catch {}
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }
      await cancelCodeLabHandoff().catch(rollbackError => {
        logger.error({ err: rollbackError }, 'Code Lab handoff rollback requires attention');
      });
      try { await startConsciousnessRuntime({ logger }); }
      catch (restartError) { logger.warn({ err: restartError }, 'NADI recovery after failed source handoff did not complete'); }
      restarting = false;
      restartBatchInFlight = false;
      logger.error({ err: error, files }, 'Controlled source update handoff failed; previous runtime ownership was restored where verifiable');
    }
  }, 350);
}

const sourceWatcher = watchSourceFiles({
  onRestartRequired: requestControlledRestart,
  onBatchStart: change => autoGitSync.pause?.(change.file),
  onBatchSettled: batch => autoGitSync.resume?.('source update batch settled', { sync: batch?.accepted !== false })
});



async function persistCleanPairingState(state, saveCreds, statusCode) {
  if (![401, Number(DisconnectReason.connectionClosed ?? 428)].includes(Number(statusCode))) return false;
  await credsSaveQueue;
  const cleared = clearUncommittedPairingArtifacts(state.creds, PAIRING_NUMBER);
  if (!cleared) return false;
  credsSaveQueue = credsSaveQueue
    .then(() => saveCreds())
    .catch(error => logger.error({ code: error?.code || error?.name || 'UNKNOWN' }, 'Failed to persist cleaned provisional WhatsApp pairing state'));
  await credsSaveQueue;
  logger.warn({ statusCode: Number(statusCode) }, 'Only provisional me/pairingCode fields were cleared after an unregistered pairing failure; device identity keys and Signal key shards were preserved.');
  return true;
}

async function quarantineInvalidSessionAndReconnect({ code = 401, diagnostics = {} } = {}) {
  if (authRecoveryInFlight) return;
  authRecoveryInFlight = true;
  recordWhatsAppIncident('auth_quarantine_started', { statusCode: code, reason: 'explicit_logged_out_recovery' });
  try {
    await credsSaveQueue;
    if (restarting || shutdownInProgress || activeSocket) return;
    const result = await quarantineWhatsAppAuthDirectory({
      authDir: AUTH_DIR,
      ledgerPath: AUTH_RECOVERY_LEDGER,
      statusCode: code,
      cooldownMs: AUTH_RECOVERY_COOLDOWN_MS,
      allowedRoot: process.cwd()
    });
    if (!result.quarantined) {
      recordWhatsAppIncident('auth_quarantine_blocked', { statusCode: code, reason: result.reason });
      setWhatsAppInterventionRequired(`whatsapp_auth_recovery_blocked:${result.reason || 'unknown'}`, code);
      await persistWhatsAppRuntimeStatus('intervention-required-auth');
      logger.error({ code, reason: result.reason, cooldownUntil: result.cooldownUntilMs ? new Date(result.cooldownUntilMs).toISOString() : null, backup: result.previousBackup || null, ...diagnostics }, 'WhatsApp rejected authentication again; automatic credential reset is blocked to prevent a pairing loop. Owner action is required.');
      return;
    }
    invalidSessionRecoveryUsed = true;
    recordWhatsAppIncident('auth_quarantine_completed', { statusCode: code, reason: result.reason });
    logger.warn({
      authDir: AUTH_DIR,
      backup: result.backupDir,
      cooldownUntil: new Date(result.cooldownUntilMs).toISOString(),
      ...diagnostics
    }, 'WhatsApp returned definitive logged-out 401. The complete auth directory was quarantined (not destroyed); a clean pairing session will be prepared once.');
    scheduleReconnect(0);
  } catch (error) {
    recordWhatsAppIncident('auth_quarantine_failed', { statusCode: code, reason: error?.code || 'quarantine_error', errorName: error?.name });
    setWhatsAppInterventionRequired('whatsapp_auth_quarantine_failed_credentials_preserved', code);
    await persistWhatsAppRuntimeStatus('intervention-required-auth-error');
    logger.error({ err: error, authDir: AUTH_DIR }, 'Automatic WhatsApp auth quarantine failed; original credentials were retained and automatic reconnect was stopped');
  } finally {
    authRecoveryInFlight = false;
  }
}

function scheduleReconnect(code) {
  // A reconnect is permitted only after the previous socket has been detached.
  // This also blocks late callbacks from a retired socket from creating a second one.
  if (restarting || shutdownInProgress || activeSocket || reconnectTimer) return;
  const delay = getReconnectDelay(reconnectAttempt, code, { restartRequiredCode: DisconnectReason.restartRequired ?? 515 });
  reconnectAttempt += 1;
  logger.warn({ code, attempt: reconnectAttempt, delayMs: delay }, 'Menjadwalkan koneksi ulang WhatsApp');
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    if (restarting || shutdownInProgress || activeSocket) return;
    start().catch(error => {
      logger.error({ err: error }, 'Koneksi ulang gagal');
      scheduleReconnect(error?.output?.statusCode);
    });
  }, delay);
}

async function start() {
  if (restarting || shutdownInProgress || startInFlight || activeSocket) return;
  startInFlight = true;
  let sock;
  try {
    // A 515 restart can arrive just after creds.update. Never load auth state
    // while a preceding saveCreds() write is still pending.
    await credsSaveQueue;
    if (restarting || shutdownInProgress || activeSocket) return;
    await fs.mkdir(AUTH_DIR, { recursive: true, mode: 0o700 });
    await fs.chmod(AUTH_DIR, 0o700).catch(() => {});
    const existingAuthEntries = await fs.readdir(AUTH_DIR).catch(() => []);
    authMaterialObserved = existingAuthEntries.some(name => !name.startsWith('.tmp-') && !name.endsWith('.tmp'));
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    if (restarting || shutdownInProgress || activeSocket) return;
    const requiresVerifiedPairingVersion = requiresVerifiedLiveVersionBeforePairing({
      authMode: AUTH_MODE,
      registered: isWhatsAppCredentialsRegistered(state.creds)
    });

    if (requiresVerifiedPairingVersion) {
      // A newly linked device is particularly sensitive to stale bundled Web
      // revisions: WhatsApp may issue a code but reject registration at the
      // phone-confirmation stage. Wait for the live sw.js revision before the
      // first pairing socket is created; never request a new pairing code on
      // an unverified package-default revision.
      const liveVersion = await getCompatibleWhatsAppWebVersion();
      if (restarting || shutdownInProgress || activeSocket) return;
      if (!liveVersion) {
        // Clear the rejected/failed promise so the next bounded reconnect can
        // make a fresh live-version request instead of reusing a cached null.
        waWebVersionPromise = undefined;
        throw new Error('Verified live WhatsApp Web revision is unavailable. Fresh phone-number pairing is paused to avoid issuing a code with a potentially stale bundled Baileys revision.');
      }
      logger.info({
        waWebVersion: formatWhatsAppWebVersion(liveVersion),
        source: WHATSAPP_WEB_VERSION_SOURCE
      }, 'Fresh phone-number pairing will use a verified live WhatsApp Web revision');
    } else if (!waWebVersionPromise) {
      // Existing registered sessions and QR mode keep the non-blocking startup
      // path. A successful live lookup is applied to the next socket/reconnect.
      void getCompatibleWhatsAppWebVersion().catch(error => {
        logger.warn({ errorName: error?.name || 'Error' }, 'Background WhatsApp Web revision discovery failed');
      });
    }
    if (restarting || shutdownInProgress || activeSocket) return;
    let pairingRequestInFlight = false;
    let pairingCodeIssued = false;
    let pairingRequestRejected = false;
    let pairingAttempts = 0;
    let latestPairingQr = null;
    let internalReconnectScheduled = false;

    const socketOptions = {
      auth: state,
      autoConnect: false,
      reconnect: ctx => {
        const decision = getBaileysManagedReconnectDecision({
          statusCode: ctx.statusCode,
          attempt: ctx.attempt,
          initiatedBy: ctx.initiatedBy,
          pairingCodeIssued,
          registered: isWhatsAppCredentialsRegistered(state.creds)
        });
        internalReconnectScheduled = decision.reconnect;
        if (decision.reconnect) {
          logger.warn({
            statusCode: Number(ctx.statusCode) || null,
            attempt: ctx.attempt,
            delayMs: decision.delayMs,
            reason: decision.reason,
            pairingCodeIssued,
            registered: isWhatsAppCredentialsRegistered(state.creds)
          }, 'Baileys will reconnect the existing WhatsApp socket; Ocha will not construct a replacement socket');
        } else {
          logger.warn({
            statusCode: Number(ctx.statusCode) || null,
            attempt: ctx.attempt,
            reason: decision.reason,
            pairingCodeIssued,
            registered: isWhatsAppCredentialsRegistered(state.creds)
          }, 'Baileys managed reconnect stopped; Ocha will apply the explicit terminal/Owner policy');
        }
        return decision.reconnect ? decision.delayMs : false;
      },
      // Baileys expects a recognized browser name here, not the bot's display name.
      // WhatsApp's phone-number pairing flow accepts canonical values such as Chrome (Ubuntu).
      browser: Browsers.ubuntu('Chrome'),
      logger: baileysLogger,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      connectTimeoutMs: whatsappConfig.connectTimeoutMs,
      defaultQueryTimeoutMs: whatsappConfig.queryTimeoutMs,
      keepAliveIntervalMs: whatsappConfig.keepAliveIntervalMs,
      retryRequestDelayMs: 250,
      getMessage: async () => undefined
    };
    // Keep the first socket attempt non-blocking. If live metadata resolves in
    // the background, subsequent sockets use it. A 405 triggers a bounded
    // refresh/retry below rather than deleting auth state.
    const socketWaWebVersion = negotiatedWaWebVersion ? [...negotiatedWaWebVersion] : null;
    const socketWaWebVersionSource = socketWaWebVersion ? negotiatedWaWebVersionSource : 'baileys-package-default';
    if (socketWaWebVersion) socketOptions.version = socketWaWebVersion;
    sock = makeWASocket(socketOptions);
    let generation = 0;
    let rawWebSocketClose = null;
    if (typeof sock.ws?.on === 'function') {
      // Attach immediately after socket creation so an early close frame is
      // not lost while the runtime applies its socket instrumentation.
      sock.ws.on('close', (closeCode, closeReason) => {
        rawWebSocketClose = {
          code: Number.isFinite(Number(closeCode)) ? Number(closeCode) : null,
          reason: summarizeWebSocketCloseReason(closeReason)
        };
        logger.warn({
          generation,
          websocketCloseCode: rawWebSocketClose.code,
          websocketCloseReason: rawWebSocketClose.reason
        }, 'Underlying WhatsApp WebSocket close frame observed');
      });
    }
    extendSocket(sock);
    await wrapWhatsAppSocket(sock);
    if (restarting || shutdownInProgress) {
      try { sock.end?.(new Error('Runtime is shutting down or restarting')); } catch {}
      return;
    }
    activeSocket = sock;
    if (whatsappConnectionState !== 'connecting') {
      whatsappConnectionState = 'connecting';
      whatsappConnectionStateSinceAt = Date.now();
      setWhatsAppConnection('connecting');
    }
    generation = ++socketGeneration;
    void persistWhatsAppRuntimeStatus('socket-created');
    logger.info({
      pid: process.pid,
      generation,
      browserIdentity: socketOptions.browser,
      autoConnect: socketOptions.autoConnect,
      reconnectMode: 'baileys-managed-single-socket',
      waWebVersion: formatWhatsAppWebVersion(socketWaWebVersion),
      waWebVersionSource: socketWaWebVersionSource
    }, 'WhatsApp socket dibuat dalam proses yang sedang berjalan');

    sock.ev.on('creds.update', () => {
      authMaterialObserved = true;
      // Serialize credential writes to avoid overlapping writes during reconnect/pairing.
      credsSaveQueue = credsSaveQueue
        .then(() => saveCreds())
        .catch(error => logger.error({ err: error }, 'Gagal menyimpan kredensial WhatsApp'));
    });

    sock.ev.on('connection.update', update => {
      if (activeSocket !== sock) {
        logger.debug({ pid: process.pid, generation }, 'Mengabaikan update dari socket WhatsApp yang sudah tidak aktif');
        return;
      }
      const { connection, lastDisconnect, qr, passkeyRequired } = update;
      if (passkeyRequired && AUTH_MODE === 'pairing') {
        pairingRequestRejected = true;
        pairingAttempts = PAIRING_REQUEST_MAX_ATTEMPTS;
        setWhatsAppInterventionRequired('whatsapp_passkey_required_by_server_baileys_cannot_complete', null);
        void persistWhatsAppRuntimeStatus('pairing-passkey-required');
        logger.error({ generation }, 'WhatsApp meminta verifikasi passkey untuk menyelesaikan pairing; Baileys belum mendukung handshake passkey. Pairing tidak akan mengulang kode otomatis.');
      }
      const previousConnection = whatsappConnectionState;
      const connectionAgeAtCloseMs = connection === 'close' && whatsappConnectedAt
        ? Math.max(0, Date.now() - whatsappConnectedAt)
        : null;
      if (connection) {
        if (whatsappConnectionState !== connection) whatsappConnectionStateSinceAt = Date.now();
        whatsappConnectionState = connection;
        if (connection === 'open') {
          whatsappInterventionRequired = null;
          whatsappLastDisconnect = null;
          // Preserve the first OPEN timestamp if Baileys emits duplicate OPEN updates.
          if (previousConnection !== 'open' || !whatsappConnectedAt) whatsappConnectedAt = Date.now();
          schedulePendingSourceRestart();
        } else if (connection === 'close') {
          whatsappConnectedAt = 0;
          clearTimeout(pendingSourceRestartTimer);
          pendingSourceRestartTimer = undefined;
        }
        setWhatsAppConnection(connection);
        void persistWhatsAppRuntimeStatus(`connection-${connection}`);
      }

      if (qr) latestPairingQr = qr;

      if (qr && AUTH_MODE === 'qr') {
        logger.info('Scan QR WhatsApp Ocha Lidya melalui Perangkat tertaut:');
        qrcode.generate(qr, { small: true });
      }

      // The first Baileys QR update is the pairing-flow readiness signal.
      // A generic "connecting" transition is never enough to request a code.
      // After QR readiness, still wait for the underlying WebSocket to remain
      // OPEN for the configured stable window before sending the IQ.
      const registeredSession = isWhatsAppCredentialsRegistered(state.creds);
      const pairingReady = shouldRequestPairingCode({
        authMode: AUTH_MODE,
        registered: registeredSession,
        connection,
        qr,
        pairingRequested: pairingRequestInFlight || pairingCodeIssued || pairingRequestRejected || pairingAttempts >= PAIRING_REQUEST_MAX_ATTEMPTS
      });
      if (pairingReady && !pairingRequestInFlight && !pairingCodeIssued && !pairingRequestRejected && pairingAttempts < PAIRING_REQUEST_MAX_ATTEMPTS) {
        pairingRequestInFlight = true;
        const trigger = 'qr';
        void (async () => {
          let lastError = null;
          for (let attempt = pairingAttempts + 1; attempt <= PAIRING_REQUEST_MAX_ATTEMPTS; attempt += 1) {
            if (attempt > 1) {
              await new Promise(resolve => setTimeout(resolve, PAIRING_REQUEST_RETRY_DELAY_MS));
            }
            const readiness = await waitForWhatsAppWebSocketStable(sock, {
              timeoutMs: Math.min(Math.max(Number(whatsappConfig.connectTimeoutMs) || 20_000, 10_000), 30_000),
              isCurrent: () => activeSocket === sock && !restarting && !shutdownInProgress
            });
            if (!readiness.ready) {
              logger.warn({ trigger, attempt, reason: readiness.reason }, 'Phone-number pairing waits for a stable OPEN WebSocket; no pairing request was sent');
              return;
            }

            if (activeSocket !== sock || restarting || shutdownInProgress) return;
            pairingAttempts = attempt;
            logger.debug({ trigger, attempt, transport: 'websocket-open-stable-5s' }, 'WhatsApp pairing prerequisites passed; requesting one phone-number pairing code');
            try {
              const code = await sock.requestPairingCode(PAIRING_NUMBER);
              if (activeSocket !== sock || restarting || shutdownInProgress) {
                logger.debug('Mengabaikan respons kode pairing dari socket yang sudah tidak aktif');
                return;
              }
              pairingCodeIssued = true;
              logger.info({ phone: `${PAIRING_NUMBER.slice(0, 3)}••••${PAIRING_NUMBER.slice(-3)}` }, 'Kode pairing Ocha Lidya siap; server-side acceptance still requires phone confirmation');
              process.stdout.write(`\n\n OCHA LIDYA PAIRING CODE: ${code}\n`);
              process.stdout.write('Buka WhatsApp > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.\n\n');
              return;
            } catch (error) {
              lastError = error;
              const statusCode = Number(error?.output?.statusCode) || null;
              const serverMessage = String(error?.output?.payload?.message || error?.message || '').slice(0, 160);
              logger.error({ errorName: error?.name || 'Error', statusCode, attempt, serverMessage }, 'Gagal meminta kode pairing WhatsApp');
              if (statusCode !== Number(DisconnectReason.connectionClosed ?? 428)) {
                // Since Baileys 7.2, the request rejects when WhatsApp refuses
                // the code (bad-request/rate-overlimit). Do not keep requesting
                // codes on later QR updates after an explicit server refusal.
                pairingRequestRejected = true;
                pairingAttempts = PAIRING_REQUEST_MAX_ATTEMPTS;
                setWhatsAppInterventionRequired('whatsapp_rejected_pairing_code_request', statusCode);
                void persistWhatsAppRuntimeStatus('pairing-code-request-rejected');
                return;
              }
              if (attempt >= PAIRING_REQUEST_MAX_ATTEMPTS) throw error;

              await persistCleanPairingState(state, saveCreds, statusCode);
              if (!isWhatsAppWebSocketOpen(sock)) {
                logger.warn({ attempt, statusCode }, 'Baileys pairing write failed while WebSocket was closed; the same socket lifecycle will decide recovery');
                return;
              }
              logger.warn({ attempt, retryDelayMs: PAIRING_REQUEST_RETRY_DELAY_MS }, 'Pairing request 428 received while transport remains open; one bounded retry will be attempted after settling');
            }
          }
          if (lastError) throw lastError;
        })().catch(async error => {
          if (activeSocket !== sock || restarting || shutdownInProgress) {
            logger.debug('Mengabaikan kegagalan pairing dari socket yang sudah tidak aktif');
            return;
          }
          const statusCode = Number(error?.output?.statusCode) || null;
          logger.error({ errorName: error?.name || 'Error', statusCode }, 'Pairing code gagal setelah percobaan terbatas; sesi tidak dihapus kecuali WhatsApp kemudian mengirim status logged-out 401');
          if (statusCode === Number(DisconnectReason.connectionClosed ?? 428)) {
            await persistCleanPairingState(state, saveCreds, statusCode).catch(cleanError => {
              logger.error({ code: cleanError?.code || cleanError?.name || 'UNKNOWN' }, 'Failed to clear provisional pairing markers after a closed WebSocket');
            });
          }
          if (latestPairingQr && AUTH_MODE === 'qr') {
            logger.warn('QR login tersedia setelah permintaan pairing gagal; QR hanya ditampilkan ketika authMode=qr.');
            qrcode.generate(latestPairingQr, { small: true });
          }
        }).finally(() => {
          pairingRequestInFlight = false;
        });
      }

      if (connection === 'open') {
        internalReconnectScheduled = false;
        if (activeSocket !== sock || restarting || shutdownInProgress) return;
        setLlamaOwnerNotifier(async text => {
          if (activeSocket !== sock || restarting || shutdownInProgress) throw new Error('WhatsApp owner notification socket is unavailable');
          const owner = String(getConfig().bot.owner || '').replace(/\D/g, '');
          if (!owner) throw new Error('Owner number is not configured in config.js');
          await runWithOutboundContext({ kind: 'background', source: 'llama-owner-notification' }, () => sock.sendMessage(`${owner}@s.whatsapp.net`, { text }));
        });
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
        // Do not reset backoff on the first OPEN event. The counter is reset
        // only after a later disconnect proves this connection passed the
        // configured stable-duration threshold.
        const actual = sock.user?.id?.split(':')[0]?.split('@')[0];
        logger.info({ pid: process.pid, generation, bot: actual, expected: getConfig().bot.expectedNumber, groupMute: getConfig().features.groupsMuted ? 'ON' : 'OFF', messageMonitor: getMessageMonitorStats() }, 'Ocha Lidya connected');
        void runWithOutboundContext({ kind: 'background', source: 'pending-ai-recovery' }, () => resumePendingAI(sock)).catch(error => logger.error({ err: error }, 'AI checkpoint recovery failed')); 
        void hydrateParticipatingGroupsOnce(sock).catch(error => logger.warn({ err: error }, 'Group cache bootstrap failed'));
        if (actual && actual !== getConfig().bot.expectedNumber) {
          logger.warn('Nomor bot aktual berbeda dari EXPECTED_BOT_NUMBER. Periksa akun yang dipasangkan.');
        }
      }

      if (connection === 'close') {
        // Baileys emits this update before afterConnectionEnded() invokes its reconnect policy.
        // Defer one event-loop turn (not just a microtask) so sock.status is already 'reconnecting'.
        setImmediate(() => {
        whatsappConnectionState = 'closed';
        whatsappConnectedAt = 0;
        clearTimeout(pendingSourceRestartTimer);
        pendingSourceRestartTimer = undefined;
        if (restarting || shutdownInProgress) {
          activeSocket = undefined;
          return;
        }
        const disconnectError = lastDisconnect?.error;
        const code = disconnectError?.output?.statusCode;
        const diagnostics = getDisconnectDiagnostics(disconnectError, code);
        whatsappLastDisconnect = {
          at: new Date().toISOString(),
          ...diagnostics,
          statusCode: code == null ? null : (Number.isFinite(Number(code)) ? Number(code) : null),
          message: String(disconnectError?.message || 'connection_closed').replace(/[\r\n]+/g, ' ').slice(0, 180)
        };
        const registeredSession = isWhatsAppCredentialsRegistered(state.creds);
        const interruptedPairing = AUTH_MODE === 'pairing' && pairingCodeIssued && !registeredSession;
        if (shouldResetReconnectAttempt({ connectedForMs: connectionAgeAtCloseMs })) {
          const previousAttempt = reconnectAttempt;
          reconnectAttempt = 0;
          logger.info({ generation, connectedForMs: connectionAgeAtCloseMs, stableWindowMs: DEFAULT_RECONNECT_STABLE_WINDOW_MS, previousReconnectAttempt: previousAttempt }, 'Reconnect backoff reset after a stable WhatsApp connection');
        }
        recordWhatsAppIncident('connection_closed', { statusCode: code, generation, reason: diagnostics?.disconnectReason || diagnostics?.location || 'connection_closed', errorName: disconnectError?.name });
        void persistWhatsAppRuntimeStatus('connection-closed');
        logger.warn({
          pid: process.pid,
          generation,
          waWebVersion: formatWhatsAppWebVersion(socketWaWebVersion),
          waWebVersionSource: socketWaWebVersionSource,
          websocketCloseCode: rawWebSocketClose?.code ?? null,
          websocketCloseReason: rawWebSocketClose?.reason ?? null,
          ...diagnostics
        }, 'Koneksi WhatsApp terputus');

        const managedReconnect = internalReconnectScheduled || sock.status === 'reconnecting';
        if (managedReconnect) {
          internalReconnectScheduled = true;
          whatsappConnectionState = 'connecting';
          whatsappConnectionStateSinceAt = Date.now();
          setWhatsAppConnection('connecting');
          void persistWhatsAppRuntimeStatus('baileys-managed-reconnect');
          logger.warn({
            generation,
            code: Number(code) || null,
            socketStatus: sock.status || null,
            pairingCodeIssued,
            registered: registeredSession
          }, 'Baileys mempertahankan socket yang sama dan sedang melakukan reconnect internal; tidak membuat socket pengganti');
          return;
        }

        activeSocket = undefined;
        if ([401, 403, 440].includes(Number(code))) {
          void pauseWhatsAppOutbound(`WhatsApp connection rejected/replaced (${Number(code)}); owner review required`, { kind: 'connection_rejected', source: 'connection.update', statusCode: Number(code) }).catch(error => {
            logger.error({ code: error?.code || error?.name || 'UNKNOWN' }, 'Failed to persist outbound pause after WhatsApp connection rejection');
          });
        }

        if (interruptedPairing) {
          // Never create another socket/code after WhatsApp rejected or the
          // transport dropped an unregistered phone-number pairing attempt.
          // Clear only matching provisional markers on 401/428; keep all
          // identity keys and Signal key shards intact.
          const cleanup = [401, Number(DisconnectReason.connectionClosed ?? 428)].includes(Number(code))
            ? persistCleanPairingState(state, saveCreds, code)
            : Promise.resolve(false);
          void Promise.resolve(cleanup).then(cleared => {
            const reason = Number(code) === 401
              ? 'phone rejected the unregistered pairing attempt'
              : Number(code) === Number(DisconnectReason.connectionClosed ?? 428)
                ? 'transport closed before the companion was registered'
                : 'pairing socket closed before registration';
            setWhatsAppInterventionRequired(cleared || ![401, 428].includes(Number(code))
              ? 'pairing_failed_before_registration_owner_restart_required'
              : 'pairing_provisional_state_cleanup_failed', code);
            void persistWhatsAppRuntimeStatus('pairing-waiting-for-owner');
            logger.error({
              generation, code, reason, provisionalMarkersCleared: Boolean(cleared),
              websocketCloseCode: rawWebSocketClose?.code ?? null,
              websocketCloseReason: rawWebSocketClose?.reason ?? null
            }, 'Automatic code rotation is disabled. Pairing gagal sebelum perangkat terdaftar; Owner harus meninjau koneksi sebelum memulai pairing baru.');
          }).catch(error => {
            setWhatsAppInterventionRequired('pairing_provisional_state_cleanup_failed', code);
            void persistWhatsAppRuntimeStatus('intervention-required-pairing-cleanup');
            logger.error({ code: error?.code || error?.name || 'UNKNOWN' }, 'Gagal membersihkan marker pairing sementara; rotasi kode otomatis dihentikan');
          });
          return;
        }

        const hasPartialAuthState = authMaterialObserved || Boolean(state.creds?.me?.id || state.creds?.pairingCode);
        if (shouldRecoverInvalidSession({
          code,
          authMode: AUTH_MODE,
          recoverEnabled: whatsappConfig.recoverInvalidSession,
          registered: registeredSession,
          hasAuthMaterial: hasPartialAuthState,
          recoveryUsed: invalidSessionRecoveryUsed
        })) {
          void quarantineInvalidSessionAndReconnect({ code, diagnostics }).catch(error => {
            logger.error({ err: error, authDir: AUTH_DIR }, 'Pemulihan sesi gagal; sesi lama tetap dipertahankan');
          });
          return;
        }

        if (Number(code) === 405) {
          void recoverWhatsAppWebVersionAfter405({
            socketVersion: socketWaWebVersion,
            socketVersionSource: socketWaWebVersionSource,
            diagnostics
          }).catch(error => {
            logger.error({ errorName: error?.name || 'Error' }, 'Pemulihan revisi WhatsApp Web setelah 405 gagal; auth state tetap dipertahankan');
          });
          return;
        }

        if (shouldStopReconnect(code, {
          loggedOutCode: DisconnectReason.loggedOut ?? 401,
          forbiddenCode: DisconnectReason.forbidden ?? 403,
          multideviceMismatchCode: DisconnectReason.multideviceMismatch ?? 411,
          connectionReplacedCode: DisconnectReason.connectionReplaced ?? 440,
          badSessionCode: DisconnectReason.badSession ?? 500
        })) {
          setWhatsAppInterventionRequired(`whatsapp_disconnect_requires_owner_review:${Number(code) || 'unknown'}`, code);
          void persistWhatsAppRuntimeStatus('intervention-required-terminal-disconnect');
          const message = Number(code) === Number(DisconnectReason.connectionReplaced ?? 440)
            ? 'Sesi WhatsApp digantikan koneksi lain (440). Reconnect otomatis dihentikan; periksa apakah ada instance kedua yang memakai auth directory yang sama.'
            : Number(code) === Number(DisconnectReason.forbidden ?? 403)
              ? 'WhatsApp menolak handshake (403). Kredensial TIDAK dihapus karena 403 bukan bukti bahwa creds.json rusak; periksa status akun, linked devices, jaringan, dan client compatibility.'
              : Number(code) === Number(DisconnectReason.badSession ?? 500)
                ? 'WhatsApp melaporkan bad session (500). Kredensial dipertahankan untuk pemeriksaan; jangan menghapus otomatis tanpa alasan 401 yang definitif.'
                : 'Sesi WhatsApp memerlukan tindakan pengguna. Kredensial dipertahankan; status koneksi ini tidak mengizinkan penghapusan auth state.';
          logger.error({ code, authDir: AUTH_DIR, registered: registeredSession, ...diagnostics }, message);
          return;
        }
        // 515 is expected after a successful QR/pairing handshake; reconnect immediately.
        scheduleReconnect(code);
        });
        return;
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const raw of messages) {
        if (!raw.message || raw.key.remoteJid === 'status@broadcast' || isDuplicateIncoming(raw.key)) continue;
        try {
          const isGroup = raw.key.remoteJid?.endsWith('@g.us') || false;
          const senderPn = await resolveMessageSenderPn(sock, raw.key, isGroup, { ownerNumber: getConfig().bot.owner });
          const message = serialize(sock, raw);
          if (senderPn) {
            message.sender = senderPn;
            message.senderPn = senderPn;
            if (message.identity?.sender) {
              message.identity.sender.jidPn = senderPn;
              message.identity.sender.normalizedJid = senderPn;
              if (!message.isGroup) {
                message.identity.chat.jidPn = senderPn;
                message.identity.chat.normalizedJid = senderPn;
              }
            }
          }
          message.isOwner = isVerifiedOwnerMessage({ ...message, senderPn }, getConfig().bot.owner);
          const botSentMessage = typeof serializer.isBotSentMessage === 'function'
            ? serializer.isBotSentMessage(message.id) === true
            : true;
          message.isBotPrincipal = isBotPrincipalMessage(message, botSentMessage);

          // Prefixless recovery token: only a manually-authored message from
          // the bot account's own private self-chat can restore SELF. A user
          // copying the token, a group message, or a runtime-generated echo
          // cannot activate this path. The transition itself is silent.
          if (isBotSelfControlTokenText(message.body)) {
            if (isBotSelfControlMessage(message)) {
              const previousMode = getConfig().mode;
              await updateConfig(current => { current.mode = 'self'; }, {
                actor: 'bot:self-control',
                reason: 'authenticated bot self-chat control token restored SELF mode'
              });
              logger.warn({ previousMode, nextMode: getConfig().mode, messageId: message.id || null }, 'Bot self-control restored SELF access mode');
            } else {
              logger.debug({ messageId: message.id || null, fromMe: Boolean(message.fromMe), isGroup: Boolean(message.isGroup) }, 'Prefixless bot control token rejected by origin policy');
            }
            continue;
          }

          logger.debug({
            messageId: message.id,
            ownerVerified: message.isOwner,
            senderPnResolved: Boolean(senderPn),
            senderIsLid: String(raw.key.participant || raw.key.remoteJid || '').endsWith('@lid'),
            isGroup: message.isGroup,
            fromMe: Boolean(message.fromMe),
            quotedMessageId: message.quoted?.key?.id || null,
            quotedType: message.quoted?.type || null,
            quotedTextLength: String(message.quoted?.text || '').length
          }, 'Incoming sender identity verified from WhatsApp metadata');
          const accessPolicy = authorizeBotAccess(message, getConfig());
          if (!accessPolicy.ok) {
            logger.debug({ mode: accessPolicy.mode, reason: accessPolicy.reason, messageId: message.id || null }, 'Inbound message ignored by bot-wide access mode');
            continue;
          }

          // Secret Group Hack trigger: exact raw message only, no command prefix.
          // It is accepted only from the verified Owner and only inside a group.
          // Internally it routes to the existing hidden .g.h plugin contract.
          const isGroupHackTrigger = isGroupHackSecretCodeText(message.body);
          if (isGroupHackTrigger && !message.isOwner) {
            logger.debug({ messageId: message.id || null }, 'Secret group trigger rejected: sender is not verified Owner');
            continue;
          }
          if (isGroupHackTrigger && !message.isGroup) {
            await message.reply('Kode rahasia `_<g.h>` hanya berlaku di dalam grup WhatsApp.');
            continue;
          }
          const originalBody = message.body;
          if (isGroupHackTrigger) message.body = '.g.h';
          whatsappLastInboundAt = new Date().toISOString();
          observeIncomingMessage(message);
          if (!message.fromMe) recordIncomingMessage({ isGroup: Boolean(message.isGroup) });
          if (message.fromMe && !message.isOwner && !message.isBotPrincipal) continue;
          if (!message.fromMe && senderPn) await addContactFromPnJid(senderPn);
          if (message.isGroup) await ensureGroupMetadata(sock, message.chat);
          const reactionMode = classifyReactionTarget(sock, message);
          try {
            await runWithOutboundContext({ kind: 'inbound', source: isGroupHackTrigger ? 'secret-code:g.h' : 'whatsapp-inbound-message', inbound: true, owner: message.isOwner }, () => dispatchWithAutoReaction(sock, message, () => dispatch(sock, message), reactionMode));
          } finally {
            if (isGroupHackTrigger) message.body = originalBody;
          }
        } catch (error) {
          logger.error({ err: error }, 'Message pipeline failed');
        }
      }
    });

    sock.ev.on('groups.upsert', payload => {
      void handleGroupsUpsert(sock, payload).catch(error => logger.error({ err: error }, 'Group upsert cache failed'));
    });
    sock.ev.on('groups.update', payload => {
      void handleGroupsUpdate(sock, payload).catch(error => logger.error({ err: error }, 'Group metadata event cache failed'));
    });
    sock.ev.on('group-participants.update', update => {
      void (async () => {
        await handleGroupParticipantsUpdate(sock, update);
        const action = update?.action === 'leave' ? 'remove' : update?.action;
        if (action === 'add' || action === 'remove') {
          const rental = await getTenantStatus(update.id);
          if (rental.status === 'active') {
            const isJoin = action === 'add';
            await runWithOutboundContext({
              kind: 'background',
              source: isJoin ? 'group-membership-welcome' : 'group-membership-leave'
            }, () => isJoin
              ? handleGroupWelcome(sock, update.id, update.participants || [], 'add')
              : handleGroupLeave(sock, update.id, update.participants || [], 'remove'));
          }
        }
      })().catch(error => logger.error({ err: error, groupId: update?.id }, 'Group participant cache/welcome handling failed'));
    });

    sock.ev.on('messages.update', updates => {
      for (const update of updates) if (update.key?.id) trackSentMessageId(update.key.id);
      observeMessageUpdates(updates);
    });
    sock.ev.on('message-receipt.update', updates => {
      observeGroupReceipts(updates);
    });

    // Baileys 7.1+ owns reconnect on this persistent socket. Start only after
    // all event handlers are attached; do not await the login promise because
    // optional Ocha services must continue booting while the phone confirms.
    if (typeof sock.connect !== 'function') {
      throw new Error('Baileys 7.3 managed lifecycle is unavailable: sock.connect() is missing');
    }
    void Promise.resolve().then(() => sock.connect()).then(() => {
      logger.info({ generation, socketStatus: sock.status || 'open' }, 'Baileys managed connect promise resolved');
    }).catch(error => {
      logger.warn({
        generation,
        statusCode: Number(error?.output?.statusCode) || null,
        errorName: error?.name || 'Error'
      }, 'Baileys managed connect promise ended; connection.update and the managed reconnect policy own lifecycle recovery');
    });
  } catch (error) {
    if (activeSocket === sock) activeSocket = undefined;
    try { sock?.end?.(error); } catch {}
    throw error;
  } finally {
    startInFlight = false;
  }
}

async function shutdownRuntime(signal, exitCode = 0) {
  if (shutdownInProgress) return;
  shutdownInProgress = true;
  logger.warn({ signal }, 'Shutting down Ocha runtime and temporary Code Lab sessions');
  whatsappInterventionRequired = { active: false, reason: `process_shutdown:${signal}`, statusCode: null, at: new Date().toISOString() };
  clearInterval(whatsappWatchdogTimer);
  clearInterval(whatsappRuntimeHeartbeatTimer);
  await persistWhatsAppRuntimeStatus('runtime-stopping');
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  clearTimeout(restartTimer);
  const socketToClose = activeSocket;
  activeSocket = undefined;
  try { socketToClose?.end?.(new Error(`Process shutdown: ${signal}`)); } catch {}
  stopModelCatalogScheduler();
  stopModelCatalogWorkerSupervisor();
  stopRentalScheduler();
  try { await stopRentalApiServer(); } catch (error) { logger.warn({ err: error }, 'Rental API shutdown cleanup failed'); }
  stopNexoraBootstrapScheduler();
  try { await stopConsciousnessRuntime(); }
  catch (error) { logger.warn({ message: error.message }, 'NADI shutdown cleanup failed'); }
  try { await sourceWatcher.close(); } catch {}
  try { await autoGitSync.close(); } catch {}
  try { await stopCodeLab(); }
  catch (error) { logger.error({ message: error.message }, 'Code Lab shutdown cleanup failed'); }
  try { await flushAIPersistenceWrites({ timeoutMs: 10_000 }); }
  catch (error) { logger.warn({ err: error }, 'Deferred AI persistence could not be fully flushed during shutdown'); }
  try { await flushKernelTelemetry(); }
  catch (error) { logger.warn({ message: error.message }, 'Kernel telemetry could not be flushed during shutdown'); }
  try { await flushWhatsAppTrafficAudit(); }
  catch (error) { logger.warn({ message: error.message }, 'WhatsApp traffic audit could not be flushed during shutdown'); }
  try { await flushWhatsAppIncidentJournal(); }
  catch (error) { logger.warn({ code: error?.code || error?.name || 'UNKNOWN' }, 'WhatsApp incident journal could not be flushed during shutdown'); }
  try { await runtimeLock.release(); }
  catch (error) { logger.error({ message: error.message }, 'Runtime instance lock release failed'); }
  whatsappInterventionRequired = null;
  await persistWhatsAppRuntimeStatus('runtime-stopped');
  whatsappEventLoopDelay.disable();
  process.exit(exitCode);
}

process.once('SIGINT', () => { void shutdownRuntime('SIGINT', 0); });
process.once('SIGTERM', () => { void shutdownRuntime('SIGTERM', 0); });
process.once('SIGHUP', () => { void shutdownRuntime('SIGHUP', 0); });
process.on('unhandledRejection', error => logger.error({ err: error }, 'Unhandled rejection'));
process.on('uncaughtException', error => {
  logger.fatal({ err: error }, 'Uncaught exception');
  void shutdownRuntime('uncaughtException', 1);
});

startWhatsAppRuntimeMonitoring();
start().catch(error => {
  logger.error({ err: error }, 'WhatsApp socket startup failed; bounded reconnect policy will retry transient errors');
  scheduleReconnect(error?.output?.statusCode);
}).then(() => {
  // WhatsApp connection is now being attempted. Optional services must never
  // hold the transport startup path or prevent one another from initializing.
  launchBackgroundStartupTasks([
    {
      name: 'Ocha and AC Git synchronization',
      run: () => autoGitSync.start(),
      onSuccess: () => logger.info({ state: autoGitSync.status }, 'Optional Git synchronization runtime initialized')
    },
    {
      name: 'Rental expiry scheduler',
      run: () => startRentalScheduler(() => activeSocket, { intervalMs: 60_000, runImmediately: true, getRuntimeStatus: () => currentWhatsAppRuntimeSnapshot() })
    },
    {
      name: 'Rental dashboard API',
      run: async () => {
        const result = await startRentalApiServer({ logger });
        if (result.active) logger.info({ ...result }, 'Rental dashboard API initialized');
        return result;
      }
    },
    {
      name: 'Nexora host preflight',
      run: async () => {
        const result = await runNexoraBootstrap(getConfig().codeLab);
        applyHostPreflightResult(result || {});
        return result;
      }
    },
    {
      name: 'NADI consciousness sidecar',
      run: async () => {
        const result = await startConsciousnessRuntime({ logger });
        if (!result.ready) throw Object.assign(new Error('NADI health check did not become ready'), { code: 'NADI_NOT_READY' });
        return result;
      },
      onSuccess: result => logger.info({ ready: result.ready, heartbeatMs: result.heartbeatMs }, 'Ocha operational self-state / NADI runtime initialized')
    },
    {
      name: 'Nexora Code Lab gateway',
      run: () => startCodeLab(),
      onSuccess: result => {
        if (result?.enabled) logger.info({ gateway: result.gateway, maxConcurrent: result.maxConcurrent }, 'Nexora Code Lab initialized');
      }
    }
  ], { logger });
});
