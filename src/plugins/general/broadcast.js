import crypto from 'node:crypto';
import { getPremiumStatus, consumePremiumTokens, refundPremiumTokens } from '../../ai/user-profiles.js';

const pending = new Map();
const MAX_TARGETS = 10;
const CONFIRM_TTL_MS = 5 * 60_000;
const SEND_INTERVAL_MS = 1_200;
const cleanJid = value =>
  String(value || '')
    .trim()
    .replace(/:\d+(?=@)/, '')
    .toLowerCase();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function isAdminForGroup(metadata, userJid) {
  const user = cleanJid(userJid);
  return (metadata?.participants || []).some(participant => {
    const ids = [participant?.id, participant?.jid, participant?.phoneNumber, participant?.phone_number].map(cleanJid);
    return ids.includes(user) && ['admin', 'superadmin'].includes(String(participant?.admin || '').toLowerCase());
  });
}

function prune(now = Date.now()) {
  for (const [token, item] of pending) if (!item || item.expiresAt <= now) pending.delete(token);
  while (pending.size > 500) pending.delete(pending.keys().next().value);
}

async function findAdminGroups(sock, userJid) {
  if (typeof sock?.groupFetchAllParticipating !== 'function')
    throw new Error('Daftar grup belum dapat diambil dari koneksi WhatsApp.');
  const groups = await sock.groupFetchAllParticipating();
  const entries = Object.entries(groups || {}).filter(([jid]) => /@g\.us$/.test(jid));
  const targets = [];
  for (const [jid, cached] of entries) {
    let metadata = cached;
    if (!Array.isArray(metadata?.participants) && typeof sock.groupMetadata === 'function') {
      try {
        metadata = await sock.groupMetadata(jid);
      } catch {
        continue;
      }
    }
    if (!isAdminForGroup(metadata, userJid)) continue;
    targets.push({ jid, subject: String(metadata?.subject || cached?.subject || jid).slice(0, 80) });
    if (targets.length >= MAX_TARGETS) break;
  }
  return targets;
}

export default {
  name: 'broadcast',
  aliases: ['bc'],
  category: 'general',
  usage: '<pesan> | confirm <id>',
  description:
    'Broadcast pesan teks ke maksimal 10 grup tempat pengguna terdaftar sebagai admin; memakai token Premium.',
  privateOnly: true,
  premiumOnly: true,
  async execute({ sock, m, args, isOwner }) {
    if (m.isGroup) return m.reply('Broadcast hanya dapat disiapkan dan dikonfirmasi melalui chat pribadi.');
    const userJid = cleanJid(m.senderPn || m.sender);
    const action = String(args[0] || '').toLowerCase();
    prune();

    if (action === 'confirm') {
      const token = String(args[1] || '');
      const item = pending.get(token);
      if (!item || item.userJid !== userJid || item.expiresAt <= Date.now())
        return m.reply(
          'Konfirmasi broadcast tidak ditemukan atau sudah kedaluwarsa. Buat ulang dengan .broadcast <pesan>.',
        );
      pending.delete(token);
      let sent = 0;
      let charged = 0;
      const failed = [];
      for (const target of item.targets) {
        if (!isOwner) {
          try {
            await consumePremiumTokens(userJid, 'broadcast', 1);
            charged += 1;
          } catch (error) {
            failed.push({ jid: target.jid, error: 'Token broadcast habis sebelum pengiriman.' });
            break;
          }
        }
        try {
          await sock.sendMessage(target.jid, { text: item.text });
          sent += 1;
        } catch (error) {
          if (!isOwner) {
            await refundPremiumTokens(userJid, 'broadcast', 1, 'failed broadcast delivery refund').catch(() => {});
            charged -= 1;
          }
          failed.push({ jid: target.jid, error: String(error?.message || error).slice(0, 100) });
        }
        await delay(SEND_INTERVAL_MS);
      }
      const status = await getPremiumStatus(userJid);
      return m.reply(
        `*BROADCAST SELESAI*\nBerhasil: ${sent}\nGagal/tidak terkirim: ${failed.length}\nToken digunakan: ${isOwner ? 0 : charged}\nSisa token broadcast: ${isOwner ? 'OWNER' : status.broadcastTokens}${failed.length ? `\nGrup gagal: ${failed.map(item => item.jid).join(', ')}` : ''}`,
      );
    }

    const text = args.join(' ').trim();
    if (!text)
      return m.reply(
        'Gunakan .broadcast <pesan>. Ocha akan menyiapkan daftar grup tempat Anda menjadi admin, lalu meminta konfirmasi sebelum mengirim.',
      );
    if (text.length > 1200) return m.reply('Pesan broadcast maksimal 1.200 karakter.');
    if (!isOwner) {
      const status = await getPremiumStatus(userJid);
      if (!status.active) return m.reply('Broadcast membutuhkan Premium aktif. Ketik .premium untuk melihat paket.');
    }
    const targets = await findAdminGroups(sock, userJid);
    if (!targets.length)
      return m.reply(
        'Tidak ditemukan grup tempat nomor WhatsApp Anda terdeteksi sebagai admin. Broadcast hanya dikirim ke grup yang Anda kelola.',
      );
    const status = isOwner ? null : await getPremiumStatus(userJid);
    if (!isOwner && status.broadcastTokens < targets.length)
      return m.reply(
        `Token broadcast tidak cukup. Target grup: ${targets.length}; token tersedia: ${status.broadcastTokens}. Kurangi target atau upgrade paket melalui .premium.`,
      );
    const token = crypto.randomBytes(9).toString('base64url');
    pending.set(token, { userJid, text, targets, createdAt: Date.now(), expiresAt: Date.now() + CONFIRM_TTL_MS });
    return m.reply(
      `*KONFIRMASI BROADCAST*\nPesan: ${text}\n\nTarget: ${targets.length} grup\n${targets.map((item, index) => `${index + 1}. ${item.subject}`).join('\n')}\n\nBiaya: ${isOwner ? 'Owner · tanpa token' : `${targets.length} token broadcast`}\nKonfirmasi berlaku 5 menit.\n\nKetik .broadcast confirm ${token} untuk mengirim.`,
    );
  },
};

export const broadcastTestHooks = Object.freeze({ isAdminForGroup, findAdminGroups, prune, pending });
