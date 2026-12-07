/** Shared safety policy for both independent Git publication lanes. */
export function canScheduleAutoGitSync({
  stopped = false,
  suspended = false,
  maintenanceLocked = false,
  active = false,
  authBlocked = false,
} = {}) {
  return !stopped && !suspended && !maintenanceLocked && active && !authBlocked;
}

/** A manual push/flush must never bypass an Owner Git maintenance lock. */
export function canRunAutoGitSync(
  { stopped = false, suspended = false, maintenanceLocked = false, active = false, authBlocked = false } = {},
  { force = false } = {},
) {
  if (stopped || maintenanceLocked || authBlocked) return false;
  if (!active && !force) return false;
  if (suspended && !force) return false;
  return true;
}

/** Lock every in-process Git writer, then drain active operations before a remote update. */
export async function lockAndDrainAutoGitServices(services, reason = 'Owner Git update', { timeoutMs = 30_000 } = {}) {
  const entries = Object.entries(services || {});
  const locked = [];
  try {
    for (const [name, service] of entries) {
      locked.push([name, service]);
      service?.setMaintenanceLock?.(true, reason);
    }
  } catch {
    for (const [, service] of locked) {
      try {
        service?.setMaintenanceLock?.(false, 'Git maintenance lock setup failed', { sync: true });
      } catch {}
    }
    return { ok: false, reason: 'maintenance_lock_setup_failed' };
  }

  const drained = await Promise.allSettled(
    entries.map(([, service]) => service?.waitForIdle?.({ timeoutMs }) ?? Promise.resolve({ ok: true })),
  );
  const failedIndex = drained.findIndex(item => item.status === 'rejected' || item.value?.ok !== true);
  if (failedIndex >= 0) {
    for (const [, service] of entries) {
      try {
        service?.setMaintenanceLock?.(false, 'Git pull drain failed', { sync: true });
      } catch {}
    }
    const failed = drained[failedIndex];
    return {
      ok: false,
      reason:
        failed.status === 'rejected' ? 'auto_push_drain_failed' : failed.value?.reason || 'auto_push_drain_failed',
    };
  }
  return { ok: true };
}

/** Release the shared lock; callers choose whether pre-existing work may be rescheduled. */
export function releaseAutoGitMaintenanceLock(services, reason = 'Owner Git update finished', { sync = true } = {}) {
  for (const service of Object.values(services || {})) {
    try {
      service?.setMaintenanceLock?.(false, reason, { sync });
    } catch {}
  }
}
