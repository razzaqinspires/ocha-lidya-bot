import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getRecord, listRecords, putRecord } from '../core/repository.js';
import { resolveDataPath } from '../core/storage-paths.js';
import { grantPremiumEntitlement } from '../ai/user-profiles.js';

const ORDER_TTL_MS = 24 * 60 * 60_000;
const locks = new Map();
const clone = value => structuredClone(value);
const nowIso = value => new Date(value).toISOString();
const normalizeJid = value =>
  String(value || '')
    .trim()
    .replace(/:\d+(?=@)/, '')
    .toLowerCase();
const validUser = value => /^\d{8,15}@s\.whatsapp\.net$/.test(normalizeJid(value));
const PREMIUM_DAYS = new Set([30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360]);

export const DEFAULT_PREMIUM_PLANS = Object.freeze({
  pratama: Object.freeze({
    id: 'pratama',
    name: 'Premium Pratama',
    tagline: 'Paket awal untuk mulai menggunakan fitur Premium.',
    price: null,
    durationDays: 30,
    featureTokens: 100,
    websiteSlots: 1,
    broadcastTokens: 5,
    features: ['100 kredit fitur', '1 slot Website Builder', '5 token Broadcast', 'Akses fitur Premium selama 30 hari'],
  }),
  profesional: Object.freeze({
    id: 'profesional',
    name: 'Premium Profesional',
    tagline: 'Untuk penggunaan rutin dan beberapa proyek website.',
    price: null,
    durationDays: 30,
    featureTokens: 300,
    websiteSlots: 2,
    broadcastTokens: 15,
    features: [
      '300 kredit fitur',
      '2 slot Website Builder',
      '15 token Broadcast',
      'Prioritas kapasitas fitur selama 30 hari',
    ],
  }),
  ultimate: Object.freeze({
    id: 'ultimate',
    name: 'Premium Ultimate',
    tagline: 'Kapasitas lebih besar untuk kebutuhan intensif.',
    price: null,
    durationDays: 30,
    featureTokens: 600,
    websiteSlots: 3,
    broadcastTokens: 30,
    features: [
      '600 kredit fitur',
      '3 slot Website Builder',
      '30 token Broadcast',
      'Kapasitas tertinggi dalam katalog selama 30 hari',
    ],
  }),
});

async function withLock(key, task) {
  const previous = locks.get(key) || Promise.resolve();
  let release;
  const current = new Promise(resolve => {
    release = resolve;
  });
  const queued = previous.then(() => current);
  locks.set(key, queued);
  await previous;
  try {
    return await task();
  } finally {
    release();
    if (locks.get(key) === queued) locks.delete(key);
  }
}
function makeId(prefix = 'PRM') {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}
function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return { ext: 'png', mimeType: 'image/png' };
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP')
    return { ext: 'webp', mimeType: 'image/webp' };
  return null;
}

function safeInteger(value, min, max, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw new Error(`${label} harus bilangan bulat ${min} sampai ${max}.`);
  return number;
}

export async function getPremiumPlans() {
  const overrides = (await getRecord('premium.settings', 'plans')) || {};
  return Object.fromEntries(
    Object.entries(DEFAULT_PREMIUM_PLANS).map(([id, plan]) => {
      const override = overrides[id] || {};
      return [id, { ...clone(plan), ...clone(override), id, durationDays: 30 }];
    }),
  );
}

