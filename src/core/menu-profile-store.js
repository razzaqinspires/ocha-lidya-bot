import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveDataPath } from './storage-paths.js';
import { MENU_FONTS, MENU_TEMPLATES } from './menu-renderer.js';

const PROFILE_DIR = resolveDataPath('menu-profiles');
const PRIVATE_DIR = resolveDataPath('private');
const KEY_FILE = path.join(PRIVATE_DIR, 'menu-profile.key');
const MASTER_FILE = path.join(PRIVATE_DIR, 'menu-master-policy.jsonl');
const ELEMENTS = Object.freeze(['none', 'spark', 'leaf', 'fire', 'water', 'moon', 'crown', 'circuit', 'star', 'flower', 'bolt', 'diamond', 'wave', 'sun']);
const ELEMENT_ICONS = Object.freeze({
  none: '', spark: '✦', leaf: '🍃', fire: '🔥', water: '💧', moon: '☾',
  crown: '♛', circuit: '⌘', star: '★', flower: '🌸', bolt: 'ϟ',
  diamond: '◆', wave: '〰', sun: '☀'
});
const SEPARATORS = Object.freeze(['solid', 'double', 'dotted', 'minimal', 'none']);
const LAYOUTS = Object.freeze(['standard', 'compact', 'expanded']);
const MAX_PROFILE_BYTES = 16 * 1024;
let mutationQueue = Promise.resolve();
const canonical = value => JSON.stringify(value);
const digest = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');

export const MENU_PROFILE_DEFAULTS = Object.freeze({
  template: 'corporate',
  font: 'normal',
  order: 'category',
  spacing: 0,
  topBorder: true,
  bottomBorder: true,
  showDescriptions: false,
  pagination: { enabled: false, pageSize: 50 },
  element: 'spark',
  separator: 'solid',
  layout: 'standard',
  showBanner: true,
  showStats: true,
  showRecommendations: true,
  showQuickLinks: true,
  customTitle: '',
  customSubtitle: '',
  customFooter: ''
});

function queueMutation(operation) {
  const result = mutationQueue.then(operation);
  mutationQueue = result.catch(() => {});
  return result;
}

function normalizeIdentity(identity) {
  const value = String(identity || '').trim().toLowerCase();
  if (!value || value.length > 180 || /[\r\n\0]/.test(value)) return '';
  return value;
}

async function getKey() {
  await fs.mkdir(PRIVATE_DIR, { recursive: true, mode: 0o700 });
  await fs.chmod(PRIVATE_DIR, 0o700).catch(() => {});
  try {
    const key = await fs.readFile(KEY_FILE);
    if (key.length !== 32) throw new Error('Menu profile HMAC key has invalid length; existing profiles are preserved.');
    await fs.chmod(KEY_FILE, 0o600).catch(() => {});
    return key;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try {
      const existingProfiles = (await fs.readdir(PROFILE_DIR)).filter(name => /^[a-f0-9]{64}\\.jsonl$/i.test(name));
      if (existingProfiles.length) throw new Error('Menu profile HMAC key is missing while user journals exist; restore the original key backup before continuing.');
    } catch (scanError) {
      if (scanError.code !== 'ENOENT') throw scanError;
    }
    const key = crypto.randomBytes(32);
    try {
      await fs.writeFile(KEY_FILE, key, { flag: 'wx', mode: 0o600 });
      return key;
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError;
      const existing = await fs.readFile(KEY_FILE);
      if (existing.length !== 32) throw new Error('Concurrent menu profile key initialization produced an invalid key.');
      return existing;
    }
  }
}

async function identityKey(identity) {
  const normalized = normalizeIdentity(identity);
  if (!normalized) throw new Error('Identitas WhatsApp tidak tersedia untuk profil menu.');
  return crypto.createHmac('sha256', await getKey()).update(normalized).digest('hex');
}

