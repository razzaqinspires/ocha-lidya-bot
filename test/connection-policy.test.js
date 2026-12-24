import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { DEFAULT_RECONNECT_STABLE_WINDOW_MS, getReconnectDelay, getBaileysManagedReconnectDecision, isValidInternationalNumber, normalizePhoneNumber, shouldRequestPairingCode, shouldStopReconnect, shouldRecoverInvalidSession, shouldResetReconnectAttempt, getDisconnectDiagnostics } from '../src/core/connection-policy.js';

test('normalizes phone numbers for pairing without changing country code', () => {
  assert.equal(normalizePhoneNumber('+62 821-7746-1231'), '6282177461231');
  assert.equal(isValidInternationalNumber('6282177461231'), true);
  assert.equal(isValidInternationalNumber('0812 123'), false);
});

test('uses a short reconnect delay for Baileys restartRequired (515)', () => {
  assert.equal(getReconnectDelay(4, 515, { random: () => 0 }), 500);
});

test('uses bounded exponential backoff with jitter', () => {
  assert.equal(getReconnectDelay(0, 408, { random: () => 0 }), 1200);
  assert.equal(getReconnectDelay(5, 408, { random: () => 1 }), 30000);
});

test('runtime retains reconnect backoff at OPEN and resets it only after a stable close', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const listenerStart = runtimeSource.indexOf("sock.ev.on('connection.update'");
  const openStart = runtimeSource.indexOf("if (connection === 'open') {", listenerStart);
  const closeStart = runtimeSource.indexOf("if (connection === 'close') {", openStart);
  assert.ok(listenerStart >= 0 && openStart > listenerStart && closeStart > openStart);
  assert.doesNotMatch(runtimeSource.slice(openStart, closeStart), /reconnectAttempt\s*=\s*0/);
  assert.match(runtimeSource, /shouldResetReconnectAttempt\(\{\s*connectedForMs:\s*connectionAgeAtCloseMs\s*\}\)/);
});

test('reconnect attempts reset only after the full stable connection window', () => {
  assert.equal(DEFAULT_RECONNECT_STABLE_WINDOW_MS, 90_000);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: 89_999 }), false);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: 90_000 }), true);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: 120_000 }), true);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: 60_000, stableWindowMs: 60_000 }), true);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: -1 }), false);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: Number.NaN }), false);
  assert.equal(shouldResetReconnectAttempt({ connectedForMs: 120_000, stableWindowMs: 0 }), false);
});

test('stops on invalid, replaced, or user-action-required sessions', () => {
  assert.equal(shouldStopReconnect(401), true); // loggedOut
  assert.equal(shouldStopReconnect(403), true); // forbidden
  assert.equal(shouldStopReconnect(411), true); // multideviceMismatch
  assert.equal(shouldStopReconnect(440), true); // connectionReplaced
  assert.equal(shouldStopReconnect(500), false); // current Baileys treats internal server errors as retryable
  assert.equal(shouldStopReconnect(405), false); // handled by bounded live WA Web revision recovery
  assert.equal(shouldStopReconnect(408), false); // connectionLost / timeout
  assert.equal(shouldStopReconnect(428), false); // connectionClosed
  assert.equal(shouldStopReconnect(503), false); // service unavailable
  assert.equal(shouldStopReconnect(515), false); // restartRequired
});

test('phone-number pairing waits for Baileys QR readiness and never triggers on connecting alone', () => {
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'close', qr: false, pairingRequested: false }), false);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'connecting', qr: false, pairingRequested: false }), false);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'open', qr: 'qr-payload', pairingRequested: false }), true);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: undefined, qr: 'qr-payload', pairingRequested: false }), true);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'connecting', qr: 'qr-payload', pairingRequested: false }), true);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'open', qr: false, pairingRequested: false }), false);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: true, connection: 'connecting', qr: 'qr-payload', pairingRequested: false }), false);
  assert.equal(shouldRequestPairingCode({ authMode: 'qr', registered: false, connection: 'connecting', qr: 'qr-payload', pairingRequested: false }), false);
  assert.equal(shouldRequestPairingCode({ authMode: 'pairing', registered: false, connection: 'connecting', qr: 'qr-payload', pairingRequested: true }), false);
});


