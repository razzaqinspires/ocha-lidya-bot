import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateWhatsAppSocketHealth,
  shouldRecoverMissingWhatsAppSocket,
  waitForWhatsAppCloseEvent,
  summarizeEventLoopDelay,
} from '../src/core/whatsapp-runtime-policy.js';

const openTransport = { isOpen: true, isConnecting: false, isClosing: false, isClosed: false, readyState: 1 };

test('healthy OPEN WebSocket remains healthy regardless of inbound traffic volume', () => {
  const result = evaluateWhatsAppSocketHealth({
    socketPresent: true,
    connectionState: 'open',
    stateSinceAt: 1_000,
    wsState: openTransport,
    now: 10_000,
  });
  assert.equal(result.state, 'HEALTHY');
  assert.equal(result.action, 'NONE');
});

test('connecting WebSocket is recovered only after its bounded timeout', () => {
  const base = {
    socketPresent: true,
    connectionState: 'connecting',
    stateSinceAt: 1_000,
    wsState: { isOpen: false, isConnecting: true, isClosing: false, isClosed: false, readyState: 0 },
    now: 50_000,
    connectingTimeoutMs: 75_000,
  };
  assert.equal(evaluateWhatsAppSocketHealth(base).state, 'CONNECTING');
  const expired = evaluateWhatsAppSocketHealth({ ...base, now: 80_000 });
  assert.equal(expired.state, 'STUCK_CONNECTING');
  assert.equal(expired.action, 'RECOVER');
});

test('application OPEN with a non-OPEN transport becomes recoverable after grace', () => {
  const base = {
    socketPresent: true,
    connectionState: 'open',
    stateSinceAt: 1_000,
    wsState: { isOpen: false, isConnecting: false, isClosing: false, isClosed: false, readyState: 0 },
    now: 10_000,
    openMismatchTimeoutMs: 20_000,
  };
  assert.equal(evaluateWhatsAppSocketHealth(base).state, 'SUSPECT');
  const expired = evaluateWhatsAppSocketHealth({ ...base, now: 25_000 });
  assert.equal(expired.state, 'SOCKET_STATE_MISMATCH');
  assert.equal(expired.action, 'RECOVER');
});

test('a closed transport attached to the current socket is bounded by a short grace', () => {
  const result = evaluateWhatsAppSocketHealth({
    socketPresent: true,
    connectionState: 'closed',
    stateSinceAt: 1_000,
    wsState: { isOpen: false, isConnecting: false, isClosing: false, isClosed: true, readyState: 3 },
    now: 7_000,
  });
  assert.equal(result.state, 'CLOSED_SOCKET_STILL_ATTACHED');
  assert.equal(result.action, 'RECOVER');
});

test('unavailable transport facts never trigger automatic socket termination', () => {
  const result = evaluateWhatsAppSocketHealth({ socketPresent: true, connectionState: 'open', wsState: null });
  assert.equal(result.state, 'UNVERIFIABLE');
  assert.equal(result.action, 'OBSERVE');
});

test('missing-socket recovery is blocked during reconnect, recovery, shutdown, or owner intervention', () => {
  const base = { socketPresent: false };
  assert.equal(shouldRecoverMissingWhatsAppSocket(base), true);
  for (const flag of [
    'reconnectPending',
    'startInFlight',
    'recoveryInFlight',
    'interventionRequired',
    'restarting',
    'shuttingDown',
  ]) {
    assert.equal(shouldRecoverMissingWhatsAppSocket({ ...base, [flag]: true }), false, flag);
  }
});

test('waits for Baileys close event instead of treating sock.end undefined return as completion', async () => {
  const { EventEmitter } = await import('node:events');
  const events = new EventEmitter();
  let endReturn;
  const wait = waitForWhatsAppCloseEvent(events, { timeoutMs: 250 });
  // Baileys socket.end() is event-driven and commonly returns undefined.
  endReturn = undefined;
  assert.equal(endReturn, undefined);
  setTimeout(() => events.emit('connection.update', { connection: 'close' }), 15);
  const result = await wait;
  assert.deepEqual(result, { closed: true, reason: 'connection_update_close' });
  assert.equal(events.listenerCount('connection.update'), 0);
});

test('fails closed when Baileys never emits the expected close event', async () => {
  const { EventEmitter } = await import('node:events');
  const events = new EventEmitter();
  const result = await waitForWhatsAppCloseEvent(events, { timeoutMs: 10 });
  assert.deepEqual(result, { closed: false, reason: 'close_event_timeout' });
  assert.equal(events.listenerCount('connection.update'), 0);
});

test('summarizes event-loop delay histogram in milliseconds', () => {
  const result = summarizeEventLoopDelay({
    mean: 2_000_000,
    max: 8_300_000,
    percentile: value => (value === 95 ? 4_250_000 : 0),
  });
  assert.deepEqual(result, { meanMs: 2, p95Ms: 4.25, maxMs: 8.3 });
});

test('unavailable event-loop histogram values are represented as null, not NaN', () => {
  const result = summarizeEventLoopDelay({ mean: Number.NaN, max: Infinity, percentile: () => Number.NaN });
  assert.deepEqual(result, { meanMs: null, p95Ms: null, maxMs: null });
});
