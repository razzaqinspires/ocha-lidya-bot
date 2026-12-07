import fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const WHATSAPP_INCIDENT_JOURNAL_RELATIVE_PATH = path.join('data', 'operations', 'whatsapp-incidents.jsonl');
export const WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES = 512 * 1024;
export const WHATSAPP_INCIDENT_JOURNAL_ARCHIVES = 3;

const ALLOWED_EVENTS = new Set([
  'connection_closed',
  'auth_quarantine_started',
  'auth_quarantine_blocked',
  'auth_quarantine_completed',
  'auth_quarantine_failed',
]);
let writeQueue = Promise.resolve();

function safeCode(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 999 ? number : null;
}

function safeReason(value) {
  if (typeof value !== 'string' || !value) return null;
  const normalized = value.toLowerCase();
  if (normalized.includes('timeout')) return 'timeout';
  if (normalized.includes('conflict')) return 'conflict';
  if (normalized.includes('stream')) return 'stream_error';
  if (normalized.includes('loggedout') || normalized.includes('logged_out')) return 'logged_out';
  if (normalized.includes('websocket')) return 'websocket';
  if (normalized.includes('cooldown')) return 'recovery_cooldown_active';
  if (normalized.includes('auth') || normalized.includes('credential')) return 'auth_recovery';
  if (normalized.includes('connection')) return 'connection_closed';
  if (/^e[a-z0-9_]{2,24}$/i.test(value)) return 'filesystem_or_runtime_error';
  return 'other';
}

function safeErrorClass(value) {
  const allowed = new Set([
    'Error',
    'TypeError',
    'RangeError',
    'ReferenceError',
    'SyntaxError',
    'AbortError',
    'TimeoutError',
    'AggregateError',
    'AssertionError',
    'SystemError',
  ]);
  return allowed.has(value) ? value : value ? 'OtherError' : null;
}

async function rotateIfNeeded(file) {
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch (error) {
    if (error?.code === 'ENOENT') return;
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile())
    throw new Error('WhatsApp incident journal must be a regular file; symlinks are rejected.');
  if (stat.size < WHATSAPP_INCIDENT_JOURNAL_MAX_BYTES) return;
  for (let index = WHATSAPP_INCIDENT_JOURNAL_ARCHIVES; index >= 1; index -= 1) {
    const source = index === 1 ? file : `${file}.${index - 1}`;
    const destination = `${file}.${index}`;
    if (index === WHATSAPP_INCIDENT_JOURNAL_ARCHIVES) await fs.rm(destination, { force: true });
    try {
      await fs.rename(source, destination);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
}

async function appendRecord(
  { event, statusCode, generation, reason, errorName } = {},
  { root = process.cwd(), now = Date.now } = {},
) {
  if (!ALLOWED_EVENTS.has(event)) throw new Error('Unsupported WhatsApp incident event.');
  const directory = path.resolve(root, 'data', 'operations');
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const realRoot = await fs.realpath(path.resolve(root));
  const realDirectory = await fs.realpath(directory);
  const relative = path.relative(realRoot, realDirectory);
  if (relative.startsWith('..') || path.isAbsolute(relative))
    throw new Error('WhatsApp incident journal directory escapes the application root.');
  const file = path.join(realDirectory, 'whatsapp-incidents.jsonl');
  await rotateIfNeeded(file);
  const record = {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    at: new Date(Number(now())).toISOString(),
    event,
    statusCode: safeCode(statusCode),
    generation: Number.isSafeInteger(Number(generation)) && Number(generation) >= 0 ? Number(generation) : null,
    reason: safeReason(reason),
    errorName: safeErrorClass(errorName),
  };
  const appendFlags = fsConstants.O_APPEND | fsConstants.O_CREAT | fsConstants.O_WRONLY | (fsConstants.O_NOFOLLOW || 0);
  const handle = await fs.open(file, appendFlags, 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(record)}\n`, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.chmod(file, 0o600).catch(() => {});
  return { file, record };
}

/** Append a privacy-minimized, bounded operational incident record. */
export function appendWhatsAppIncident(input, options) {
  const operation = writeQueue.catch(() => {}).then(() => appendRecord(input, options));
  writeQueue = operation;
  return operation;
}

/** Read a bounded, allow-listed view for local operator diagnostics. */
export async function readRecentWhatsAppIncidents({ root = process.cwd(), limit = 50 } = {}) {
  const file = path.resolve(root, WHATSAPP_INCIDENT_JOURNAL_RELATIVE_PATH);
  const realRoot = await fs.realpath(path.resolve(root));
  const realParent = await fs.realpath(path.dirname(file)).catch(error => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });
  if (realParent) {
    const relativeParent = path.relative(realRoot, realParent);
    if (relativeParent.startsWith('..') || path.isAbsolute(relativeParent)) {
      throw new Error('WhatsApp incident journal directory escapes the application root.');
    }
  }
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch (error) {
    if (error?.code === 'ENOENT') return { file, incidents: [] };
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile())
    throw new Error('WhatsApp incident journal must be a regular file; symlinks are rejected.');
  const max = Math.min(200, Math.max(1, Math.trunc(Number(limit) || 50)));
  const readFlags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW || 0);
  const handle = await fs.open(file, readFlags);
  let source;
  try {
    source = await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
  const lines = source.split(/\r?\n/).filter(Boolean).slice(-max);
  const incidents = [];
  for (const line of lines) {
    try {
      const item = JSON.parse(line);
      if (item?.schemaVersion !== 1 || !ALLOWED_EVENTS.has(item.event)) continue;
      incidents.push({
        at: typeof item.at === 'string' ? item.at : null,
        event: item.event,
        statusCode: safeCode(item.statusCode),
        generation: Number.isSafeInteger(item.generation) ? item.generation : null,
        reason: safeReason(item.reason),
        errorName: safeErrorClass(item.errorName),
      });
    } catch {}
  }
  return { file, incidents };
}

/** Wait for all queued incident appends before graceful process exit. */
export function flushWhatsAppIncidentJournal() {
  return writeQueue;
}
