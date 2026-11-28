import { sendNativeFlowCard } from '../../core/native-flow-ui.js';

const CATALOG_URL = 'https://wa.me/c/6283193905842';
const OFFICIAL_URL = 'https://razzaq-ventures-platform.vercel.app/';
const PRODUCT_TITLE =
  'LUMÓRA Aromatherapy Candle Lavender 85g | Soy Wax | Lilin Aromaterapi & Pengharum Ruangan Premium';
const PRODUCT_DESCRIPTION = 'LUMÓRA Aromatherapy Candle – Lavender (85g / 100ml Soy Wax) by Razzaq Ventures.';

function productText() {
  return [
    '*LUMÓRA · OFFICIAL PRODUCT ORDER*',
    PRODUCT_TITLE,
    '',
    PRODUCT_DESCRIPTION,
    'Aroma: Lavender',
    'Net weight: 85 g · Jar: 100 ml',
    'Wax: Soy wax',
    'Harga normal: Rp49.900',
    'Harga katalog: *Rp39.900*',
    '',
    'Untuk memilih produk dan menyelesaikan pemesanan, buka katalog resmi WhatsApp. Command ini menampilkan informasi produk dan tidak memproses pembayaran secara otomatis.',
    CATALOG_URL,
    OFFICIAL_URL,
  ].join('\n');
}

export default {
  name: 'order_lumora',
  category: 'general',
  usage: '— tampilkan produk dan buka katalog resmi LUMÓRA',
  description: 'Informasi produk LUMÓRA Lavender 85g dan akses katalog order resmi Razzaq Ventures.',
  async execute({ sock, m }) {
    const body = productText();
    const result = await sendNativeFlowCard(sock, m, {
      title: 'LUMÓRA · AROMATHERAPY CANDLE',
      subtitle: 'RAZZAQ VENTURES · PRODUCT CATALOG',
      body,
      footer: 'Order dilanjutkan melalui katalog WhatsApp resmi',
      buttons: [
        {
          name: 'cta_url',
          buttonParamsJson: {
            display_text: 'Lihat Katalog & Order',
            url: CATALOG_URL,
            merchant_url: CATALOG_URL,
            webview_interaction: true,
          },
        },
        {
          name: 'cta_url',
          buttonParamsJson: {
            display_text: 'Website Official',
            url: OFFICIAL_URL,
            merchant_url: OFFICIAL_URL,
            webview_interaction: true,
          },
        },
      ],
    });
    if (result.sent) return result.result;
    return m.reply(`${body}\n\n[Native Flow belum tersedia; gunakan tautan katalog di atas.]`);
  },
};
