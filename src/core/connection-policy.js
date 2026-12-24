export function normalizePhoneNumber(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function isValidInternationalNumber(value) {
  return /^\d{8,15}$/.test(String(value ?? ''));
}

export const DEFAULT_RECONNECT_STABLE_WINDOW_MS = 90_000;

/**
 * Reset the reconnect backoff only after a socket has remained connected for
 * the full stability window. A momentary `open` event is not proof of stability.
 */
export function shouldResetReconnectAttempt({
  connectedForMs,
  stableWindowMs = DEFAULT_RECONNECT_STABLE_WINDOW_MS
} = {}) {
  const connectedDuration = Number(connectedForMs);
  const stableWindow = Number(stableWindowMs);
  return Number.isFinite(connectedDuration)
    && connectedDuration >= 0
    && Number.isFinite(stableWindow)
    && stableWindow > 0
    && connectedDuration >= stableWindow;
}

export function getReconnectDelay(attempt, code, { baseMs = 1500, maxMs = 30000, random = Math.random, restartRequiredCode = 515 } = {}) {
  if (Number(code) === Number(restartRequiredCode)) return 500;
  const safeAttempt = Math.max(0, Math.min(Number(attempt) || 0, 5));
  const exponential = Math.min(baseMs * (2 ** safeAttempt), maxMs);
  const jitter = 0.8 + Math.min(1, Math.max(0, Number(random()) || 0)) * 0.4;
  return Math.min(maxMs, Math.round(exponential * jitter));
}

export function shouldStopReconnect(code, {
  loggedOutCode = 401,
  forbiddenCode = 403,
  multideviceMismatchCode = 411,
  connectionReplacedCode = 440,
  badSessionCode = 500
} = {}) {
  // 500 is a transient internal server error on current Baileys and
  // should use bounded backoff; only explicit auth/account conflicts stop.
  const terminalCodes = [
    loggedOutCode,
    forbiddenCode,
    multideviceMismatchCode,
    connectionReplacedCode
  ];
  return terminalCodes.some(value => Number(code) === Number(value));
}


/**
 * Baileys 7.1+ owns reconnect for sockets created with autoConnect:false.
 * Keep transient transport retries on the same socket, but never spin a new
 * pairing request once a code has been issued and the companion is unregistered.
 */
export function getBaileysManagedReconnectDecision({
  statusCode,
  attempt = 1,
  initiatedBy = 'server',
  pairingCodeIssued = false,
  registered = false,
  random = Math.random
} = {}) {
  const code = Number(statusCode);
  if (initiatedBy === 'local') return { reconnect: false, delayMs: null, reason: 'local-close' };
  if (code === 515) return { reconnect: true, delayMs: 0, reason: 'restart-required-after-pairing' };
  if ([401, 403, 411, 440, 405].includes(code)) {
    return { reconnect: false, delayMs: null, reason: 'terminal-or-owner-managed' };
  }
  if (pairingCodeIssued && registered !== true) {
    return { reconnect: false, delayMs: null, reason: 'pairing-awaiting-owner-review' };
  }
  const retryAttempt = Math.max(0, (Number(attempt) || 1) - 1);
  return {
    reconnect: true,
    delayMs: getReconnectDelay(retryAttempt, code, { random }),
    reason: 'transient-same-socket-reconnect'
  };
}

export function shouldRequestPairingCode({ authMode, registered, qr, pairingRequested }) {
  // Baileys' phone-number pairing flow uses the first QR update as its
  // application-level readiness signal. A transport-level "connecting"
  // transition alone is not sufficient, even if the WebSocket later opens.
  return authMode === 'pairing' && !registered && Boolean(qr) && !pairingRequested;
}


export function shouldRecoverInvalidSession({
  code,
  authMode,
  recoverEnabled,
  registered,
  hasAuthMaterial = false,
  recoveryUsed = false
} = {}) {
  // Only Baileys' definitive loggedOut (401) permits auth-state quarantine.
  // In pairing mode a partially written auth directory also qualifies, which
  // covers an operator who removed creds.json but left Signal key shards.
  // A plain 'Connection Failure' string, 405, 408, 428, 403 or 503 never does.
  const supportedMode = authMode === 'pairing';
  const hasRecoverableState = registered === true || hasAuthMaterial === true;
  return Number(code) === 401
    && supportedMode
    && recoverEnabled === true
    && hasRecoverableState
    && recoveryUsed !== true;
}


export function getDisconnectDiagnostics(error, statusCode) {
  const payload = error?.output?.payload && typeof error.output.payload === 'object'
    ? error.output.payload : {};
  const data = error?.data && typeof error.data === 'object'
    ? error.data
    : payload.data && typeof payload.data === 'object' ? payload.data : {};
  const clean = value => {
    if (value === undefined || value === null || value === '') return null;
    return String(value).replace(/[\r\n\t]/g, ' ').slice(0, 80);
  };
  return {
    statusCode: Number.isFinite(Number(statusCode)) ? Number(statusCode) : null,
    disconnectReason: clean(data.reason ?? payload.error),
    location: clean(data.location),
    errorName: clean(error?.name),
    payloadMessage: clean(payload.message)
  };
}
