import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeWhatsAppRuntime } from '../src/rental/runtime.js';
import { getRentalMembershipSkipReason } from '../src/rental/dashboard-actions.js';

const openSnapshot = overrides => ({
  connectionState: 'open',
  connectionStateSinceAt: '2026-12-08T03:00:00.000Z',
  connectedAt: '2026-12-08T03:00:00.000Z',
  socket: { isOpen: true, readyState: 1, isConnecting: false, isClosing: false, isClosed: false },
  socketGeneration: 4,
  reconnectPending: false,
  reconnectAttempt: 0,
  startInFlight: false,
  recoveryInFlight: false,
  interventionRequired: null,
  lastInboundAt: '2026-12-08T03:05:00.000Z',
  processUptimeSeconds: 360,
  eventLoopDelayMs: { mean: 2.1, p95: 4.8, max: 9.2 },
  ...overrides,
});

test('rental observability marks WhatsApp active only when app and native transport are open', () => {
  const status = summarizeWhatsAppRuntime(openSnapshot(), Date.parse('2026-12-08T03:06:00.000Z'));
  assert.equal(status.botStatus, 'ACTIVE');
  assert.equal(status.botActive, true);
  assert.equal(status.transportState, 'OPEN');
  assert.equal(status.socketGeneration, 4);
  assert.equal(status.connectionStateAgeMs, 6 * 60_000);
  assert.deepEqual(status.eventLoopDelayMs, { mean: 2.1, p95: 4.8, max: 9.2 });
});

test('rental observability marks an application-open/native-closed mismatch degraded', () => {
  const status = summarizeWhatsAppRuntime(openSnapshot({ socket: { isOpen: false, isClosed: true, readyState: 3 } }));
  assert.equal(status.botStatus, 'DEGRADED');
  assert.equal(status.botActive, false);
  assert.equal(status.transportState, 'CLOSED');
});

test('rental observability distinguishes connecting and reconnecting from offline', () => {
  const connecting = summarizeWhatsAppRuntime({
    connectionState: 'connecting',
    socket: { isConnecting: true, readyState: 0 },
    reconnectPending: true,
    reconnectAttempt: 3,
  });
  assert.equal(connecting.botStatus, 'CONNECTING');
  assert.equal(connecting.reconnectAttempt, 3);

  const reconnectingAfterClose = summarizeWhatsAppRuntime({
    connectionState: 'closed',
    socket: null,
    reconnectPending: true,
    reconnectAttempt: 2,
  });
  assert.equal(reconnectingAfterClose.botStatus, 'CONNECTING');
});

test('rental observability marks a closed socket with no recovery as inactive', () => {
  const status = summarizeWhatsAppRuntime({
    connectionState: 'closed',
    socket: null,
    reconnectPending: false,
    startInFlight: false,
    recoveryInFlight: false,
    lastDisconnect: { at: '2026-12-08T03:00:00.000Z', statusCode: 428, message: 'not included in projection' },
  });
  assert.equal(status.botStatus, 'INACTIVE');
  assert.equal(status.botActive, false);
  assert.equal(status.socketPresent, false);
  assert.equal(status.lastDisconnectStatusCode, 428);
  assert.equal(Object.hasOwn(status, 'lastDisconnectMessage'), false);
});

test('rental observability never promotes a missing snapshot to active', () => {
  const status = summarizeWhatsAppRuntime(null);
  assert.equal(status.botStatus, 'UNKNOWN');
  assert.equal(status.botActive, false);
});

test('membership actions remain queued while WhatsApp is not proven active', () => {
  const socket = { groupParticipantsUpdate() {} };
  assert.equal(
    getRentalMembershipSkipReason(socket, { botStatus: 'CONNECTING', botActive: false }),
    'whatsapp_connecting',
  );
  assert.equal(getRentalMembershipSkipReason(socket, { botStatus: 'INACTIVE', botActive: false }), 'whatsapp_inactive');
  assert.equal(getRentalMembershipSkipReason(socket, { botStatus: 'DEGRADED', botActive: false }), 'whatsapp_degraded');
  assert.equal(
    getRentalMembershipSkipReason(socket, { botStatus: 'UNKNOWN', botActive: false }),
    'whatsapp_state_unknown',
  );
});

test('membership actions require a real Baileys participant-update function', () => {
  assert.equal(getRentalMembershipSkipReason(null), 'socket_unavailable');
  assert.equal(getRentalMembershipSkipReason({}), 'membership_api_unavailable');
  assert.equal(getRentalMembershipSkipReason({ groupParticipantsUpdate() {} }), null);
});

test('rental observability marks an intervention gate as degraded even when transport is open', () => {
  const status = summarizeWhatsAppRuntime(
    openSnapshot({
      interventionRequired: { active: true, reason: 'owner_review' },
    }),
  );
  assert.equal(status.botStatus, 'DEGRADED');
  assert.equal(status.botActive, false);
  assert.equal(status.interventionRequired, true);
});

test('rental observability preserves a null disconnect code instead of coercing it to zero', () => {
  const status = summarizeWhatsAppRuntime({
    connectionState: 'closed',
    socket: null,
    lastDisconnect: { at: '2026-12-08T03:00:00.000Z', statusCode: null },
  });
  assert.equal(status.lastDisconnectStatusCode, null);
});
