import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_AUTH_RECOVERY_COOLDOWN_MS = 15 * 60_000;
export const PAIRING_SOCKET_OPEN_TIMEOUT_MS = 20_000;
export const PAIRING_SOCKET_STABLE_WINDOW_MS = 5_000;
export const PAIRING_SOCKET_POLL_INTERVAL_MS = 100;
export const PAIRING_REQUEST_MAX_ATTEMPTS = 2;
export const PAIRING_REQUEST_RETRY_DELAY_MS = 5_000;

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

/**
 * Baileys writes `creds.me` while preparing a phone-number pairing request.
 * It is not proof that a companion device has been registered. The explicit
 * registered flag is the only registration signal accepted by this project.
 */
export function isWhatsAppCredentialsRegistered(creds) {
  return creds?.registered === true;
}

/**
 * Only Baileys DisconnectReason.loggedOut (401) is treated as definitive
 * authentication rejection. Message text such as "Connection Failure" alone
 * is not enough: 405/428/408/503 can be transport/protocol failures.
 */
export function shouldRecoverRejectedWhatsAppAuth({ code, recoveryUsed = false } = {}) {
  return Number(code) === 401 && recoveryUsed !== true;
}

export function isWhatsAppWebSocketOpen(sock) {
  const ws = sock?.ws;
  return ws?.isOpen === true || Number(ws?.readyState) === 1;
}

/** Wait until the underlying Baileys WebSocket is actually open. */
export async function waitForWhatsAppWebSocketOpen(
  sock,
  {
    timeoutMs = PAIRING_SOCKET_OPEN_TIMEOUT_MS,
    pollIntervalMs = PAIRING_SOCKET_POLL_INTERVAL_MS,
    isCurrent = () => true,
    now = Date.now,
    pause = sleep,
  } = {},
) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  const interval = Math.max(10, Number(pollIntervalMs) || PAIRING_SOCKET_POLL_INTERVAL_MS);
  const deadline = now() + timeout;

  while (true) {
    if (!isCurrent()) return { ready: false, reason: 'socket_replaced' };
    if (isWhatsAppWebSocketOpen(sock)) return { ready: true, reason: 'websocket_open' };

    const ws = sock?.ws;
    const readyState = Number(ws?.readyState);
    if (ws?.isClosed === true || ws?.isClosing === true || readyState === 2 || readyState === 3) {
      return { ready: false, reason: 'websocket_closed' };
    }

    const remaining = deadline - now();
    if (remaining <= 0) return { ready: false, reason: 'websocket_open_timeout' };
    await pause(Math.min(interval, remaining));
  }
}

/**
 * Wait for the WebSocket to remain OPEN for a short settling window. A single
 * `connecting` event or a momentary OPEN transition is not sufficient: the
 * underlying transport can close while Baileys is still validating the login.
 */
export async function waitForWhatsAppWebSocketStable(
  sock,
  {
    timeoutMs = PAIRING_SOCKET_OPEN_TIMEOUT_MS,
    stableMs = PAIRING_SOCKET_STABLE_WINDOW_MS,
    pollIntervalMs = PAIRING_SOCKET_POLL_INTERVAL_MS,
    isCurrent = () => true,
    now = Date.now,
    pause = sleep,
  } = {},
) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  const stableWindow = Math.max(0, Number(stableMs) || 0);
  const interval = Math.max(10, Number(pollIntervalMs) || PAIRING_SOCKET_POLL_INTERVAL_MS);
  const deadline = now() + timeout;
  let openSince = null;

  while (true) {
    if (!isCurrent()) return { ready: false, reason: 'socket_replaced' };
    const currentTime = now();
    if (isWhatsAppWebSocketOpen(sock)) {
      if (openSince === null) openSince = currentTime;
      if (currentTime - openSince >= stableWindow) {
        return { ready: true, reason: 'websocket_stable', stableForMs: currentTime - openSince };
      }
    } else {
      openSince = null;
      const ws = sock?.ws;
      const readyState = Number(ws?.readyState);
      if (ws?.isClosed === true || ws?.isClosing === true || readyState === 2 || readyState === 3) {
        return { ready: false, reason: 'websocket_closed' };
      }
    }

    const remaining = deadline - currentTime;
    if (remaining <= 0) return { ready: false, reason: 'websocket_stability_timeout' };
    const stableRemaining = openSince === null ? interval : Math.max(1, stableWindow - (currentTime - openSince));
    await pause(Math.min(interval, remaining, stableRemaining));
  }
}

/**
 * requestPairingCode() can emit creds.update before its first network write.
 * If that write fails with 428, remove only the uncommitted pairing markers;
 * preserve identity keys and every other auth file.
 */
export function clearUncommittedPairingArtifacts(creds, targetPhone) {
  if (!creds || isWhatsAppCredentialsRegistered(creds)) return false;
  const phone = String(targetPhone ?? '').replace(/\D/g, '');
  if (!/^\d{8,15}$/.test(phone)) return false;
  const expectedJid = `${phone}@s.whatsapp.net`;
  if (creds.me?.id !== expectedJid || typeof creds.pairingCode !== 'string' || !creds.pairingCode) return false;

  delete creds.pairingCode;
  delete creds.me;
  return true;
}