export async function updatePremiumPlan(planId, patch = {}, actor = 'owner') {
  const id = String(planId || '').toLowerCase();
  if (!Object.hasOwn(DEFAULT_PREMIUM_PLANS, id))
    throw new Error('Paket tidak dikenal. Pilih pratama, profesional, atau ultimate.');
  const plans = await getPremiumPlans();
  const next = { ...plans[id] };
  if (patch.price !== undefined) next.price = safeInteger(patch.price, 1000, 10_000_000, 'Harga');
  if (patch.featureTokens !== undefined)
    next.featureTokens = safeInteger(patch.featureTokens, 1, 1_000_000, 'Kredit fitur');
  if (patch.websiteSlots !== undefined) next.websiteSlots = safeInteger(patch.websiteSlots, 1, 100, 'Slot website');
  if (patch.broadcastTokens !== undefined)
    next.broadcastTokens = safeInteger(patch.broadcastTokens, 0, 100_000, 'Token broadcast');
  const overrides = (await getRecord('premium.settings', 'plans')) || {};
  overrides[id] = next;
  await putRecord('premium.settings', 'plans', overrides, {
    actor: String(actor),
    reason: `premium plan ${id} updated`,
  });
  await putRecord(
    'premium.audit',
    makeId('AUD'),
    {
      action: 'plan.updated',
      planId: id,
      actor: String(actor),
      price: next.price,
      featureTokens: next.featureTokens,
      websiteSlots: next.websiteSlots,
      broadcastTokens: next.broadcastTokens,
      at: nowIso(Date.now()),
    },
    { source: 'premium-service' },
  );
  return next;
}

export async function createPremiumOrder({ userJid, planId, days = 30, now = Date.now() } = {}) {
  const user = normalizeJid(userJid);
  if (!validUser(user))
    throw new Error('Pemesanan Premium hanya dapat dilakukan melalui nomor WhatsApp pribadi yang terverifikasi.');
  const planKey = String(planId || '').toLowerCase();
  if (!Object.hasOwn(DEFAULT_PREMIUM_PLANS, planKey))
    throw new Error('Paket tidak dikenal. Pilih pratama, profesional, atau ultimate.');
  const duration = safeInteger(days, 30, 360, 'Durasi');
  if (!PREMIUM_DAYS.has(duration))
    throw new Error('Durasi tersedia: 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, atau 360 hari.');
  return withLock(`premium-user:${user}`, async () => {
    const plan = (await getPremiumPlans())[planKey];
    if (!Number.isInteger(plan.price) || plan.price < 1000)
      throw new Error(`Harga ${plan.name} belum dikonfigurasi Owner. Pemesanan belum dapat dibuat.`);
    const existing = Object.values(await listRecords('premium.order')).find(
      order =>
        order.userJid === user &&
        ['pending', 'payment_reported'].includes(order.status) &&
        Date.parse(order.expiresAt) > now,
    );
    if (existing) {
      if (existing.planId === planKey && existing.days === duration) return { order: existing, reused: true };
      throw new Error(
        `Anda masih memiliki invoice ${existing.id} dengan status ${existing.status}. Selesaikan atau tunggu kedaluwarsa sebelum membuat order baru.`,
      );
    }
    const amount = Math.round((plan.price * duration) / 30);
    const order = {
      id: makeId(),
      userJid: user,
      planId: planKey,
      planName: plan.name,
      days: duration,
      amount,
      featureTokens: plan.featureTokens,
      websiteSlots: plan.websiteSlots,
      broadcastTokens: plan.broadcastTokens,
      status: 'pending',
      paymentMethod: null,
      paymentReportedAt: null,
      paymentEvidence: [],
      createdAt: nowIso(now),
      expiresAt: nowIso(now + ORDER_TTL_MS),
      approvedAt: null,
      rejectedAt: null,
    };
    await putRecord('premium.order', order.id, order, { actor: user, reason: 'premium order created' });
    await putRecord(
      'premium.audit',
      makeId('AUD'),
      {
        action: 'order.created',
        orderId: order.id,
        userJid: user,
        planId: planKey,
        amount,
        days: duration,
        at: order.createdAt,
      },
      { source: 'premium-service' },
    );
    return { order, reused: false };
  });
}

