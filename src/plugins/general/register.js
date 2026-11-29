import { registerUserProfile, getUserProfile } from '../../ai/user-profiles.js';
import { isVerifiedOwnerMessage } from '../../core/identity.js';
import { sendNativeFlowCard } from '../../core/native-flow-ui.js';

function normalizeUser(value) {
  return String(value || '')
    .trim()
    .replace(/:\d+(?=@)/, '')
    .toLowerCase();
}
function isPrivateNumber(value) {
  return /^\d{8,15}@s\.whatsapp\.net$/.test(normalizeUser(value));
}

export default {
  name: 'register',
  aliases: ['reg', 'daftar', 'registrasi'],
  category: 'general',
  usage: '— daftarkan akun WhatsApp Anda di Ocha',
  description: 'Registrasi akun pengguna untuk membuka akses command Ocha Lidya.',
  async execute({ sock, m, config }) {
    if (m.isGroup)
      return m.reply(
        'Registrasi hanya dapat dilakukan melalui chat pribadi. Buka chat pribadi Ocha lalu ketik .register.',
      );
    const userId = normalizeUser(m.senderPn || m.sender);
    if (!isPrivateNumber(userId))
      return m.reply('Nomor WhatsApp pribadi belum dapat diverifikasi. Coba lagi setelah identitas nomor tersedia.');
    const owner = isVerifiedOwnerMessage(m, config.bot.owner);
    const existing = await getUserProfile(userId, { displayName: m.pushName, isOwner: owner });
    if (existing.registeredAt)
      return m.reply(
        `Akun Anda sudah terdaftar sejak ${new Date(existing.registeredAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}.\nStatus Premium: ${existing.premium ? 'ACTIVE' : 'NON-PREMIUM'}\n\nKetik .premium untuk melihat paket.`,
      );
    const result = await registerUserProfile(userId, m.pushName || 'Pengguna', { source: 'self' });
    if (!result.created) return m.reply('Akun Anda sudah terdaftar. Ketik .premium untuk melihat paket.');
    const body = `REGISTRASI BERHASIL\n\nAkun Ocha Anda sudah dibuat.\nStatus awal: REGULAR\nPremium: NON-AKTIF\n\nAnda sekarang dapat menggunakan command umum. Untuk membuka fitur Premium, ketik .premium dan pilih paket yang tersedia.`;
    const sent = await sendNativeFlowCard(sock, m, {
      title: 'OCHA LIDYA · ACCOUNT',
      subtitle: 'REGISTRATION COMPLETE',
      body,
      footer: 'Razzaq Ventures · User Account',
      buttons: [{ name: 'quick_reply', buttonParamsJson: { display_text: 'Lihat Paket Premium', id: '.premium' } }],
    });
    if (sent.sent) return sent.result;
    return m.reply(`${body}\n\nLihat paket: .premium`);
  },
};
