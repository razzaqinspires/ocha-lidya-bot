export const DEFAULT_WHATSAPP_WATCHDOG_INTERVAL_MS = 15_000;
export const DEFAULT_WHATSAPP_CONNECTING_TIMEOUT_MS = 75_000;
export const DEFAULT_WHATSAPP_OPEN_MISMATCH_TIMEOUT_MS = 20_000;
export const DEFAULT_WHATSAPP_CLOSED_SOCKET_GRACE_MS = 5_000;

function elapsedSince(value, now) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0 ? Math.max(0, now - timestamp) : Infinity;
}

/**
 * Classify only transport facts exposed by the pinned Baileys socket wrapper.
 * An idle inbound message stream is deliberately not treated as a failure:
 * there may simply be no user traffic while the socket is healthy.
 */
export function evaluateWhatsAppSocketHealth({
  socketPresent = false,
  connectionState = 'disconnected',
  stateSinceAt = null,
  wsState = null,
  now = Date.now(),
  connectingTimeoutMs = DEFAULT_WHATSAPP_CONNECTING_TIMEOUT_MS,
  openMismatchTimeoutMs = DEFAULT_WHATSAPP_OPEN_MISMATCH_TIMEOUT_MS,
  closedGraceMs = DEFAULT_WHATSAPP_CLOSED_SOCKET_GRACE_MS,
} = {}) {
  if (!socketPresent) {
    return { state: 'NO_SOCKET', action: 'OBSERVE', reason: 'socket_not_created', ageMs: null };
  }

  if (!wsState || typeof wsState !== 'object' || typeof wsState.isOpen !== 'boolean') {
    return { state: 'UNVERIFIABLE', action: 'OBSERVE', reason: 'baileys_transport_state_unavailable', ageMs: null };
  }

  const ageMs = elapsedSince(stateSinceAt, now);
  const normalizedConnection = String(connectionState || 'disconnected').toLowerCase();

  if (
    normalizedConnection === 'open' &&
    wsState.isOpen === true &&
    wsState.isClosed !== true &&
    wsState.isClosing !== true
  ) {
    return { state: 'HEALTHY', action: 'NONE', reason: null, ageMs: Number.isFinite(ageMs) ? ageMs : null };
  }

  if (wsState.isConnecting === true || normalizedConnection === 'connecting') {
    if (ageMs >= connectingTimeoutMs) {
      return { state: 'STUCK_CONNECTING', action: 'RECOVER', reason: 'connecting_timeout', ageMs };
    }
    return { state: 'CONNECTING', action: 'NONE', reason: null, ageMs: Number.isFinite(ageMs) ? ageMs : null };
  }

  if (normalizedConnection === 'open' && wsState.isOpen !== true) {
    if (ageMs >= openMismatchTimeoutMs) {
      return { state: 'SOCKET_STATE_MISMATCH', action: 'RECOVER', reason: 'connection_open_transport_not_open', ageMs };
    }
    return {
      state: 'SUSPECT',
      action: 'NONE',
      reason: 'connection_open_transport_not_open',
      ageMs: Number.isFinite(ageMs) ? ageMs : null,
    };
  }

  if (wsState.isClosed === true || wsState.isClosing === true) {
    if (ageMs >= closedGraceMs) {
      return {
        state: 'CLOSED_SOCKET_STILL_ATTACHED',
        action: 'RECOVER',
        reason: 'closed_socket_still_attached',
        ageMs,
      };
    }
    return { state: 'CLOSING', action: 'NONE', reason: null, ageMs: Number.isFinite(ageMs) ? ageMs : null };
  }

  return { state: 'TRANSITIONING', action: 'NONE', reason: null, ageMs: Number.isFinite(ageMs) ? ageMs : null };
}

export function shouldRecoverMissingWhatsAppSocket({
  socketPresent = false,
  reconnectPending = false,
  startInFlight = false,
  recoveryInFlight = false,
  interventionRequired = false,
  restarting = false,
  shuttingDown = false,
} = {}) {
  return (
    !socketPresent &&
    !reconnectPending &&
    !startInFlight &&
    !recoveryInFlight &&
    !interventionRequired &&
    !restarting &&
    !shuttingDown
  );
}

/**
 * Baileys socket.end() is callback/event driven and does not promise a close
 * event through its return value. Attach before requesting close and wait for
 * the actual connection.update close event with a bounded timeout.
 */
export function waitForWhatsAppCloseEvent(
  eventEmitter,
  { timeoutMs = 5_000, setTimer = setTimeout, clearTimer = clearTimeout } = {},
) {
  if (!eventEmitter || typeof eventEmitter.on !== 'function') {
    return Promise.resolve({ closed: false, reason: 'connection_update_emitter_unavailable' });
  }

  return new Promise(resolve => {
    let settled = false;
    let timer;
    const cleanup = () => {
      if (timer) clearTimer(timer);
      if (typeof eventEmitter.off === 'function') eventEmitter.off('connection.update', onUpdate);
      else if (typeof eventEmitter.removeListener === 'function')
        eventEmitter.removeListener('connection.update', onUpdate);
    };
    const finish = result => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };
    const onUpdate = update => {
      if (update?.connection === 'close') finish({ closed: true, reason: 'connection_update_close' });
    };

    eventEmitter.on('connection.update', onUpdate);
    timer = setTimer(() => finish({ closed: false, reason: 'close_event_timeout' }), timeoutMs);
  });
}

export function summarizeEventLoopDelay(histogram) {
  if (!histogram || typeof histogram !== 'object' || typeof histogram.percentile !== 'function') {
    return { meanMs: null, p95Ms: null, maxMs: null };
  }
  const toMilliseconds = value => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric >= 0 ? Math.round((numeric / 1_000_000) * 100) / 100 : null;
  };
  return {
    meanMs: toMilliseconds(histogram.mean),
    p95Ms: toMilliseconds(histogram.percentile(95)),
    maxMs: toMilliseconds(histogram.max),
  };
}
