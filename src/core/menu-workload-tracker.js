import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { resolveDataPath } from './storage-paths.js';
import { rankMenuRecommendations } from './menu-recommendation-worker.js';

const RETENTION_MS = 30 * 24 * 60 * 60_000;
const MAX_EVENTS = 5000;
const MAX_USERS = 2000;
const MAX_USER_EVENTS = 50;
const MAX_ENABLED_USERS = 2000;
const DATA_FILE = resolveDataPath('private', 'menu-analytics.json');
const KEY_FILE = resolveDataPath('private', 'menu-analytics.key');
let mutationQueue = Promise.resolve();
let worker = null;
let workerCounter = 0;
const workerPending = new Map();

function queueMutation(operation) {
  const result = mutationQueue.then(operation);
  mutationQueue = result.catch(() => {});
  return result;
}

async function getSalt() {
  const privateDirectory = resolveDataPath('private');
  await fs.mkdir(privateDirectory, { recursive: true, mode: 0o700 });
  await fs.chmod(privateDirectory, 0o700).catch(() => {});
  try {
    const value = await fs.readFile(KEY_FILE);
    if (value.length === 32) {
      await fs.chmod(KEY_FILE, 0o600).catch(() => {});
      return value;
    }
    throw new Error('Menu analytics key has invalid length; preserve the original key for existing profiles.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const value = crypto.randomBytes(32);
    try {
      await fs.writeFile(KEY_FILE, value, { flag: 'wx', mode: 0o600 });
      return value;
    } catch (writeError) {
      // Another process may have created the first-run key after our ENOENT read.
      if (writeError.code !== 'EEXIST') throw writeError;
      const existing = await fs.readFile(KEY_FILE);
      if (existing.length !== 32)
        throw new Error('Menu analytics key has invalid length after concurrent initialization.');
      return existing;
    }
  }
}

function pseudonym(salt, identity) {
  const normalized = String(identity || '')
    .trim()
    .toLowerCase();
  if (!normalized) return '';
  return crypto.createHmac('sha256', salt).update(normalized).digest('hex');
}

async function readState() {
  try {
    const parsed = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    return {
      schemaVersion: 1,
      events: Array.isArray(parsed.events) ? parsed.events : [],
      enabledUsers: Array.isArray(parsed.enabledUsers) ? parsed.enabledUsers : [],
    };
  } catch (error) {
    if (error.code === 'ENOENT') return { schemaVersion: 1, events: [], enabledUsers: [] };
    throw error;
  }
}

async function writeState(state) {
  const directory = resolveDataPath('private');
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.chmod(directory, 0o700).catch(() => {});
  const temp = `${DATA_FILE}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(state)}\n`, { flag: 'wx', mode: 0o600 });
  await fs.rename(temp, DATA_FILE);
  try {
    await fs.chmod(DATA_FILE, 0o600);
  } catch {}
}

function pruneState(state, now = Date.now()) {
  const cutoff = now - RETENTION_MS;
  state.events = state.events
    .filter(event => Number.isFinite(event.at) && event.at >= cutoff && typeof event.userKey === 'string')
    .slice(-MAX_EVENTS);
  const users = [...new Set(state.events.map(event => event.userKey))];
  if (users.length > MAX_USERS) {
    const keep = new Set(users.slice(-MAX_USERS));
    state.events = state.events.filter(event => keep.has(event.userKey));
  }
  state.enabledUsers = [...new Set(state.enabledUsers)].slice(-MAX_ENABLED_USERS);
  return state;
}

async function appendUserEvent(identity, event) {
  if (!identity) return false;
  return queueMutation(async () => {
    const salt = await getSalt();
    const userKey = pseudonym(salt, identity);
    const state = pruneState(await readState());
    if (!state.enabledUsers.includes(userKey)) return false;
    state.events.push({
      userKey,
      command: String(event.command || '')
        .toLowerCase()
        .slice(0, 48),
      category: String(event.category || 'other')
        .toLowerCase()
        .slice(0, 32),
      kind: String(event.kind || 'command').slice(0, 24),
      at: Date.now(),
    });
    // Keep a bounded recent window for each pseudonymous user.
    const userEvents = state.events.filter(item => item.userKey === userKey);
    if (userEvents.length > MAX_USER_EVENTS) {
      const removeCount = userEvents.length - MAX_USER_EVENTS;
      const removed = new Set(userEvents.slice(0, removeCount));
      state.events = state.events.filter(item => !removed.has(item));
    }
    await writeState(pruneState(state));
    return true;
  });
}

export async function recordMenuCommandUsage({ sender, command, category, menu = true } = {}) {
  if (!menu || !command || String(command).startsWith('_')) return false;
  return appendUserEvent(sender, { command, category, kind: 'command' });
}

export async function recordMenuView(sender) {
  return appendUserEvent(sender, { command: 'menu', category: 'menu', kind: 'menu_view' });
}

