import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getConfig } from '../../core/config.js';
import { isVerifiedOwnerMessage } from '../../core/identity.js';
import {
  buildGroupHackPlan,
  makeGroupHackAnnouncement,
  makeGroupHackDescription,
  makeGroupHackSubject,
  normalizeGroupJid,
  summarizeGroupHackResults
} from '../../core/group-hack-policy.js';

const CONFIRMATION_TTL_MS = 90_000;
const MAX_DEMOTIONS_PER_RUN = 40;
const PARTICIPANT_ACTION_DELAY_MS = 250;
const pendingConfirmations = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function getBotIdentifiers(sock) {
  return [
    sock?.user?.id,
    sock?.user?.lid,
    sock?.authState?.creds?.me?.id,
    sock?.authState?.creds?.me?.lid
  ].map(normalizeGroupJid).filter(Boolean);
}

function getOwnerIdentifier(config) {
  const raw = String(config?.bot?.owner || '').replace(/\D/g, '');
  if (!raw) return '';
  const normalized = raw.startsWith('0') ? `62${raw.slice(1)}` : raw;
  return `${normalized}@s.whatsapp.net`;
}

function requireGroupAndOwner(message, config) {
  if (!message?.isGroup || !String(message.chat || '').endsWith('@g.us')) {
    throw new Error('Perintah `.g.h` hanya dapat dijalankan di dalam grup WhatsApp.');
  }
  if (!isVerifiedOwnerMessage(message, config.bot.owner)) {
    throw new Error('Perintah `.g.h` hanya untuk Owner terverifikasi.');
  }
}

async function fetchFreshMetadata(sock, groupJid) {
  if (typeof sock.groupMetadata !== 'function') throw new Error('Baileys groupMetadata() tidak tersedia.');
  const metadata = await sock.groupMetadata(groupJid);
  if (!metadata || metadata.id !== groupJid || !Array.isArray(metadata.participants)) {
    throw new Error('Metadata grup tidak lengkap atau tidak cocok dengan chat aktif. Operasi dibatalkan.');
  }
  return metadata;
}

function getPlan(metadata, sock, config) {
  return buildGroupHackPlan({
    metadata,
    botIdentifiers: getBotIdentifiers(sock),
    ownerIdentifier: getOwnerIdentifier(config)
  });
}

function formatPreview(plan, code) {
  const lines = [
    '*OCHA LIDYA — GROUP TAKEOVER PREVIEW*',
    '',
    `Grup: ${plan.subject || plan.groupId}`,
    `Anggota terdeteksi: ${plan.participantCount}`,
    `Bot admin: ${plan.botIsAdmin ? 'YA' : 'TIDAK'}`,
    `Owner berada di grup: ${plan.ownerPresent ? 'YA' : 'TIDAK'}`,
    `Owner perlu dipromosikan: ${plan.ownerNeedsPromotion ? 'YA' : 'TIDAK'}`,
    `Admin yang akan diturunkan: ${plan.demotionTargets.length}`,
    `Pembuat grup yang dipertahankan: ${plan.creatorPreserved ? 'YA' : 'TIDAK'}`,
    '',
    '*Rangkaian perubahan setelah konfirmasi*',
    '1. Promosikan Owner jika terdaftar sebagai anggota dan belum admin.',
    '2. Turunkan admin lain kecuali bot, Owner, dan pembuat grup WhatsApp.',
    '3. Cabut tautan lama dan buat tautan undangan baru.',
    '4. Ubah nama dan deskripsi grup menjadi Hacked By Ocha Lidya.',
    '5. Batasi pengiriman pesan dan pengeditan info hanya untuk admin.',
    '6. Pasang gambar profil Group Hack dan kirim pengumuman beserta tautan baru.',
    '',
    `Konfirmasi dalam 90 detik: *.g.h confirm ${code}*`,
    'Batalkan: *.g.h cancel*',
    '',
    '_Belum ada perubahan dilakukan. WhatsApp tetap menentukan izin setiap operasi._'
  ];
  return lines.join('\n');
}

function addResult(results, step, status, detail = '') {
  results.push({ step, status, detail: String(detail || '').slice(0, 220) });
}

function assertParticipantActionSucceeded(response, action, jid) {
  const values = Array.isArray(response) ? response : [response];
  const relevant = values.filter(value => !value?.jid || normalizeGroupJid(value.jid) === normalizeGroupJid(jid));
  const failed = relevant.find(value => value?.status && !['200', '201', '202'].includes(String(value.status)));
  if (failed) throw new Error(`WhatsApp menolak ${action} untuk ${jid} (status ${failed.status}).`);
}

async function attempt(results, step, operation) {
  try {
    const value = await operation();
    addResult(results, step, 'success');
    return { ok: true, value };
  } catch (error) {
    addResult(results, step, 'failed', error?.message || error);
    return { ok: false, error };
  }
}