export async function getPremiumOrder(orderId) {
  return getRecord(
    'premium.order',
    String(orderId || '')
      .trim()
      .toUpperCase(),
  );
}
export async function listPremiumOrders({ status = '', userJid = '' } = {}) {
  const user = userJid ? normalizeJid(userJid) : '';
  return Object.values(await listRecords('premium.order'))
    .filter(order => (!status || order.status === status) && (!user || order.userJid === user))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export async function selectPremiumPayment(orderId, userJid, method) {
  const user = normalizeJid(userJid);
  return withLock(`premium-order:${String(orderId).toUpperCase()}`, async () => {
    const order = await getPremiumOrder(orderId);
    if (!order || order.userJid !== user) throw new Error('Invoice tidak ditemukan pada akun Anda.');
    if (order.status !== 'pending' || Date.parse(order.expiresAt) <= Date.now())
      throw new Error('Invoice tidak lagi menunggu pembayaran.');
    const next = { ...order, paymentMethod: String(method || '').toLowerCase(), paymentSelectedAt: nowIso(Date.now()) };
    await putRecord('premium.order', order.id, next, { actor: user, reason: 'premium payment method selected' });
    return next;
  });
}

export async function reportPremiumPayment(orderId, userJid, note = '') {
  const user = normalizeJid(userJid);
  return withLock(`premium-order:${String(orderId).toUpperCase()}`, async () => {
    const order = await getPremiumOrder(orderId);
    if (!order || order.userJid !== user) throw new Error('Invoice tidak ditemukan pada akun Anda.');
    if (!['pending', 'payment_reported'].includes(order.status) || Date.parse(order.expiresAt) <= Date.now())
      throw new Error('Invoice tidak dapat dilaporkan; periksa status dan batas waktunya.');
    const next = {
      ...order,
      status: 'payment_reported',
      paymentReportedAt: order.paymentReportedAt || nowIso(Date.now()),
      paymentNote: String(note || '').slice(0, 500),
    };
    await putRecord('premium.order', order.id, next, { actor: user, reason: 'customer reported premium payment' });
    await putRecord(
      'premium.audit',
      makeId('AUD'),
      { action: 'payment.reported', orderId: order.id, userJid: user, at: next.paymentReportedAt },
      { source: 'premium-service' },
    );
    return next;
  });
}

export async function savePremiumEvidence({ orderId, userJid, buffer, mimeType, note = '' } = {}) {
  const user = normalizeJid(userJid);
  const order = await getPremiumOrder(orderId);
  if (!order || order.userJid !== user) throw new Error('Invoice tidak ditemukan pada akun Anda.');
  if (!['pending', 'payment_reported'].includes(order.status) || Date.parse(order.expiresAt) <= Date.now())
    throw new Error('Invoice tidak lagi menerima bukti pembayaran.');
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 5 * 1024 * 1024)
    throw new Error('Bukti pembayaran harus berupa gambar maksimal 5 MB.');
  const detected = detectImageType(buffer);
  if (!detected) throw new Error('Bukti harus berupa file gambar JPG, PNG, atau WEBP yang valid.');
  const root = resolveDataPath('private', 'premium-evidence');
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  await fs.chmod(root, 0o700).catch(() => {});
  const fileName = `${order.id}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
  const absolute = path.join(root, fileName);
  await fs.writeFile(absolute, buffer, { flag: 'wx', mode: 0o600 });
  const evidence = {
    id: makeId('EVD'),
    fileName,
    mimeType: detected.mimeType,
    size: buffer.length,
    note: String(note || '').slice(0, 500),
    submittedAt: nowIso(Date.now()),
    userJid: user,
  };
  const next = {
    ...order,
    status: 'payment_reported',
    paymentReportedAt: order.paymentReportedAt || evidence.submittedAt,
    paymentEvidence: [...(order.paymentEvidence || []), evidence].slice(-3),
  };
  try {
    await putRecord('premium.order', order.id, next, { actor: user, reason: 'premium payment evidence attached' });
  } catch (error) {
    await fs.unlink(absolute).catch(() => {});
    throw error;
  }
  await putRecord(
    'premium.audit',
    makeId('AUD'),
    {
      action: 'payment.evidence_attached',
      orderId: order.id,
      evidenceId: evidence.id,
      size: evidence.size,
      mimeType: detected.mimeType,
      at: evidence.submittedAt,
    },
    { source: 'premium-service' },
  ).catch(() => {});
  return { order: next, evidence, buffer };
}

export async function getPremiumEvidenceBuffer(orderId, evidenceId = '') {
  const order = await getPremiumOrder(orderId);
  if (!order) throw new Error('Invoice Premium tidak ditemukan.');
  const evidence = (order.paymentEvidence || []).find(item => !evidenceId || item.id === evidenceId);
  if (!evidence || !/^[A-Z0-9-]+-[a-f0-9]{12}\.(?:jpg|png|webp)$/i.test(evidence.fileName))
    throw new Error('File bukti tidak ditemukan atau nama file tidak valid.');
  const root = path.resolve(resolveDataPath('private', 'premium-evidence'));
  const absolute = path.resolve(root, evidence.fileName);
  if (!absolute.startsWith(`${root}${path.sep}`)) throw new Error('Path bukti pembayaran ditolak.');
  const stat = await fs.lstat(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('File bukti pembayaran tidak aman.');
  const buffer = await fs.readFile(absolute);
  if (buffer.length > 5 * 1024 * 1024) throw new Error('Ukuran bukti melebihi batas validasi.');
  return { order, evidence, buffer };
}

export async function approvePremiumOrder(orderId, actor = 'owner') {
  const id = String(orderId || '')
    .trim()
    .toUpperCase();
  return withLock(`premium-order:${id}`, async () => {
    const order = await getPremiumOrder(id);
    if (!order) throw new Error('Invoice Premium tidak ditemukan.');
    if (order.status === 'approved') return { order, alreadyApproved: true };
    if (order.status !== 'payment_reported')
      throw new Error(
        'Owner hanya dapat menyetujui invoice setelah pengguna melaporkan pembayaran atau mengirim bukti.',
      );
    const plans = await getPremiumPlans();
    const plan = plans[order.planId];
    if (!plan) throw new Error('Konfigurasi paket pada invoice tidak ditemukan.');
    const grant = await grantPremiumEntitlement(order.userJid, {
      planId: order.planId,
      days: order.days,
      tokens: order.featureTokens,
      broadcastTokens: order.broadcastTokens,
      websiteSlots: order.websiteSlots,
      actor,
      reason: `approved premium invoice ${id}`,
      referenceId: id,
    });
    const approved = {
      ...order,
      status: 'approved',
      approvedAt: nowIso(Date.now()),
      approvedBy: String(actor),
      premiumExpiresAt: grant.expiresAt,
    };
    await putRecord('premium.order', id, approved, {
      actor: String(actor),
      reason: 'premium payment verified and approved',
    });
    await putRecord(
      'premium.audit',
      makeId('AUD'),
      {
        action: 'order.approved',
        orderId: id,
        userJid: order.userJid,
        actor: String(actor),
        expiresAt: grant.expiresAt,
        at: approved.approvedAt,
      },
      { source: 'premium-service' },
    );
    return { order: approved, grant, alreadyApproved: false };
  });
}

export async function rejectPremiumOrder(orderId, actor = 'owner', reason = '') {
  const id = String(orderId || '')
    .trim()
    .toUpperCase();
  return withLock(`premium-order:${id}`, async () => {
    const order = await getPremiumOrder(id);
    if (!order) throw new Error('Invoice Premium tidak ditemukan.');
    if (!['pending', 'payment_reported'].includes(order.status))
      throw new Error(`Invoice berstatus ${order.status} tidak dapat ditolak.`);
    const rejected = {
      ...order,
      status: 'rejected',
      rejectedAt: nowIso(Date.now()),
      rejectedBy: String(actor),
      rejectionReason: String(reason || '').slice(0, 300),
    };
    await putRecord('premium.order', id, rejected, { actor: String(actor), reason: 'premium order rejected' });
    await putRecord(
      'premium.audit',
      makeId('AUD'),
      {
        action: 'order.rejected',
        orderId: id,
        userJid: order.userJid,
        actor: String(actor),
        reason: rejected.rejectionReason,
        at: rejected.rejectedAt,
      },
      { source: 'premium-service' },
    );
    return rejected;
  });
}

export function premiumServiceTestHooks() {
  return { withLock, safeInteger, normalizeJid, validUser, PREMIUM_DAYS };
}
