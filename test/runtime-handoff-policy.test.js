import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAutomaticRuntimeHandoff } from '../src/core/runtime-handoff-policy.js';

test('source handoff is blocked while pairing, reconnecting, or unauthenticated', () => {
  const result = evaluateAutomaticRuntimeHandoff({ connectionState: 'connecting', authenticated: false, fileCount: 1 });
  assert.equal(result.allowed, false);
  assert.equal(result.mode, 'defer');
  assert.equal(result.reason, 'whatsapp_not_authenticated');
});

test('auth recovery always defers automatic source handoff', () => {
  const result = evaluateAutomaticRuntimeHandoff({
    connectionState: 'open',
    authenticated: true,
    connectedForMs: 600_000,
    fileCount: 2,
    authRecoveryInProgress: true,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'auth_recovery_in_progress');
});

test('bulk deployments require manual process restart', () => {
  const result = evaluateAutomaticRuntimeHandoff({
    connectionState: 'open',
    authenticated: true,
    connectedForMs: 600_000,
    fileCount: 57,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.mode, 'manual');
  assert.equal(result.reason, 'bulk_source_update');
});

test('freshly connected socket must remain stable before automatic handoff', () => {
  const result = evaluateAutomaticRuntimeHandoff({
    connectionState: 'open',
    authenticated: true,
    connectedForMs: 10_000,
    fileCount: 2,
    stableWindowMs: 90_000,
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'connection_not_stable');
  assert.equal(result.retryAfterMs, 80_000);
});

test('only small core updates on authenticated stable sockets can auto handoff', () => {
  const result = evaluateAutomaticRuntimeHandoff({
    connectionState: 'open',
    authenticated: true,
    connectedForMs: 120_000,
    fileCount: 3,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.mode, 'automatic');
});
