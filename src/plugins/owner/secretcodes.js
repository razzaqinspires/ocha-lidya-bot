import { isVerifiedOwnerMessage } from '../../core/identity.js';
import { getConfig } from '../../core/config.js';
import { formatSecretCodeGuide } from '../../core/secret-code-policy.js';

export default {
  name: 'secretcodes',
  aliases: [],
  category: 'owner',
  ownerOnly: true,
  privateOnly: true,
  menu: false,
  usage: '',
  description: 'Panduan privat Owner untuk dua secret-message trigger Ocha Lidya.',
  async execute({ m }) {
    if (!isVerifiedOwnerMessage(m, getConfig().bot.owner)) {
      return m.reply('Akses ditolak. Panduan kode rahasia hanya tersedia untuk Owner terverifikasi.');
    }
    if (m.isGroup || String(m.chat || '').endsWith('@g.us')) {
      return m.reply('Panduan kode rahasia hanya dapat dibuka melalui chat pribadi Owner.');
    }
    return m.reply(formatSecretCodeGuide());
  }
};