function sanitizeLabel(value, max = 48) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\*_~`]/g, '')
    .replace(/@/g, '＠')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function normalizeMenuProfile(input = {}, base = MENU_PROFILE_DEFAULTS) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const merged = {
    ...MENU_PROFILE_DEFAULTS,
    ...(base && typeof base === 'object' ? base : {}),
    ...source,
    pagination: {
      ...MENU_PROFILE_DEFAULTS.pagination,
      ...(base?.pagination || {}),
      ...(source.pagination || {})
    }
  };
  const result = { ...MENU_PROFILE_DEFAULTS };
  result.template = Object.hasOwn(MENU_TEMPLATES, merged.template) ? merged.template : MENU_PROFILE_DEFAULTS.template;
  result.font = Object.hasOwn(MENU_FONTS, merged.font) ? merged.font : MENU_PROFILE_DEFAULTS.font;
  result.order = ['category', 'az', 'za'].includes(merged.order) ? merged.order : MENU_PROFILE_DEFAULTS.order;
  result.spacing = Number.isInteger(merged.spacing) ? Math.max(0, Math.min(3, merged.spacing)) : 0;
  for (const key of ['topBorder', 'bottomBorder', 'showDescriptions', 'showBanner', 'showStats', 'showRecommendations', 'showQuickLinks']) {
    result[key] = typeof merged[key] === 'boolean' ? merged[key] : MENU_PROFILE_DEFAULTS[key];
  }
  result.pagination = {
    enabled: typeof merged.pagination?.enabled === 'boolean' ? merged.pagination.enabled : false,
    pageSize: Number.isInteger(merged.pagination?.pageSize) ? Math.max(10, Math.min(200, merged.pagination.pageSize)) : 50
  };
  result.element = ELEMENTS.includes(merged.element) ? merged.element : MENU_PROFILE_DEFAULTS.element;
  result.separator = SEPARATORS.includes(merged.separator) ? merged.separator : MENU_PROFILE_DEFAULTS.separator;
  result.layout = LAYOUTS.includes(merged.layout) ? merged.layout : MENU_PROFILE_DEFAULTS.layout;
  result.customTitle = sanitizeLabel(merged.customTitle, 48);
  result.customSubtitle = sanitizeLabel(merged.customSubtitle, 64);
  result.customFooter = sanitizeLabel(merged.customFooter, 64);
  return result;
}

async function readLastRecord(file) {
  let raw;
  try { raw = await fs.readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const complete = raw.endsWith('\n') ? raw.slice(0, -1) : raw.slice(0, Math.max(0, raw.lastIndexOf('\n')));
  if (!complete) return null;
  const lines = complete.split('\n');
  let latest = null;
  let previousHash = 'GENESIS';
  let sequence = 0;
  for (const line of lines) {
    if (!line) throw new Error(`Menu JSONL journal contains an empty record: ${path.basename(file)}`);
    let record;
    try { record = JSON.parse(line); }
    catch { throw new Error(`Menu JSONL journal is corrupt: ${path.basename(file)}`); }
    const { hash, ...base } = record || {};
    if (!record || typeof record.type !== 'string' || !Number.isFinite(record.at) ||
        record.seq !== sequence + 1 || record.prevHash !== previousHash || hash !== digest(base)) {
      throw new Error(`Menu JSONL integrity validation failed: ${path.basename(file)}`);
    }
    sequence = record.seq;
    previousHash = hash;
    latest = record;
  }
  return latest;
}

async function repairPartialTail(file) {
  let raw;
  try { raw = await fs.readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (!raw || raw.endsWith('\\n')) return;
  const boundary = raw.lastIndexOf('\\n') + 1;
  const tail = raw.slice(boundary);
  if (!tail) return;
  const quarantine = `${file}.partial-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  await fs.writeFile(quarantine, tail, { flag: 'wx', mode: 0o600 });
  const handle = await fs.open(file, 'r+');
  try { await handle.truncate(Buffer.byteLength(raw.slice(0, boundary))); await handle.sync(); }
  finally { await handle.close(); }
}