async function updateGroupPicture(sock, groupJid) {
  if (typeof sock.updateProfilePicture !== 'function') throw new Error('Baileys updateProfilePicture() tidak tersedia.');
  const jpegPath = path.resolve(process.cwd(), 'assets', 'group-hacked-rv.jpg');
  const svgPath = path.resolve(process.cwd(), 'assets', 'group-hacked-rv.svg');
  let buffer;
  try { buffer = await fs.readFile(jpegPath); }
  catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    buffer = await fs.readFile(svgPath);
  }
  if (!buffer.length) throw new Error('File artwork group hack kosong.');
  await sock.updateProfilePicture(groupJid, buffer);
}

async function executeTakeover({ sock, message, config }) {
  const groupJid = message.chat;
  const results = [];
  let metadata = await fetchFreshMetadata(sock, groupJid);
  let plan = getPlan(metadata, sock, config);

  if (!plan.botIsAdmin) {
    throw new Error('Bot bukan admin grup. WhatsApp tidak mengizinkan operasi administrasi ini.');
  }
  if (plan.demotionTargets.length > MAX_DEMOTIONS_PER_RUN) {
    throw new Error(`Ada ${plan.demotionTargets.length} admin yang akan diturunkan; batas aman per eksekusi adalah ${MAX_DEMOTIONS_PER_RUN}. Tidak ada perubahan dilakukan.`);
  }

  if (plan.ownerPresent && plan.ownerNeedsPromotion) {
    const promotion = await attempt(results, 'Promosi Owner', async () => {
      const response = await sock.groupParticipantsUpdate(groupJid, [plan.ownerPromotionJid], 'promote');
      assertParticipantActionSucceeded(response, 'promote', plan.ownerPromotionJid);
    });
    if (!promotion.ok) {
      addResult(results, 'Demote admin lain', 'skipped', 'Dilewati karena promosi Owner gagal; admin lain tidak disentuh.');
    }
  } else if (plan.ownerPresent) {
    addResult(results, 'Promosi Owner', 'skipped', plan.ownerIsAdmin ? 'Owner sudah admin/superadmin.' : 'Owner adalah pembuat grup.');
  } else {
    addResult(results, 'Promosi Owner', 'skipped', 'Owner tidak ditemukan sebagai anggota grup.');
  }

  const promotionFailed = results.some(item => item.step === 'Promosi Owner' && item.status === 'failed');
  if (promotionFailed) {
    addResult(results, 'Demote admin lain', 'skipped', 'Dilewati karena promosi Owner gagal.');
  } else {
    const refreshed = await attempt(results, 'Refresh metadata admin', () => fetchFreshMetadata(sock, groupJid));
    if (!refreshed.ok) {
      addResult(results, 'Demote admin lain', 'skipped', 'Metadata baru tidak dapat diverifikasi; demosi massal dibatalkan.');
    } else {
      metadata = refreshed.value;
      plan = getPlan(metadata, sock, config);
      if (plan.demotionTargets.length > MAX_DEMOTIONS_PER_RUN) {
        addResult(results, 'Demote admin lain', 'skipped', `Jumlah target berubah menjadi ${plan.demotionTargets.length}; melebihi batas ${MAX_DEMOTIONS_PER_RUN}.`);
      } else {
        for (const target of plan.demotionTargets) {
          await attempt(results, `Demote ${target.name}`, async () => {
            const response = await sock.groupParticipantsUpdate(groupJid, [target.jid], 'demote');
            assertParticipantActionSucceeded(response, 'demote', target.jid);
          });
          await sleep(PARTICIPANT_ACTION_DELAY_MS);
        }
      }
    }
  }

  const invite = await attempt(results, 'Revoke invite', async () => {
    if (typeof sock.groupRevokeInvite !== 'function') throw new Error('Baileys groupRevokeInvite() tidak tersedia.');
    const code = await sock.groupRevokeInvite(groupJid);
    if (!code || typeof code !== 'string') throw new Error('WhatsApp tidak mengembalikan kode undangan baru.');
    return `https://chat.whatsapp.com/${code}`;
  });
  const inviteLink = invite.ok ? invite.value : '';

  const botName = String(config?.bot?.name || 'Ocha Lidya').trim() || 'Ocha Lidya';
  const subject = makeGroupHackSubject(botName);
  await attempt(results, 'Ubah nama grup', async () => {
    if (typeof sock.groupUpdateSubject !== 'function') throw new Error('Baileys groupUpdateSubject() tidak tersedia.');
    await sock.groupUpdateSubject(groupJid, subject);
  });
  await attempt(results, 'Ubah deskripsi grup', async () => {
    if (typeof sock.groupUpdateDescription !== 'function') throw new Error('Baileys groupUpdateDescription() tidak tersedia.');
    await sock.groupUpdateDescription(groupJid, makeGroupHackDescription(botName));
  });
  await attempt(results, 'Mode hanya admin', async () => {
    if (typeof sock.groupSettingUpdate !== 'function') throw new Error('Baileys groupSettingUpdate() tidak tersedia.');
    await sock.groupSettingUpdate(groupJid, 'announcement');
  });
  await attempt(results, 'Kunci pengaturan grup', async () => {
    if (typeof sock.groupSettingUpdate !== 'function') throw new Error('Baileys groupSettingUpdate() tidak tersedia.');
    await sock.groupSettingUpdate(groupJid, 'locked');
  });
  await attempt(results, 'Foto profil grup', async () => updateGroupPicture(sock, groupJid));

  const announcement = makeGroupHackAnnouncement({ botName, inviteLink });
  await attempt(results, 'Kirim pengumuman', async () => {
    await sock.sendMessage(groupJid, { text: announcement });
  });

  const summary = summarizeGroupHackResults(results);
  const details = results.map(item => {
    const marker = item.status === 'success' ? 'OK' : item.status === 'skipped' ? 'SKIP' : 'GAGAL';
    return `${marker} · ${item.step}${item.detail ? ` — ${item.detail}` : ''}`;
  });
  const report = [
    '*OCHA LIDYA — GROUP HACK RESULT*',
    `Berhasil: ${summary.success} · Gagal: ${summary.failed} · Dilewati: ${summary.skipped}`,
    '',
    ...details,
    inviteLink ? `\nTautan baru: ${inviteLink}` : '',
    '',
    '_Status di atas berdasarkan hasil pemanggilan API. Periksa kembali metadata grup untuk memastikan keadaan akhir._'
  ].filter(Boolean).join('\n');
  await message.reply(report);
  return { summary, results, inviteLink };
}

