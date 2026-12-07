import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const LOCK_SCHEMA_VERSION = 1;

function parseProcStat(value) {
  const close = value.lastIndexOf(')');
  if (close < 0) return null;
  const fields = value
    .slice(close + 1)
    .trim()
    .split(/\s+/);
  const startTicks = Number(fields[19]); // /proc/<pid>/stat field 22 (starttime).
  return Number.isSafeInteger(startTicks) && startTicks >= 0 ? startTicks : null;
}

export async function readProcessIdentity(pid = process.pid) {
  const normalizedPid = Number(pid);
  if (!Number.isSafeInteger(normalizedPid) || normalizedPid <= 0) return null;
  try {
    const [stat, commandLine] = await Promise.all([
      fs.readFile(`/proc/${normalizedPid}/stat`, 'utf8'),
      fs.readFile(`/proc/${normalizedPid}/cmdline`, 'utf8'),
    ]);
    const startTicks = parseProcStat(stat);
    const args = commandLine.split('\0').filter(Boolean);
    if (startTicks === null || !args.length) return null;
    const commandHash = crypto.createHash('sha256').update(commandLine).digest('hex');
    return { pid: normalizedPid, startTicks, commandHash, entrypoint: args[1] || args[0] };
  } catch {
    return null;
  }
}

async function inspectOwner(record) {
  const pid = Number(record?.pid);
  if (!Number.isSafeInteger(pid) || pid <= 0) return { alive: false, identity: null, verified: false };
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch (error) {
    if (error.code === 'EPERM') alive = true;
  }
  if (!alive) return { alive: false, identity: null, verified: false };

  const actual = await readProcessIdentity(pid);
  const expected = record?.processIdentity;
  if (!expected || !Number.isSafeInteger(expected.startTicks)) {
    // Legacy lock records cannot distinguish a reused PID. Be conservative.
    return { alive: true, identity: actual, verified: false };
  }
  const verified = Boolean(
    actual &&
    actual.startTicks === expected.startTicks &&
    (!expected.commandHash || actual.commandHash === expected.commandHash) &&
    (!expected.entrypoint || actual.entrypoint === expected.entrypoint),
  );
  return { alive: verified, identity: actual, verified };
}

async function readRecord(filePath) {
  let raw;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch {
    return { record: null, raw: null };
  }
  try {
    return { record: JSON.parse(raw), raw };
  } catch {
    return { record: null, raw };
  }
}

async function restoreQuarantinedLock(quarantinePath, lockPath) {
  try {
    // link() creates the destination only if it does not already exist.
    await fs.link(quarantinePath, lockPath);
    await fs.unlink(quarantinePath);
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    // A newer owner already created the canonical lock. Preserve the moved
    // record for diagnosis rather than overwriting or deleting that owner.
    return false;
  }
}