async function readRecoveryLedger(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!parsed || parsed.schemaVersion !== 1 || !Number.isFinite(Number(parsed.cooldownUntilMs))) {
      throw new Error('WhatsApp auth recovery ledger has an unsupported or invalid schema.');
    }
    return parsed;
  } catch (error) {
    if (error?.code === 'ENOENT') return { schemaVersion: 1, cooldownUntilMs: 0, recoveries: 0 };
    throw error;
  }
}

async function writeJsonAtomically(file, value) {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  const handle = await fs.open(temporary, 'wx', 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(temporary, file);
  await fs.chmod(file, 0o600).catch(() => {});
}

/**
 * Quarantine (never hard-delete) the complete multi-file auth directory after
 * a definitive 401. Moving the entire directory avoids mixing stale creds.json
 * with old Signal key shards. A persisted cooldown prevents restart loops.
 */
export async function quarantineWhatsAppAuthDirectory({
  authDir,
  ledgerPath,
  statusCode = 401,
  cooldownMs = DEFAULT_AUTH_RECOVERY_COOLDOWN_MS,
  now = Date.now,
  processId = process.pid,
  allowedRoot = process.cwd(),
} = {}) {
  if (Number(statusCode) !== 401) return { quarantined: false, reason: 'not_a_definitive_logout' };
  if (!authDir || !ledgerPath) throw new Error('authDir and ledgerPath are required.');

  const source = path.resolve(authDir);
  const root = path.parse(source).root;
  const safeRoot = path.resolve(allowedRoot);
  const relativeAuthPath = path.relative(safeRoot, source);
  if (
    source === root ||
    source === safeRoot ||
    relativeAuthPath.startsWith('..') ||
    path.isAbsolute(relativeAuthPath)
  ) {
    throw new Error(
      'Refusing to quarantine a filesystem root, the application root, or an auth path outside the allowed application directory.',
    );
  }

  let stat;
  try {
    stat = await fs.lstat(source);
  } catch (error) {
    if (error?.code === 'ENOENT') return { quarantined: false, reason: 'auth_directory_missing' };
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error('WhatsApp auth path must be a real directory; symlinks and non-directory paths are rejected.');
  }

  const realRoot = await fs.realpath(safeRoot);
  const realAuthParent = await fs.realpath(path.dirname(source));
  const realAuthPath = path.join(realAuthParent, path.basename(source));
  const realAuthRelative = path.relative(realRoot, realAuthPath);
  if (realAuthRelative.startsWith('..') || path.isAbsolute(realAuthRelative)) {
    throw new Error('WhatsApp auth path resolves through a parent symlink outside the allowed application directory.');
  }

  const ledgerFile = path.resolve(ledgerPath);
  const relativeLedgerPath = path.relative(safeRoot, ledgerFile);
  if (relativeLedgerPath.startsWith('..') || path.isAbsolute(relativeLedgerPath)) {
    throw new Error('WhatsApp recovery ledger must remain inside the allowed application directory.');
  }
  await fs.mkdir(path.dirname(ledgerFile), { recursive: true, mode: 0o700 });
  const realLedgerParent = await fs.realpath(path.dirname(ledgerFile));
  const realLedgerRelative = path.relative(realRoot, path.join(realLedgerParent, path.basename(ledgerFile)));
  if (realLedgerRelative.startsWith('..') || path.isAbsolute(realLedgerRelative)) {
    throw new Error(
      'WhatsApp recovery ledger resolves through a parent symlink outside the allowed application directory.',
    );
  }
  const currentTime = Number(now());
  const cooldown = Math.max(60_000, Number(cooldownMs) || DEFAULT_AUTH_RECOVERY_COOLDOWN_MS);
  const previous = await readRecoveryLedger(ledgerFile);
  if (Number(previous.cooldownUntilMs) > currentTime) {
    return {
      quarantined: false,
      reason: 'recovery_cooldown_active',
      cooldownUntilMs: Number(previous.cooldownUntilMs),
      previousBackup: previous.backupDirectory || null,
    };
  }

  const stamp = new Date(currentTime).toISOString().replace(/[:.]/g, '-');
  let backup = `${source}.invalid-${stamp}-${processId}`;
  for (let suffix = 1; ; suffix += 1) {
    try {
      await fs.lstat(backup);
      backup = `${source}.invalid-${stamp}-${processId}-${suffix}`;
    } catch (error) {
      if (error?.code === 'ENOENT') break;
      throw error;
    }
  }

  const reserved = {
    schemaVersion: 1,
    lastRecoveryAt: new Date(currentTime).toISOString(),
    cooldownUntilMs: currentTime + cooldown,
    recoveries: Math.max(0, Number(previous.recoveries) || 0) + 1,
    statusCode: 401,
    backupDirectory: path.basename(backup),
    state: 'reserved',
  };
  await writeJsonAtomically(ledgerFile, reserved);

  await fs.rename(source, backup);
  try {
    await fs.mkdir(source, { recursive: true, mode: 0o700 });
    await fs.chmod(source, 0o700).catch(() => {});
  } catch (error) {
    await fs.rename(backup, source).catch(restoreError => {
      error.restoreError = restoreError;
    });
    throw error;
  }

  const completed = { ...reserved, state: 'quarantined' };
  await writeJsonAtomically(ledgerFile, completed);
  return {
    quarantined: true,
    reason: 'logged_out_401',
    authDir: source,
    backupDir: backup,
    cooldownUntilMs: completed.cooldownUntilMs,
    recoveryCount: completed.recoveries,
  };
}
