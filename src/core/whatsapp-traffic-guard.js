import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let stateFile = path.join(ROOT, 'data', 'operations', 'whatsapp-outbound-guard.json');
let auditFile = path.join(ROOT, 'data', 'operations', 'whatsapp-traffic.jsonl');
const WINDOW_MS = 60_000;
const MAX_TRACKED_DESTINATIONS = 10_000;
const MAX_RECENT_EVENTS = 500;
const AUDIT_MAX_BYTES = 5 * 1024 * 1024;
const SOCKET_GUARD = Symbol.for('ocha.whatsappTrafficGuard.installed');
const contextStorage = new AsyncLocalStorage();
const transportStorage = new AsyncLocalStorage();
const processSalt = crypto.randomBytes(32);

const DEFAULT_POLICY = Object.freeze({
  enabled: true,
  maxGlobalPerMinute: 45,
  maxPerChatPerMinute: 8,
  maxUnattributedPerMinute: 4,
  duplicateWindowMs: 20_000,
  autoPauseOnRateLimit: true,
  rateLimitCooldownMs: 30 * 60_000,
  fetchWarnPerHostPerMinute: 45,
  fetchWarnGlobalPerMinute: 180,
});

let logger = console;
let getPolicy = () => DEFAULT_POLICY;
let initialized = false;
let stateLoadPromise;
let auditQueue = Promise.resolve();
let statePersistQueue = Promise.resolve();
let guardState = {
  manualPaused: false,
  pauseUntil: 0,
  pauseReason: null,
  pauseKind: null,
  pausedAt: null,
  lastPauseReason: null,
  lastPauseKind: null,
  lastPauseAt: null,
  lastPauseSource: null,
  lastPauseStatusCode: null,
  lastTransition: 'unknown',
  lastTransitionAt: null,
  updatedAt: null,
};
let fetchInstalled = false;
let originalFetch = null;

const outboundEvents = [];
const destinationEvents = new Map();
const duplicateFingerprints = new Map();
const fetchEvents = [];
const taskStats = new Map();
const alerts = [];
const alertCooldowns = new Map();
const counters = { attempted: 0, sent: 0, suppressed: 0, failed: 0, autoPaused: 0, fetches: 0, taskRuns: 0 };

function clamp(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : fallback;
}

function policySnapshot() {
  let supplied = {};
  try {
    supplied = getPolicy?.() || {};
  } catch {}
  return {
    enabled: supplied.enabled !== false,
    maxGlobalPerMinute: clamp(supplied.maxGlobalPerMinute, 5, 300, DEFAULT_POLICY.maxGlobalPerMinute),
    maxPerChatPerMinute: clamp(supplied.maxPerChatPerMinute, 1, 60, DEFAULT_POLICY.maxPerChatPerMinute),
    maxUnattributedPerMinute: clamp(supplied.maxUnattributedPerMinute, 1, 30, DEFAULT_POLICY.maxUnattributedPerMinute),
    duplicateWindowMs: clamp(supplied.duplicateWindowMs, 0, 300_000, DEFAULT_POLICY.duplicateWindowMs),
    autoPauseOnRateLimit: supplied.autoPauseOnRateLimit !== false,
    rateLimitCooldownMs: clamp(
      supplied.rateLimitCooldownMs,
      60_000,
      24 * 60 * 60_000,
      DEFAULT_POLICY.rateLimitCooldownMs,
    ),
    fetchWarnPerHostPerMinute: clamp(
      supplied.fetchWarnPerHostPerMinute,
      5,
      1000,
      DEFAULT_POLICY.fetchWarnPerHostPerMinute,
    ),
    fetchWarnGlobalPerMinute: clamp(
      supplied.fetchWarnGlobalPerMinute,
      20,
      5000,
      DEFAULT_POLICY.fetchWarnGlobalPerMinute,
    ),
  };
}