export async function recordMenuCategoryOpen(sender, category) {
  const normalized = String(category || '').toLowerCase();
  if (!normalized) return false;
  return appendUserEvent(sender, { command: `menu:${normalized}`, category: normalized, kind: 'category_open' });
}

export async function setMenuAnalyticsPrivacy(sender, action) {
  return queueMutation(async () => {
    const salt = await getSalt();
    const userKey = pseudonym(salt, sender);
    if (!userKey) throw new Error('Identitas pengguna tidak tersedia.');
    const state = pruneState(await readState());
    const normalized = String(action || '').toLowerCase();
    if (normalized === 'off') {
      state.events = state.events.filter(event => event.userKey !== userKey);
      state.enabledUsers = state.enabledUsers.filter(item => item !== userKey);
    } else if (normalized === 'on') {
      if (!state.enabledUsers.includes(userKey)) state.enabledUsers.push(userKey);
    } else if (normalized === 'reset') {
      state.events = state.events.filter(event => event.userKey !== userKey);
    } else if (normalized !== 'status') {
      throw new Error('Pilihan privasi harus on, off, status, atau reset.');
    }
    await writeState(pruneState(state));
    return {
      enabled: state.enabledUsers.includes(userKey),
      retainedEvents: state.events.filter(event => event.userKey === userKey).length,
    };
  });
}

export async function getMenuAnalyticsSnapshot(sender) {
  const salt = await getSalt();
  const userKey = pseudonym(salt, sender);
  const state = pruneState(await readState());
  const userEvents = state.events.filter(event => event.userKey === userKey);
  const categories = new Map();
  for (const event of state.events)
    if (event.kind === 'category_open') categories.set(event.category, (categories.get(event.category) || 0) + 1);
  return {
    totalMenuViews: state.events.filter(event => event.kind === 'menu_view').length,
    totalCategoryOpens: state.events.filter(event => event.kind === 'category_open').length,
    totalCommandUses: state.events.filter(event => event.kind === 'command').length,
    userCommandUses: userEvents.filter(event => event.kind === 'command').length,
    userMenuViews: userEvents.filter(event => event.kind === 'menu_view').length,
    categoryOpens: Object.fromEntries(categories),
    userEnabled: state.enabledUsers.includes(userKey),
    trackedUsers: new Set(state.events.map(event => event.userKey)).size,
  };
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./menu-recommendation-worker.js', import.meta.url), { type: 'module' });
  worker.unref();
  worker.on('message', message => {
    const pending = workerPending.get(message?.id);
    if (!pending) return;
    workerPending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.error) pending.reject(new Error(message.error));
    else pending.resolve(message.recommendations || []);
  });
  worker.on('error', error => {
    for (const pending of workerPending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    workerPending.clear();
    worker = null;
  });
  worker.on('exit', code => {
    if (code !== 0) {
      for (const pending of workerPending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(`Menu recommendation worker exited (${code}).`));
      }
      workerPending.clear();
    }
    worker = null;
  });
  return worker;
}

async function rankWithWorker(payload) {
  const instance = ensureWorker();
  const id = ++workerCounter;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      workerPending.delete(id);
      reject(new Error('Menu recommendation worker timed out.'));
    }, 1200);
    workerPending.set(id, { resolve, reject, timer });
    instance.postMessage({ type: 'rank', id, payload });
  });
}

export async function recommendMenuCommands({ sender, candidates = [], limit = 3, enabled = true } = {}) {
  if (!enabled || !sender || !candidates.length) return [];
  const salt = await getSalt();
  const userKey = pseudonym(salt, sender);
  const state = pruneState(await readState());
  if (!state.enabledUsers.includes(userKey)) return [];
  const userEvents = state.events.filter(event => event.userKey === userKey && event.kind === 'command');
  const globalEvents = state.events.filter(event => event.kind === 'command');
  const payload = { candidates, userEvents, globalEvents, limit, now: Date.now() };
  try {
    return await rankWithWorker(payload);
  } catch {
    return rankMenuRecommendations(payload);
  }
}

export async function shutdownMenuRecommendationWorker() {
  const current = worker;
  worker = null;
  for (const pending of workerPending.values()) {
    clearTimeout(pending.timer);
    pending.reject(new Error('Menu recommendation worker stopped.'));
  }
  workerPending.clear();
  if (current) await current.terminate();
}

export async function getMenuTrackerDiagnostics() {
  const state = pruneState(await readState());
  return {
    events: state.events.length,
    pseudonymousUsers: new Set(state.events.map(event => event.userKey)).size,
    retentionDays: 30,
    maxEvents: MAX_EVENTS,
    workerActive: Boolean(worker),
    rawMessageContentStored: false,
    rawJidsStored: false,
  };
}

export const menuWorkloadTestHooks = Object.freeze({
  pseudonym,
  pruneState,
  rankMenuRecommendations,
  constants: { RETENTION_MS, MAX_EVENTS, MAX_USERS, MAX_USER_EVENTS },
});