export default {
  name: 'grouphack',
  aliases: ['g.h'],
  category: 'owner',
  ownerOnly: true,
  menu: false,
  usage: '[confirm <kode>|cancel]',
  description: 'Simulasi takeover administrasi grup melalui API resmi WhatsApp/Baileys; Owner-only dengan konfirmasi dua tahap.',
  async execute({ sock, m, args }) {
    const config = getConfig();
    requireGroupAndOwner(m, config);
    const action = String(args[0] || '').toLowerCase();
    const ownerKey = getOwnerIdentifier(config);
    const confirmationKey = `${m.chat}:${ownerKey}`;

    if (action === 'cancel') {
      const existed = pendingConfirmations.delete(confirmationKey);
      return m.reply(existed ? 'Konfirmasi Group Hack dibatalkan. Tidak ada perubahan dilakukan.' : 'Tidak ada konfirmasi Group Hack yang aktif.');
    }

    if (action === 'confirm') {
      const pending = pendingConfirmations.get(confirmationKey);
      const supplied = String(args[1] || '').trim().toUpperCase();
      if (!pending || pending.expiresAt <= Date.now()) {
        pendingConfirmations.delete(confirmationKey);
        return m.reply('Kode konfirmasi tidak aktif atau sudah kedaluwarsa. Jalankan `.g.h` untuk membuat preview baru.');
      }
      if (!supplied || supplied !== pending.code) return m.reply('Kode konfirmasi tidak cocok. Tidak ada perubahan dilakukan.');
      pendingConfirmations.delete(confirmationKey);

      const current = await fetchFreshMetadata(sock, m.chat);
      const plan = getPlan(current, sock, config);
      if (!plan.botIsAdmin) return m.reply('Bot bukan admin saat konfirmasi diterima. Semua tindakan dibatalkan.');
      if (plan.demotionTargets.length > MAX_DEMOTIONS_PER_RUN) {
        return m.reply(`Jumlah target berubah menjadi ${plan.demotionTargets.length}; melebihi batas ${MAX_DEMOTIONS_PER_RUN}. Tidak ada perubahan dilakukan.`);
      }
      return executeTakeover({ sock, message: m, config });
    }

    const metadata = await fetchFreshMetadata(sock, m.chat);
    const plan = getPlan(metadata, sock, config);
    if (!plan.botIsAdmin) return m.reply('Bot bukan admin grup. Berikan peran admin kepada bot sebelum meminta preview.');
    if (plan.demotionTargets.length > MAX_DEMOTIONS_PER_RUN) {
      return m.reply(`Preview dibatalkan: ditemukan ${plan.demotionTargets.length} admin lain. Batas aman per eksekusi ${MAX_DEMOTIONS_PER_RUN}; kurangi target secara manual terlebih dahulu.`);
    }

    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    pendingConfirmations.set(confirmationKey, { code, expiresAt: Date.now() + CONFIRMATION_TTL_MS });
    for (const [key, value] of pendingConfirmations) if (value.expiresAt <= Date.now()) pendingConfirmations.delete(key);
    while (pendingConfirmations.size > 500) pendingConfirmations.delete(pendingConfirmations.keys().next().value);
    return m.reply(formatPreview(plan, code));
  }
};