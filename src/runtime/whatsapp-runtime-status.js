import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { isProcessIdentityVerifiedAlive } from '../ai/process-lock.js';

export const WHATSAPP_RUNTIME_STATUS_RELATIVE_PATH = path.join('data', 'runtime', 'whatsapp-runtime.json');
export const WHATSAPP_RUNTIME_HEARTBEAT_MAX_AGE_MS = 45_000;

export async function writeWhatsAppRuntimeStatus(snapshot, { root = process.cwd() } = {}) {
  const destination = path.resolve(root, WHATSAPP_RUNTIME_STATUS_RELATIVE_PATH);
  await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = `${destination}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', 0o600);
    await handle.writeFile(`${JSON.stringify(snapshot, null, 2)}\n`);
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.rename(temporary, destination);
    await fs.chmod(destination, 0o600);
    const directory = await fs.open(path.dirname(destination), 'r').catch(() => null);
    if (directory) {
      try {
        await directory.sync();
      } catch {}
      await directory.close().catch(() => {});
    }
  } catch (error) {
    await handle?.close().catch(() => {});
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return destination;
}

export async function readWhatsAppRuntimeStatus({
  root = process.cwd(),
  now = Date.now(),
  heartbeatMaxAgeMs = WHATSAPP_RUNTIME_HEARTBEAT_MAX_AGE_MS,
} = {}) {
  const filePath = path.resolve(root, WHATSAPP_RUNTIME_STATUS_RELATIVE_PATH);
  let status;
  try {
    status = JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
    return {
      filePath,
      status: null,
      processAlive: false,
      identityVerified: false,
      heartbeatFresh: false,
      liveState: error?.code === 'ENOENT' ? 'NOT_STARTED' : 'UNREADABLE',
      reason: error?.code === 'ENOENT' ? 'runtime_status_missing' : 'runtime_status_unreadable',
    };
  }

  const pid = Number(status?.pid);
  const identityVerified = Boolean(
    Number.isSafeInteger(pid) &&
    pid > 1 &&
    Number.isSafeInteger(status?.processIdentity?.startTicks) &&
    (await isProcessIdentityVerifiedAlive({ pid, processIdentity: status.processIdentity })),
  );
  const heartbeatAt = Date.parse(status?.updatedAt || '');
  const heartbeatAgeMs = Number.isFinite(heartbeatAt) ? Math.max(0, now - heartbeatAt) : Infinity;
  const heartbeatFresh = heartbeatAgeMs <= heartbeatMaxAgeMs;
  const processAlive = identityVerified;

  let liveState = 'PROCESS_RUNNING_STATE_UNKNOWN';
  let reason = null;
  if (!processAlive) {
    liveState = 'PROCESS_STOPPED';
    reason = 'process_identity_not_alive';
  } else if (!heartbeatFresh) {
    liveState = 'PROCESS_HEARTBEAT_STALE';
    reason = 'runtime_heartbeat_stale';
  } else if (status.interventionRequired?.active === true) {
    liveState = 'INTERVENTION_REQUIRED';
    reason = status.interventionRequired.reason || 'whatsapp_owner_intervention_required';
  } else if (status.connectionState === 'open' && status.socket?.isOpen === true) {
    liveState = 'SOCKET_OPEN';
  } else if (status.reconnectPending === true || status.connectionState === 'connecting') {
    liveState = 'RECONNECTING';
  } else {
    liveState = 'PROCESS_RUNNING_SOCKET_NOT_OPEN';
    reason = status.lastDisconnect?.statusCode
      ? `last_disconnect_${status.lastDisconnect.statusCode}`
      : 'socket_not_open';
  }

  return {
    filePath,
    status,
    processAlive,
    identityVerified,
    heartbeatFresh,
    heartbeatAgeMs: Number.isFinite(heartbeatAgeMs) ? heartbeatAgeMs : null,
    liveState,
    reason,
  };
}
