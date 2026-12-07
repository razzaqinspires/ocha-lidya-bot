import test from 'node:test';
import assert from 'node:assert/strict';
import { createSourceWatcherMaintenanceGate } from '../src/core/source-update-lock.js';

test('source watcher lock rejects acquisition while a file batch is pending', () => {
  const gate = createSourceWatcherMaintenanceGate({ hasPending: () => true });
  assert.equal(gate.acquire('Owner .gitpull').reason, 'source_update_batch_active');
  assert.equal(gate.isLocked(), false);
});

test('source watcher lock rejects acquisition while an earlier batch is flushing', () => {
  const gate = createSourceWatcherMaintenanceGate({ isFlushing: () => true });
  assert.equal(gate.acquire('Owner .gitpull').reason, 'source_update_batch_active');
  assert.equal(gate.isLocked(), false);
});

test('source watcher lock blocks concurrent maintenance and releases only through its lease', () => {
  let released = 0;
  const gate = createSourceWatcherMaintenanceGate({
    onRelease: () => {
      released += 1;
    },
  });
  const first = gate.acquire('Owner .gitpull');
  assert.equal(first.ok, true);
  assert.equal(gate.isLocked(), true);
  assert.equal(gate.getReason(), 'Owner .gitpull');
  assert.equal(gate.acquire('another operation').reason, 'source_update_maintenance_locked');
  assert.equal(first.release(), true);
  assert.equal(first.release(), false, 'lease release is idempotent');
  assert.equal(gate.isLocked(), false);
  assert.equal(released, 1);
});
