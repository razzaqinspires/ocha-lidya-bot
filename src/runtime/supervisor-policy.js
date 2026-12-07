export function classifyRuntimeSupervisor({
  pm2Entries = [],
  hostProcesses = [],
  hostScanComplete = true,
  runtimeLock = { state: 'absent' },
} = {}) {
  if (!hostScanComplete) return { action: 'blocked', reason: 'host_process_scan_incomplete' };
  if (!Array.isArray(pm2Entries) || !Array.isArray(hostProcesses))
    return { action: 'blocked', reason: 'supervisor_inventory_invalid' };
  if (pm2Entries.length > 1) return { action: 'blocked', reason: 'multiple_pm2_app_entries' };
  if (hostProcesses.length > 1) return { action: 'blocked', reason: 'multiple_ocha_host_processes' };
  if (!runtimeLock || ['invalid', 'unknown'].includes(runtimeLock.state)) {
    return { action: 'blocked', reason: 'runtime_lock_unverifiable' };
  }

  const pm2 = pm2Entries[0] || null;
  const processInfo = hostProcesses[0] || null;
  const pm2Online = pm2?.status === 'online';

  if (runtimeLock.state === 'active') {
    if (processInfo?.pid === runtimeLock.pid && pm2Online && Number(pm2.pid) === Number(runtimeLock.pid)) {
      return { action: 'already_running', reason: 'single_verified_pm2_instance', pid: runtimeLock.pid };
    }
    return { action: 'blocked', reason: 'active_runtime_lock_not_owned_by_verified_pm2_instance' };
  }

  if (processInfo) {
    if (pm2Online && Number(pm2.pid) === Number(processInfo.pid)) {
      return { action: 'already_running', reason: 'single_verified_pm2_instance', pid: processInfo.pid };
    }
    return { action: 'blocked', reason: 'unmanaged_or_mismatched_ocha_process' };
  }

  if (pm2Online) return { action: 'blocked', reason: 'pm2_online_without_verified_host_process' };
  if (pm2 && ['stopped', 'errored', 'stopping'].includes(pm2.status)) {
    return { action: 'start_existing_app', reason: 'registered_pm2_app_stopped' };
  }
  if (pm2) return { action: 'blocked', reason: 'pm2_app_state_not_safe_to_start' };
  if (runtimeLock.state === 'stale') return { action: 'start_new_app', reason: 'stale_lock_owner_not_running' };
  return { action: 'start_new_app', reason: 'no_active_ocha_process' };
}
