import { getConfig, updateConfig } from '../../core/config.js';
import { isVerifiedOwnerMessage } from '../../core/identity.js';

function describeMode(mode) {
  if (!['self', 'public'].includes(mode)) {
    return '*BOT ACCESS MODE: INVALID*\nAkses non-Owner ditolak. Owner perlu mengatur `.mode self` atau `.mode public`. ';
  }
  if (mode === 'self') {
    return [
      '*BOT ACCESS MODE: SELF*',
      'Akses: Owner terverifikasi dan akun bot melalui pesan manual di private self-chat.',
      'Pesan otomatis yang dikirim runtime bot tidak diproses ulang; AI hanya menerima pesan manual bot-self yang lolos verifikasi.',
      'Pengguna lain: pesan pribadi, grup, command, game, dan AI diabaikan.',
      'Mute grup dan izin command Owner tetap berlaku.',
      'Untuk membuka akses publik: `.mode public`.'
    ].join('\n');
  }
  return [
    '*BOT ACCESS MODE: PUBLIC*',
    'Akses: Owner dan pengguna WhatsApp dapat memakai fitur publik sesuai policy yang berlaku.',
    'Akun bot otomatis dinonaktifkan sebagai sumber pesan masuk; pesan fromMe diabaikan untuk mencegah loop.',
    'Pengguna baru tetap melalui `.menu` / `.register` sebelum memakai fitur yang mensyaratkan registrasi.',
    'Batas grup, mute, sewa/kuota, Premium, cooldown, anti-spam, private-only, dan Owner-only tetap berlaku.',
    'Untuk membatasi kembali ke Owner: `.mode self`.'
  ].join('\n');
}

export default {
  name: 'setmode',
  aliases: ['mode'],
  category: 'owner',
  ownerOnly: true,
  privateOnly: true,
  usage: '[self|public|status]',
  description: 'Kontrol akses global bot; SELF mengizinkan Owner dan bot-self terverifikasi, PUBLIC memblokir pesan fromMe.',
  async execute({ m, args }) {
    const config = getConfig();
    if (!isVerifiedOwnerMessage(m, config.bot.owner)) {
      return m.reply('Akses ditolak. Perubahan mode hanya dapat dilakukan oleh Owner terverifikasi.');
    }
    if (m.isGroup || String(m.chat || '').endsWith('@g.us')) {
      return m.reply('Kontrol mode bot hanya tersedia melalui chat pribadi Owner.');
    }

    const requested = String(args[0] || 'status').trim().toLowerCase();
    if (requested === 'status') return m.reply(describeMode(config.mode));
    if (!['self', 'public'].includes(requested)) {
      return m.reply('Format: `.mode self`, `.mode public`, atau `.mode status`.');
    }
    if (requested === config.mode) {
      return m.reply(`Mode sudah ${requested.toUpperCase()}.\n\n${describeMode(requested)}`);
    }

    await updateConfig(current => {
      current.mode = requested;
    }, {
      actor: m.senderPn || m.sender,
      reason: `owner changed bot access mode to ${requested}`
    });

    const savedMode = getConfig().mode;
    return m.reply(`Mode berhasil disimpan ke database: ${savedMode.toUpperCase()}.\n\n${describeMode(savedMode)}`);
  }
};