test('recovers one invalid registered session only in pairing mode when enabled', () => {
  const base = { code: 401, authMode: 'pairing', recoverEnabled: true, registered: true, recoveryUsed: false };
  assert.equal(shouldRecoverInvalidSession(base), true);
  assert.equal(shouldRecoverInvalidSession({ ...base, recoveryUsed: true }), false);
  assert.equal(shouldRecoverInvalidSession({ ...base, recoverEnabled: false }), false);
  assert.equal(shouldRecoverInvalidSession({ ...base, registered: false }), false);
  assert.equal(shouldRecoverInvalidSession({ ...base, authMode: 'qr' }), false);
  assert.equal(shouldRecoverInvalidSession({ ...base, registered: false, hasAuthMaterial: true }), true);
  assert.equal(shouldRecoverInvalidSession({ ...base, registered: false, hasAuthMaterial: false }), false);
  assert.equal(shouldRecoverInvalidSession({ ...base, code: 408 }), false);
});


test('extracts safe diagnostic fields from WhatsApp disconnect errors without changing reconnect policy', () => {
  const diagnostics = getDisconnectDiagnostics({
    name: 'Boom',
    output: { payload: { message: 'Connection Failure', error: 'forbidden', data: { reason: 'not-authorized', location: 's.whatsapp.net' } } }
  }, 403);
  assert.deepEqual(diagnostics, {
    statusCode: 403,
    disconnectReason: 'not-authorized',
    location: 's.whatsapp.net',
    errorName: 'Boom',
    payloadMessage: 'Connection Failure'
  });
  assert.equal(getDisconnectDiagnostics(null, undefined).statusCode, null);
});


test('Baileys managed reconnect keeps transient failures on one socket and stops after an unregistered pairing code', () => {
  assert.deepEqual(getBaileysManagedReconnectDecision({ statusCode: 408, attempt: 1, random: () => 0 }), {
    reconnect: true, delayMs: 1200, reason: 'transient-same-socket-reconnect'
  });
  assert.deepEqual(getBaileysManagedReconnectDecision({ statusCode: 515, attempt: 1, pairingCodeIssued: true }), {
    reconnect: true, delayMs: 0, reason: 'restart-required-after-pairing'
  });
  assert.deepEqual(getBaileysManagedReconnectDecision({ statusCode: 428, attempt: 2, pairingCodeIssued: true, registered: false }), {
    reconnect: false, delayMs: null, reason: 'pairing-awaiting-owner-review'
  });
  assert.equal(getBaileysManagedReconnectDecision({ statusCode: 401 }).reconnect, false);
  assert.equal(getBaileysManagedReconnectDecision({ statusCode: 403 }).reconnect, false);
  assert.equal(getBaileysManagedReconnectDecision({ statusCode: 440 }).reconnect, false);
  assert.equal(getBaileysManagedReconnectDecision({ statusCode: 405 }).reconnect, false);
  assert.equal(getBaileysManagedReconnectDecision({ statusCode: 408, initiatedBy: 'local' }).reconnect, false);
});

test('runtime uses one Baileys-managed socket and the exact Ubuntu Chrome browser identity', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(runtimeSource, /autoConnect:\s*false/);
  assert.match(runtimeSource, /browser:\s*Browsers\.ubuntu\('Chrome'\)/);
  assert.match(runtimeSource, /sock\.connect\(\)/);
  assert.match(runtimeSource, /reconnect:\s*ctx\s*=>/);
});


test('watchdog leaves a Baileys-managed reconnect alone instead of destroying the persistent socket', async () => {
  const runtimeSource = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(runtimeSource, /socketStatus === 'reconnecting'/);
  assert.match(runtimeSource, /watchdog-baileys-managed-reconnect/);
});