function safeContext() {
  const context = contextStorage.getStore() || {};
  return {
    kind: String(context.kind || 'unattributed').slice(0, 32),
    source: String(context.source || 'unattributed-background').slice(0, 80),
    command: context.command ? String(context.command).slice(0, 48) : null,
    owner: context.owner === true,
    inbound: context.inbound === true,
  };
}

export function runWithOutboundContext(context, operation) {
  if (typeof operation !== 'function') throw new TypeError('Outbound context requires an operation function');
  return contextStorage.run({ ...safeContext(), ...(context || {}) }, operation);
}

function destinationRef(jid) {
  return crypto
    .createHmac('sha256', processSalt)
    .update(String(jid || 'unknown'))
    .digest('hex')
    .slice(0, 12);
}

function messageSummary(payload) {
  if (!payload || typeof payload !== 'object')
    return { type: typeof payload, size: 0, fingerprintInput: String(payload ?? '') };
  const keys = Object.keys(payload).sort();
  const type = keys[0] || 'unknown';
  let text = '';
  for (const key of ['text', 'caption', 'conversation', 'extendedTextMessage']) {
    const value = payload[key];
    if (typeof value === 'string') text += value;
    else if (value && typeof value.text === 'string') text += value.text;
  }
  const quotedId = payload?.react?.key?.id || payload?.delete?.id || '';
  const fingerprintInput = JSON.stringify({
    keys,
    type,
    text: text.slice(0, 6000),
    quotedId: String(quotedId).slice(0, 100),
  });
  return { type, size: Buffer.byteLength(fingerprintInput), fingerprintInput };
}

function trimRecent(now = Date.now()) {
  while (outboundEvents.length && now - outboundEvents[0].at > WINDOW_MS) outboundEvents.shift();
  while (outboundEvents.length > 10_000) outboundEvents.shift();
  while (fetchEvents.length && now - fetchEvents[0].at > WINDOW_MS) fetchEvents.shift();
  while (fetchEvents.length > 5_000) fetchEvents.shift();
  for (const [key, events] of destinationEvents) {
    const kept = events.filter(event => now - event.at <= WINDOW_MS);
    if (kept.length) destinationEvents.set(key, kept);
    else destinationEvents.delete(key);
  }
  for (const [key, expiry] of duplicateFingerprints) if (expiry <= now) duplicateFingerprints.delete(key);
  for (const [key, at] of alertCooldowns) if (now - at > 24 * 60 * 60_000) alertCooldowns.delete(key);
  for (const [key, stat] of taskStats) {
    if (now - (stat.lastFinishedAt || stat.lastStartedAt || now) > 7 * 24 * 60 * 60_000 && !stat.running)
      taskStats.delete(key);
  }
  while (alerts.length > MAX_RECENT_EVENTS) alerts.shift();
  while (destinationEvents.size > MAX_TRACKED_DESTINATIONS)
    destinationEvents.delete(destinationEvents.keys().next().value);
}

