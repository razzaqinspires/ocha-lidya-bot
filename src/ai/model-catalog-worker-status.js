const formatTimestamp = value =>
  value ? new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : 'belum tersedia';

export function formatModelCatalogWorkerStatus(scheduler = {}) {
  const healthy = scheduler.workerHealthy === true && scheduler.workerActive === true;
  const processAlive = scheduler.workerProcessAlive === true;
  const lifecycle = String(scheduler.workerLifecycle || 'UNKNOWN');
  const healthLabel = healthy ? 'HEALTHY' : processAlive ? 'DEGRADED / NOT HEALTHY' : 'NOT RUNNING';
  const pidLabel =
    Number.isSafeInteger(Number(scheduler.workerPid)) && Number(scheduler.workerPid) > 0
      ? `PID ${Number(scheduler.workerPid)}`
      : 'PID unavailable';
  return `Detached worker: ${healthLabel} · lifecycle ${lifecycle} · ${pidLabel} · process ${processAlive ? 'alive' : 'not verified/alive'} · heartbeat ${formatTimestamp(scheduler.workerHeartbeatAt)}`;
}