async function acquireRecoveryGuard(lockPath) {
  const guardPath = `${lockPath}.recovery`;
  const token = crypto.randomUUID();
  const record = {
    pid: process.pid,
    token,
    startedAt: new Date().toISOString(),
    processIdentity: await readProcessIdentity(process.pid),
  };
  let handle;
  try {
    handle = await fs.open(guardPath, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') return null;
    throw error;
  }
  try {
    await handle.writeFile(`${JSON.stringify(record)}\n`);
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
  await handle.close();
  return {
    async release() {
      const current = await readRecord(guardPath);
      if (current.record?.token !== token || current.record?.pid !== process.pid) return false;
      await fs.unlink(guardPath);
      return true;
    },
  };
}

async function reclaimStaleLock(lockPath, staleAfterMs) {
  const guard = await acquireRecoveryGuard(lockPath);
  if (!guard) return 'busy';
  try {
    const observed = await readRecord(lockPath);
    if (!observed.raw) return 'retry';
    const owner = await inspectOwner(observed.record);
    if (owner.alive) return 'busy';

    const stat = await fs.stat(lockPath).catch(() => null);
    if (!observed.record && (!stat || Date.now() - stat.mtimeMs <= staleAfterMs)) return 'busy';
    if (observed.record) {
      const hasPid = Number.isSafeInteger(Number(observed.record.pid)) && Number(observed.record.pid) > 0;
      if (!hasPid && (!stat || Date.now() - stat.mtimeMs <= staleAfterMs)) return 'busy';
    }

    const quarantinePath = `${lockPath}.stale.${process.pid}.${crypto.randomUUID()}`;
    try {
      await fs.rename(lockPath, quarantinePath);
    } catch (error) {
      if (error.code === 'ENOENT') return 'retry';
      throw error;
    }

    const moved = await readRecord(quarantinePath);
    const sameRecord = Boolean(observed.raw && moved.raw && observed.raw === moved.raw);
    if (!sameRecord) {
      await restoreQuarantinedLock(quarantinePath, lockPath);
      return 'busy';
    }
    const movedOwner = await inspectOwner(moved.record);
    if (movedOwner.alive) {
      await restoreQuarantinedLock(quarantinePath, lockPath);
      return 'busy';
    }
    await fs.unlink(quarantinePath);
    return 'retry';
  } finally {
    await guard.release().catch(() => {});
  }
}

export async function acquireProcessLock(lockPath, { owner = 'unknown', staleAfterMs = 5 * 60_000 } = {}) {
  await fs.mkdir(path.dirname(lockPath), { recursive: true, mode: 0o700 });
  const token = crypto.randomUUID();
  const processIdentity = await readProcessIdentity(process.pid);
  const record = {
    schemaVersion: LOCK_SCHEMA_VERSION,
    pid: process.pid,
    token,
    owner,
    startedAt: new Date().toISOString(),
    processIdentity,
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const recoveryGuardExists = await fs.access(`${lockPath}.recovery`).then(
      () => true,
      () => false,
    );
    if (recoveryGuardExists) return null;
    try {
      const handle = await fs.open(lockPath, 'wx', 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(record)}\n`);
        await handle.sync();
      } finally {
        await handle.close();
      }
      let released = false;
      return {
        ...record,
        async isOwned() {
          const current = await readRecord(lockPath);
          return current.record?.token === token && current.record?.pid === process.pid;
        },
        async release() {
          if (released) return false;
          const current = await readRecord(lockPath);
          if (current.record?.token !== token || current.record?.pid !== process.pid) {
            released = true;
            return false;
          }
          const quarantinePath = `${lockPath}.release.${process.pid}.${token}`;
          try {
            await fs.rename(lockPath, quarantinePath);
          } catch (error) {
            if (error.code === 'ENOENT') {
              released = true;
              return false;
            }
            throw error;
          }
          const moved = await readRecord(quarantinePath);
          if (moved.record?.token !== token || moved.record?.pid !== process.pid) {
            await restoreQuarantinedLock(quarantinePath, lockPath);
            released = true;
            return false;
          }
          await fs.unlink(quarantinePath);
          released = true;
          return true;
        },
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }

    const observed = await readRecord(lockPath);
    const ownerState = await inspectOwner(observed.record);
    if (ownerState.alive) return null;

    let stale = false;
    if (observed.record) {
      const stat = await fs.stat(lockPath).catch(() => null);
      const age = stat ? Date.now() - stat.mtimeMs : Infinity;
      const hasPid = Number.isSafeInteger(Number(observed.record.pid)) && Number(observed.record.pid) > 0;
      stale = hasPid ? !ownerState.alive : age > staleAfterMs;
    } else {
      const stat = await fs.stat(lockPath).catch(() => null);
      stale = Boolean(stat && Date.now() - stat.mtimeMs > staleAfterMs);
    }
    if (!stale) return null;

    const reclaimed = await reclaimStaleLock(lockPath, staleAfterMs);
    if (reclaimed === 'busy') return null;
  }
  return null;
}

export async function isProcessIdentityAlive(record) {
  return (await inspectOwner(record)).alive;
}

export async function isProcessIdentityVerifiedAlive(record) {
  const owner = await inspectOwner(record);
  return owner.alive && owner.verified;
}