async function appendRecord(file, record) {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.chmod(directory, 0o700).catch(() => {});
  await repairPartialTail(file);
  const previous = await readLastRecord(file);
  const base = { seq: (previous?.seq || 0) + 1, prevHash: previous?.hash || 'GENESIS', ...record, at: Date.now() };
  const line = canonical({ ...base, hash: digest(base) });
  if (Buffer.byteLength(line) > MAX_PROFILE_BYTES) throw new Error('Menu profile record exceeds the size limit.');
  const handle = await fs.open(file, 'a', 0o600);
  try {
    await handle.writeFile(`${line}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.chmod(file, 0o600).catch(() => {});
}

async function readMasterPolicy() {
  const latest = await readLastRecord(MASTER_FILE);
  if (!latest) return { revision: 0, profile: null, locked: false, publishedAt: null };
  if (!['master.publish', 'master.lock'].includes(latest.type) ||
      !Number.isInteger(latest.revision) || latest.revision < 0 ||
      typeof latest.locked !== 'boolean') {
    throw new Error('Menu master policy journal has an unsupported record.');
  }
  return {
    revision: latest.revision,
    profile: latest.profile ? normalizeMenuProfile(latest.profile) : null,
    locked: latest.locked,
    publishedAt: latest.publishedAt || null
  };
}

async function readUserProfile(identity) {
  const key = await identityKey(identity);
  const file = path.join(PROFILE_DIR, `${key}.jsonl`);
  await fs.mkdir(PROFILE_DIR, { recursive: true, mode: 0o700 });
  await fs.chmod(PROFILE_DIR, 0o700).catch(() => {});
  const handle = await fs.open(file, 'a', 0o600);
  await handle.close();
  await fs.chmod(file, 0o600).catch(() => {});
  const latest = await readLastRecord(file);
  if (!latest) return null;
  if (!['profile.snapshot', 'profile.reset'].includes(latest.type) ||
      !Number.isInteger(latest.policyRevision) || latest.policyRevision < 0) {
    throw new Error('Menu user profile journal has an unsupported record.');
  }
  if (latest.type === 'profile.reset') return { reset: true, policyRevision: latest.policyRevision };
  return {
    reset: false,
    policyRevision: latest.policyRevision,
    profile: normalizeMenuProfile(latest.profile)
  };
}

export async function getMenuMasterPolicy() {
  return readMasterPolicy();
}

export async function getEffectiveMenuProfile({ identity, defaults = {}, isGroup = false, isOwner = false } = {}) {
  const policy = await readMasterPolicy();
  const globalBase = normalizeMenuProfile(policy.profile || defaults, MENU_PROFILE_DEFAULTS);
  const globalSource = policy.profile ? 'owner-default' : 'legacy-global';
  if (isGroup || !identity) {
    return {
      profile: globalBase,
      source: globalSource,
      policyRevision: policy.revision,
      locked: policy.locked,
      personalOverride: false
    };
  }
  const personal = await readUserProfile(identity);
  if (policy.locked && !isOwner) {
    return {
      profile: globalBase,
      source: globalSource,
      policyRevision: policy.revision,
      locked: true,
      personalOverride: false
    };
  }
  if (!personal || personal.reset || personal.policyRevision !== policy.revision) {
    return {
      profile: globalBase,
      source: globalSource,
      policyRevision: policy.revision,
      locked: policy.locked,
      personalOverride: false
    };
  }
  return {
    profile: normalizeMenuProfile(personal.profile, globalBase),
    source: 'personal',
    policyRevision: policy.revision,
    locked: policy.locked,
    personalOverride: true
  };
}

export async function updateMenuUserProfile(identity, patch, { isOwner = false, defaults = {} } = {}) {
  return queueMutation(async () => {
    const policy = await readMasterPolicy();
    if (policy.locked && !isOwner) throw new Error('Owner sedang mengunci desain menu global. Penyesuaian personal sementara dinonaktifkan.');
    const effective = await getEffectiveMenuProfile({ identity, defaults, isOwner });
    const profile = normalizeMenuProfile(patch, effective.profile);
    const key = await identityKey(identity);
    await appendRecord(path.join(PROFILE_DIR, `${key}.jsonl`), {
      type: 'profile.snapshot',
      policyRevision: policy.revision,
      profile
    });
    return { profile, policyRevision: policy.revision, source: 'personal' };
  });
}

export async function resetMenuUserProfile(identity) {
  return queueMutation(async () => {
    const policy = await readMasterPolicy();
    const key = await identityKey(identity);
    await appendRecord(path.join(PROFILE_DIR, `${key}.jsonl`), {
      type: 'profile.reset',
      policyRevision: policy.revision
    });
    return {
      profile: normalizeMenuProfile(policy.profile || MENU_PROFILE_DEFAULTS),
      policyRevision: policy.revision,
      source: policy.profile ? 'owner-default' : 'legacy-global'
    };
  });
}

export async function publishOwnerMenuDefault(identity, fallbackProfile = {}) {
  return queueMutation(async () => {
    const previous = await readMasterPolicy();
    const ownerEffective = await getEffectiveMenuProfile({ identity, defaults: fallbackProfile, isOwner: true });
    const profile = normalizeMenuProfile(ownerEffective.profile, fallbackProfile);
    const revision = previous.revision + 1;
    await appendRecord(MASTER_FILE, {
      type: 'master.publish',
      revision,
      locked: previous.locked,
      profile,
      resetUserOverrides: true,
      publishedAt: new Date().toISOString()
    });
    return { revision, profile, locked: previous.locked, invalidatedPersonalProfiles: true };
  });
}

export async function setMenuMasterLock(locked) {
  if (typeof locked !== 'boolean') throw new TypeError('locked must be boolean');
  return queueMutation(async () => {
    const previous = await readMasterPolicy();
    await appendRecord(MASTER_FILE, {
      type: 'master.lock',
      revision: previous.revision,
      locked,
      profile: previous.profile,
      publishedAt: previous.publishedAt
    });
    return { revision: previous.revision, locked, profile: previous.profile };
  });
}

export async function getMenuProfileStatus(identity, defaults = {}, isGroup = false, isOwner = false) {
  const effective = await getEffectiveMenuProfile({ identity, defaults, isGroup, isOwner });
  return {
    source: effective.source,
    policyRevision: effective.policyRevision,
    locked: effective.locked,
    personalOverride: effective.personalOverride,
    profile: effective.profile
  };
}

export const menuProfileTestHooks = Object.freeze({
  normalizeIdentity,
  sanitizeLabel,
  normalizeMenuProfile,
  ELEMENTS,
  ELEMENT_ICONS,
  SEPARATORS,
  LAYOUTS
});
