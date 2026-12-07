/**
 * Coordinates an Owner Git update with the transactional source watcher.
 * A pull must not hot-reload a partial checkout. Existing pending work is
 * allowed to finish first; while locked, new file events remain queued.
 */
export function createSourceWatcherMaintenanceGate({
  hasPending = () => false,
  isFlushing = () => false,
  onRelease = () => {},
} = {}) {
  let activeLease = null;
  let activeReason = null;

  return Object.freeze({
    acquire(reason = 'Owner Git update') {
      if (activeLease) return { ok: false, reason: 'source_update_maintenance_locked' };
      if (isFlushing() || hasPending()) {
        return { ok: false, reason: 'source_update_batch_active' };
      }
      const lease = Symbol('source-update-maintenance');
      activeLease = lease;
      activeReason = String(reason).slice(0, 160);
      let released = false;
      return {
        ok: true,
        reason: activeReason,
        release() {
          if (released || activeLease !== lease) return false;
          released = true;
          activeLease = null;
          activeReason = null;
          try {
            onRelease();
          } catch {}
          return true;
        },
      };
    },
    isLocked() {
      return Boolean(activeLease);
    },
    getReason() {
      return activeReason;
    },
  });
}