function audit(event) {
  const row = JSON.stringify({ at: new Date().toISOString(), ...event }) + '\n';
  auditQueue = auditQueue
    .then(async () => {
      await fs.mkdir(path.dirname(auditFile), { recursive: true, mode: 0o700 });
      await fs.chmod(path.dirname(auditFile), 0o700).catch(() => {});
      try {
        const stat = await fs.stat(auditFile);
        if (stat.size > AUDIT_MAX_BYTES) {
          await fs.rename(auditFile, `${auditFile}.1`).catch(() => {});
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      await fs.appendFile(auditFile, row, { mode: 0o600 });
      await fs.chmod(auditFile, 0o600).catch(() => {});
    })
    .catch(error => {
      logger?.warn?.(
        { code: error?.code || error?.name || 'AUDIT_WRITE_FAILED' },
        'WhatsApp traffic audit could not be persisted',
      );
    });
}

function addAlert(code, detail = {}) {
  const alert = { at: new Date().toISOString(), code, ...detail };
  alerts.push(alert);
  while (alerts.length > MAX_RECENT_EVENTS) alerts.shift();
  const key = `${code}:${detail.source || 'system'}:${detail.chatRef || detail.host || ''}`;
  const previous = alertCooldowns.get(key) || 0;
  if (Date.now() - previous < 60_000) return;
  alertCooldowns.set(key, Date.now());
  logger?.warn?.(detail, `WhatsApp traffic guard: ${code}`);
  audit({ event: 'alert', ...alert });
}

async function loadGuardState() {
  if (initialized) return;
  if (!stateLoadPromise) {
    stateLoadPromise = (async () => {
      try {
        const parsed = JSON.parse(await fs.readFile(stateFile, 'utf8'));
        const pauseUntil = Math.max(0, Number(parsed.pauseUntil) || 0);
        const manualPaused = parsed.manualPaused === true;
        const pauseReason = parsed.pauseReason ? String(parsed.pauseReason).slice(0, 120) : null;
        const pausedAt = parsed.pausedAt || (manualPaused || pauseUntil > Date.now() ? parsed.updatedAt || null : null);
        const pauseKind = parsed.pauseKind
          ? String(parsed.pauseKind).slice(0, 40)
          : manualPaused
            ? 'legacy_unknown'
            : pauseUntil > Date.now()
              ? 'legacy_cooldown'
              : null;
        guardState = {
          manualPaused,
          pauseUntil,
          pauseReason,
          pauseKind,
          pausedAt,
          lastPauseReason: parsed.lastPauseReason ? String(parsed.lastPauseReason).slice(0, 120) : pauseReason,
          lastPauseKind: parsed.lastPauseKind ? String(parsed.lastPauseKind).slice(0, 40) : pauseKind,
          lastPauseAt: parsed.lastPauseAt || pausedAt,
          lastPauseSource: parsed.lastPauseSource ? String(parsed.lastPauseSource).slice(0, 80) : null,
          lastPauseStatusCode:
            parsed.lastPauseStatusCode != null && Number.isInteger(Number(parsed.lastPauseStatusCode))
              ? Number(parsed.lastPauseStatusCode)
              : null,
          lastTransition: parsed.lastTransition
            ? String(parsed.lastTransition).slice(0, 32)
            : manualPaused || pauseUntil > Date.now()
              ? 'paused'
              : 'unknown',
          lastTransitionAt: parsed.lastTransitionAt || pausedAt || parsed.updatedAt || null,
          updatedAt: parsed.updatedAt || null,
        };
      } catch (error) {
        if (error.code !== 'ENOENT')
          logger?.warn?.(
            { code: error.code || error.name },
            'Persisted WhatsApp traffic guard state could not be read',
          );
      }
      initialized = true;
    })();
  }
  await stateLoadPromise;
}

async function persistGuardState() {
  // Capture the exact transition snapshot before queuing the disk write. A
  // later pause/resume must not mutate the bytes intended for this write.
  const snapshot = { ...guardState, updatedAt: new Date().toISOString() };
  guardState.updatedAt = snapshot.updatedAt;
  const content = JSON.stringify(snapshot, null, 2);
  const targetFile = stateFile;
  const directory = path.dirname(targetFile);
  const temporary = `${targetFile}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;

  const write = statePersistQueue
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      await fs.chmod(directory, 0o700).catch(() => {});
      try {
        const handle = await fs.open(temporary, 'wx', 0o600);
        try {
          await handle.writeFile(content, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        await fs.rename(temporary, targetFile);
        await fs.chmod(targetFile, 0o600).catch(() => {});
        // Persist the directory entry where the platform supports directory fsync.
        const directoryHandle = await fs.open(directory, 'r').catch(() => null);
        if (directoryHandle) {
          try {
            await directoryHandle.sync().catch(() => {});
          } finally {
            await directoryHandle.close().catch(() => {});
          }
        }
      } catch (error) {
        await fs.unlink(temporary).catch(() => {});
        throw error;
      }
    });

  // Keep the queue usable after an individual failure, while preserving the
  // rejection for the caller that requested this specific persistence.
  statePersistQueue = write.catch(() => {});
  await write;
}

function applyPauseState({ kind, reason, pauseUntil = 0, source = null, statusCode = null }) {
  const at = new Date().toISOString();
  const safeKind = String(kind || 'unknown').slice(0, 40);
  const safeReason = String(reason || 'unspecified pause').slice(0, 120);
  const numericStatus = Number(statusCode);
  guardState.manualPaused = !pauseUntil;
  guardState.pauseUntil = Math.max(0, Number(pauseUntil) || 0);
  guardState.pauseReason = safeReason;
  guardState.pauseKind = safeKind;
  guardState.pausedAt = at;
  guardState.lastPauseReason = safeReason;
  guardState.lastPauseKind = safeKind;
  guardState.lastPauseAt = at;
  guardState.lastPauseSource = source ? String(source).slice(0, 80) : null;
  guardState.lastPauseStatusCode = Number.isInteger(numericStatus) && numericStatus > 0 ? numericStatus : null;
  guardState.lastTransition = 'paused';
  guardState.lastTransitionAt = at;
}

function expireCircuitIfNeeded(now = Date.now()) {
  if (!guardState.pauseUntil || guardState.pauseUntil > now || guardState.manualPaused) return false;
  const previous = {
    pauseKind: guardState.pauseKind,
    reason: guardState.pauseReason,
    pauseUntil: new Date(guardState.pauseUntil).toISOString(),
  };
  const at = new Date(now).toISOString();
  guardState.pauseUntil = 0;
  guardState.pauseReason = null;
  guardState.pauseKind = null;
  guardState.pausedAt = null;
  guardState.lastTransition = 'auto_resumed';
  guardState.lastTransitionAt = at;
  audit({ event: 'outbound_auto_resumed', ...previous });
  void persistGuardState().catch(() => {});
  return true;
}

export async function initializeWhatsAppTrafficGuard(options = {}) {
  if (options.logger) logger = options.logger;
  if (typeof options.getPolicy === 'function') getPolicy = options.getPolicy;
  if (options.stateFilePath) stateFile = path.resolve(options.stateFilePath);
  if (options.auditFilePath) auditFile = path.resolve(options.auditFilePath);
  await loadGuardState();
  return getWhatsAppTrafficSnapshot();
}

function isOwnerGuardControl(context) {
  return context.owner && context.command === 'guard';
}

async function authorizeOutbound(jid, payload, transport) {
  await loadGuardState();
  const now = Date.now();
  trimRecent(now);
  counters.attempted += 1;
  const context = safeContext();
  const policy = policySnapshot();
  const chatRef = destinationRef(jid);
  const summary = messageSummary(payload);
  const fingerprint = crypto.createHash('sha256').update(summary.fingerprintInput).digest('hex');
  const dedupeKey = `${chatRef}:${fingerprint}`;
  const ownerControl = isOwnerGuardControl(context);

  if (!policy.enabled && !guardState.manualPaused) return { allowed: true, context, chatRef, fingerprint, summary };
  if (guardState.manualPaused && !ownerControl) return block('manual_pause', context, chatRef, transport);
  if (guardState.pauseUntil > now && !ownerControl)
    return block('circuit_open', context, chatRef, transport, {
      retryAt: new Date(guardState.pauseUntil).toISOString(),
    });
  expireCircuitIfNeeded(now);

  const destination = destinationEvents.get(chatRef) || [];
  const globalCount = outboundEvents.length;
  if (globalCount >= policy.maxGlobalPerMinute)
    return block('global_rate_limit', context, chatRef, transport, {
      observed: globalCount,
      limit: policy.maxGlobalPerMinute,
    });
  if (destination.length >= policy.maxPerChatPerMinute)
    return block('chat_rate_limit', context, chatRef, transport, {
      observed: destination.length,
      limit: policy.maxPerChatPerMinute,
    });
  if (
    context.kind === 'unattributed' &&
    outboundEvents.filter(item => item.kind === 'unattributed').length >= policy.maxUnattributedPerMinute
  ) {
    return block('unattributed_background_burst', context, chatRef, transport, {
      limit: policy.maxUnattributedPerMinute,
    });
  }
  const duplicateExpiry = duplicateFingerprints.get(dedupeKey) || 0;
  if (policy.duplicateWindowMs > 0 && duplicateExpiry > now)
    return block('duplicate_payload', context, chatRef, transport);

  const event = { at: now, kind: context.kind, source: context.source, chatRef, transport, fingerprint };
  outboundEvents.push(event);
  destination.push(event);
  destinationEvents.set(chatRef, destination);
  if (policy.duplicateWindowMs > 0) duplicateFingerprints.set(dedupeKey, now + policy.duplicateWindowMs);
  audit({
    event: 'outbound_attempt',
    kind: context.kind,
    source: context.source,
    command: context.command,
    chatRef,
    transport,
    payloadType: summary.type,
    payloadBytesApprox: summary.size,
    payloadRef: crypto.createHmac('sha256', processSalt).update(fingerprint).digest('hex').slice(0, 16),
  });
  return { allowed: true, context, chatRef, fingerprint, summary };
}

function block(reason, context, chatRef, transport, extra = {}) {
  counters.suppressed += 1;
  const event = { at: Date.now(), kind: context.kind, source: context.source, chatRef, transport, blocked: true };
  outboundEvents.push(event);
  addAlert(reason, { source: context.source, kind: context.kind, chatRef, transport, ...extra });
  return { allowed: false, reason };
}

function statusCodeOf(error) {
  return Number(error?.statusCode || error?.status || error?.output?.statusCode || error?.response?.status) || null;
}

async function observeSendFailure(error, decision, transport) {
  counters.failed += 1;
  const code = statusCodeOf(error);
  const message = String(error?.message || error?.data?.message || '').slice(0, 300);
  const rateLimited = code === 429 || /rate.?limit|too many requests|request frequency/i.test(message);
  const accessDenied =
    code === 401 || code === 403 || /temporarily restricted|spam detected|forbidden|not authorized/i.test(message);
  const restricted = rateLimited || accessDenied;
  audit({
    event: 'outbound_failure',
    source: decision?.context?.source || 'unknown',
    kind: decision?.context?.kind || 'unattributed',
    chatRef: decision?.chatRef || null,
    transport,
    statusCode: code,
    errorName: String(error?.name || 'Error').slice(0, 80),
    rateLimited,
    accessDenied,
  });
  if (restricted && policySnapshot().autoPauseOnRateLimit) {
    const reason = accessDenied
      ? 'WhatsApp/provider access denied; owner review and explicit resume required'
      : 'WhatsApp/provider rate-limit response; temporary outbound cooldown active';
    const pauseUntil = accessDenied ? 0 : Date.now() + policySnapshot().rateLimitCooldownMs;
    const source = decision?.context?.source || 'unknown';
    applyPauseState({
      kind: accessDenied ? 'access_denied' : 'rate_limit',
      reason,
      pauseUntil,
      source,
      statusCode: code,
    });
    counters.autoPaused += 1;
    await persistGuardState().catch(persistError =>
      logger?.error?.(
        { code: persistError.code || persistError.name },
        'Failed to persist WhatsApp outbound circuit state',
      ),
    );
    addAlert(accessDenied ? 'access_denied_manual_pause' : 'rate_limit_circuit_opened', {
      source,
      kind: decision?.context?.kind || 'unattributed',
      statusCode: code,
      pauseKind: guardState.pauseKind,
      reason,
      pauseUntil: guardState.pauseUntil ? new Date(guardState.pauseUntil).toISOString() : null,
    });
  }
}

export async function wrapWhatsAppSocket(sock) {
  if (!sock || sock[SOCKET_GUARD]) return sock;
  await loadGuardState();
  Object.defineProperty(sock, SOCKET_GUARD, { value: true, configurable: false });

  if (typeof sock.sendMessage === 'function') {
    const original = sock.sendMessage.bind(sock);
    sock.sendMessage = async (jid, content, options = {}) => {
      const decision = await authorizeOutbound(jid, content, 'sendMessage');
      if (!decision.allowed) return null;
      try {
        // Some socket adapters delegate sendMessage through the public relayMessage
        // property. Keep that inner call inside this authorization decision so one
        // logical message is counted once rather than double-counted or deduped.
        const result = await transportStorage.run(true, () => original(jid, content, options));
        counters.sent += 1;
        audit({
          event: 'outbound_sent',
          source: decision.context.source,
          kind: decision.context.kind,
          chatRef: decision.chatRef,
          transport: 'sendMessage',
          messageRef: result?.key?.id ? destinationRef(result.key.id) : null,
        });
        return result;
      } catch (error) {
        await observeSendFailure(error, decision, 'sendMessage');
        throw error;
      }
    };
  }

  if (typeof sock.relayMessage === 'function') {
    const original = sock.relayMessage.bind(sock);
    sock.relayMessage = async (jid, message, options = {}) => {
      if (transportStorage.getStore() === true) return original(jid, message, options);
      const decision = await authorizeOutbound(jid, message, 'relayMessage');
      if (!decision.allowed) return null;
      try {
        const result = await original(jid, message, options);
        counters.sent += 1;
        const messageId = typeof result === 'string' ? result : result?.key?.id;
        audit({
          event: 'outbound_sent',
          source: decision.context.source,
          kind: decision.context.kind,
          chatRef: decision.chatRef,
          transport: 'relayMessage',
          messageRef: messageId ? destinationRef(messageId) : null,
        });
        return result;
      } catch (error) {
        await observeSendFailure(error, decision, 'relayMessage');
        throw error;
      }
    };
  }
  return sock;
}

export function installFetchObserver() {
  if (fetchInstalled || typeof globalThis.fetch !== 'function') return false;
  originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (...args) => {
    const input = args[0];
    let host = 'unknown';
    try {
      const raw = typeof input === 'string' || input instanceof URL ? String(input) : input?.url;
      host = new URL(raw).hostname.toLowerCase();
    } catch {}
    const startedAt = Date.now();
    try {
      const response = await originalFetch(...args);
      recordFetch({
        at: Date.now(),
        host,
        method: String(args[1]?.method || input?.method || 'GET').toUpperCase(),
        durationMs: Date.now() - startedAt,
        status: response.status,
        ok: response.ok,
      });
      return response;
    } catch (error) {
      recordFetch({
        at: Date.now(),
        host,
        method: String(args[1]?.method || input?.method || 'GET').toUpperCase(),
        durationMs: Date.now() - startedAt,
        status: null,
        ok: false,
        errorName: String(error?.name || 'Error').slice(0, 80),
      });
      throw error;
    }
  };
  fetchInstalled = true;
  return true;
}

function recordFetch(event) {
  const context = safeContext();
  event = { ...event, source: context.source, kind: context.kind, processId: process.pid };
  counters.fetches += 1;
  fetchEvents.push(event);
  trimRecent(event.at);
  const policy = policySnapshot();
  const internal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(event.host);
  const hostCount = fetchEvents.filter(item => item.host === event.host).length;
  if (!internal && hostCount === policy.fetchWarnPerHostPerMinute)
    addAlert('fetch_host_volume_threshold', {
      host: event.host,
      source: event.source,
      kind: event.kind,
      processId: event.processId,
      countPerMinute: hostCount,
      threshold: policy.fetchWarnPerHostPerMinute,
    });
  if (fetchEvents.length === policy.fetchWarnGlobalPerMinute)
    addAlert('fetch_global_volume_threshold', {
      source: event.source,
      kind: event.kind,
      processId: event.processId,
      countPerMinute: fetchEvents.length,
      threshold: policy.fetchWarnGlobalPerMinute,
    });
  if (!event.ok || Number(event.status) >= 400)
    audit({
      event: 'fetch_failure',
      host: event.host,
      source: event.source,
      kind: event.kind,
      processId: event.processId,
      method: event.method,
      durationMs: event.durationMs,
      status: event.status,
      errorName: event.errorName || null,
    });
}

export async function runMonitoredBackgroundTask(name, operation) {
  if (typeof operation !== 'function') throw new TypeError('Background task operation must be a function');
  const taskName = String(name || 'unnamed-background-task').slice(0, 100);
  const now = Date.now();
  const stat = taskStats.get(taskName) || {
    name: taskName,
    started: 0,
    completed: 0,
    failed: 0,
    running: 0,
    lastStartedAt: null,
    lastFinishedAt: null,
    lastDurationMs: null,
    lastErrorCode: null,
  };
  stat.started += 1;
  stat.running += 1;
  stat.lastErrorCode = null;
  stat.lastStartedAt = new Date(now).toISOString();
  taskStats.set(taskName, stat);
  counters.taskRuns += 1;
  try {
    return await runWithOutboundContext({ kind: 'background', source: taskName }, operation);
  } catch (error) {
    stat.failed += 1;
    stat.lastErrorCode = String(error?.code || error?.name || 'Error').slice(0, 80);
    throw error;
  } finally {
    stat.running = Math.max(0, stat.running - 1);
    if (!stat.lastErrorCode) stat.completed += 1;
    stat.lastFinishedAt = new Date().toISOString();
    stat.lastDurationMs = Math.max(0, Date.now() - now);
    taskStats.set(taskName, stat);
    audit({
      event: 'background_task_finish',
      task: taskName,
      durationMs: stat.lastDurationMs,
      failed: Boolean(stat.lastErrorCode),
      errorCode: stat.lastErrorCode,
      processId: process.pid,
    });
  }
}

export async function pauseWhatsAppOutbound(reason = 'manual owner pause', options = {}) {
  await loadGuardState();
  const kind = String(options.kind || 'owner_manual').slice(0, 40);
  const source = String(options.source || 'owner_command').slice(0, 80);
  applyPauseState({ kind, reason, source, statusCode: options.statusCode });
  await persistGuardState();
  addAlert('manual_outbound_pause', {
    reason: guardState.pauseReason,
    pauseKind: guardState.pauseKind,
    source,
    statusCode: guardState.lastPauseStatusCode,
  });
  return getWhatsAppTrafficSnapshot();
}

export async function resumeWhatsAppOutbound(options = {}) {
  await loadGuardState();
  const previousPause = {
    pauseKind: guardState.pauseKind || guardState.lastPauseKind,
    reason: guardState.pauseReason || guardState.lastPauseReason,
  };
  const at = new Date().toISOString();
  guardState.manualPaused = false;
  guardState.pauseUntil = 0;
  guardState.pauseReason = null;
  guardState.pauseKind = null;
  guardState.pausedAt = null;
  guardState.lastTransition = 'resumed';
  guardState.lastTransitionAt = at;
  await persistGuardState();
  audit({
    event: 'outbound_resumed',
    source: String(options.source || 'owner_command').slice(0, 80),
    ...previousPause,
  });
  return getWhatsAppTrafficSnapshot();
}

export function getWhatsAppTrafficSnapshot(now = Date.now()) {
  trimRecent(now);
  expireCircuitIfNeeded(now);
  const policy = policySnapshot();
  const hostCounts = new Map();
  const sourceCounts = new Map();
  for (const event of fetchEvents) {
    hostCounts.set(event.host, (hostCounts.get(event.host) || 0) + 1);
    sourceCounts.set(event.source || 'unknown', (sourceCounts.get(event.source || 'unknown') || 0) + 1);
  }
  return {
    outbound: {
      enabled: policy.enabled,
      manuallyPaused: guardState.manualPaused,
      circuitOpen: guardState.pauseUntil > now,
      pauseUntil: guardState.pauseUntil ? new Date(guardState.pauseUntil).toISOString() : null,
      pauseReason: guardState.pauseReason,
      pauseKind: guardState.pauseKind,
      pausedAt: guardState.pausedAt,
      lastPauseReason: guardState.lastPauseReason,
      lastPauseKind: guardState.lastPauseKind,
      lastPauseAt: guardState.lastPauseAt,
      lastPauseSource: guardState.lastPauseSource,
      lastPauseStatusCode: guardState.lastPauseStatusCode,
      lastTransition: guardState.lastTransition,
      lastTransitionAt: guardState.lastTransitionAt,
      attemptedLastMinute: outboundEvents.length,
      sent: counters.sent,
      suppressed: counters.suppressed,
      failed: counters.failed,
      autoPaused: counters.autoPaused,
      maxGlobalPerMinute: policy.maxGlobalPerMinute,
      maxPerChatPerMinute: policy.maxPerChatPerMinute,
      maxUnattributedPerMinute: policy.maxUnattributedPerMinute,
    },
    fetch: {
      totalLastMinute: fetchEvents.length,
      totalSinceProcessStart: counters.fetches,
      hosts: [...hostCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([host, count]) => ({ host, count })),
      sources: [...sourceCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([source, count]) => ({ source, count })),
    },
    backgroundTasks: [...taskStats.values()]
      .map(item => ({ ...item }))
      .sort((a, b) => String(b.lastStartedAt || '').localeCompare(String(a.lastStartedAt || '')))
      .slice(0, 30),
    alerts: alerts.slice(-20).map(item => ({ ...item })),
  };
}

export async function flushWhatsAppTrafficAudit() {
  await auditQueue;
}

export async function readRecentWhatsAppTrafficAudit({ limit = 30, sinceMs = 60 * 60_000 } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const since = Date.now() - Math.max(60_000, Math.min(24 * 60 * 60_000, Number(sinceMs) || 60 * 60_000));
  const rows = [];
  for (const file of [`${auditFile}.1`, auditFile]) {
    try {
      const content = await fs.readFile(file, 'utf8');
      for (const line of content.split('\n').slice(-5000)) {
        if (!line) continue;
        try {
          const item = JSON.parse(line);
          const at = Date.parse(item.at || '');
          if (Number.isFinite(at) && at >= since) rows.push(item);
        } catch {}
      }
    } catch (error) {
      if (error.code !== 'ENOENT')
        logger?.warn?.({ code: error.code || error.name }, 'Traffic audit history could not be read');
    }
  }
  return rows
    .sort((a, b) => Date.parse(a.at || 0) - Date.parse(b.at || 0))
    .slice(-safeLimit)
    .map(item => ({
      at: item.at,
      event: item.event,
      code: item.code || null,
      source: item.source || item.task || null,
      host: item.host || null,
      statusCode: item.statusCode || item.status || null,
      processId: item.processId || null,
      kind: item.kind || null,
      pauseKind: item.pauseKind || null,
      reason: item.reason ? String(item.reason).slice(0, 120) : null,
      transport: item.transport || null,
      pauseUntil: item.pauseUntil || null,
    }));
}

export const whatsappTrafficTestHooks = Object.freeze({
  DEFAULT_POLICY,
  messageSummary,
  destinationRef,
  reset() {
    outboundEvents.length = 0;
    fetchEvents.length = 0;
    destinationEvents.clear();
    duplicateFingerprints.clear();
    taskStats.clear();
    alerts.length = 0;
    alertCooldowns.clear();
    for (const key of Object.keys(counters)) counters[key] = 0;
    guardState = {
      manualPaused: false,
      pauseUntil: 0,
      pauseReason: null,
      pauseKind: null,
      pausedAt: null,
      lastPauseReason: null,
      lastPauseKind: null,
      lastPauseAt: null,
      lastPauseSource: null,
      lastPauseStatusCode: null,
      lastTransition: 'unknown',
      lastTransitionAt: null,
      updatedAt: null,
    };
  },
});
