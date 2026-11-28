export const __OCHA_PLUGIN_HELPER__ = true;

import { logger } from '../../core/logger.js';
import { sendNativeFlowCard } from '../../core/native-flow-ui.js';

export const NUMBERED_TESTS = Object.freeze([
  {
    number: 1,
    id: 'legacy-buttons',
    title: 'Legacy buttonsMessage',
    description: 'Tombol klasik polos · kompatibilitas client lama',
  },
  {
    number: 2,
    id: 'legacy-list',
    title: 'Legacy ListMessage',
    description: 'Single Select klasik · sections dan rows',
  },
  {
    number: 3,
    id: 'legacy-template',
    title: 'Legacy TemplateMessage',
    description: 'Hydrated template · Quick Reply, URL, Call',
  },
  {
    number: 4,
    id: 'button-v2',
    title: 'ButtonV2 Location Header',
    description: 'viewOnce + buttonsMessage + headerType 6',
  },
  {
    number: 5,
    id: 'image-adreply',
    title: 'Image + ExternalAdReply',
    description: 'Gambar lokal dan kartu pratinjau tautan',
  },
  {
    number: 6,
    id: 'media-url-pack',
    title: 'Video, Audio & Document',
    description: 'MP4, audio WAV/MP3 dan PDF lokal',
  },
  {
    number: 7,
    id: 'native-utilities',
    title: 'Poll, Event, Location & Contact',
    description: 'Poll V3, event, lokasi, vCard, scheduled call',
  },
  {
    number: 8,
    id: 'native-flow-core',
    title: 'Native Flow Core · 8 Actions',
    description: 'Select, Reply, URL, Call, Copy, Location, Reminder',
  },
  {
    number: 9,
    id: 'native-flow-media',
    title: 'Native Flow Media Header',
    description: 'Upload gambar lokal ke header kartu interaktif',
  },
  {
    number: 10,
    id: 'galaxy-catalog-address',
    title: 'Galaxy Flow, Catalog & Address',
    description: 'Flow v3, CTA katalog, formulir alamat',
  },
  {
    number: 11,
    id: 'voice-call-permission',
    title: 'Voice Call & Permission',
    description: 'voice_call dan call_permission_request',
  },
  {
    number: 12,
    id: 'commerce-payment',
    title: 'Commerce & Payment Suite',
    description: 'MPM, Review & Pay, Payment Info/Status · dummy',
  },
  {
    number: 13,
    id: 'extended-cta',
    title: 'Extended CTA Actions',
    description: 'OTP, message, webview, channel, request phone',
  },
  { number: 14, id: 'carousel', title: 'Carousel · 2 Cards', description: 'CarouselBuilder serializer · media lokal' },
  {
    number: 15,
    id: 'storefront-collection',
    title: 'Storefront & Collection',
    description: 'Shop storefront dan collection payload',
  },
  { number: 16, id: 'ai-rich', title: 'AIRich Response', description: 'botForwardedMessage dan richResponseMessage' },
]);
const TEST_MENU_PAGE_SIZE = 8;

export function buildMessageTestMenuModel(requestedPage = 1) {
  const page = Math.max(1, Math.min(2, Math.floor(Number(requestedPage) || 1)));
  const selected = NUMBERED_TESTS.slice((page - 1) * TEST_MENU_PAGE_SIZE, page * TEST_MENU_PAGE_SIZE);
  const rows = selected.map(item => ({
    header: String(item.number).padStart(2, '0'),
    title: `${String(item.number).padStart(2, '0')}. ${item.title}`,
    description: item.description,
    id: `.test select ${item.number}`,
  }));
  if (page === 1) {
    rows.push({ title: 'Halaman 2 →', description: 'Lihat pengujian 09 sampai 16', id: '.test page 2' });
  } else {
    rows.push({
      title: 'Jalankan semua 16 pengujian',
      description: 'Eksekusi seluruh katalog Message Test Lab',
      id: '.test select all',
    });
    rows.push({ title: '← Halaman 1', description: 'Kembali ke pengujian 01 sampai 08', id: '.test page 1' });
  }
  return { page, selected, rows, total: NUMBERED_TESTS.length, pages: 2 };
}

export async function sendMessageTestMenu(sock, m, requestedPage = 1) {
  const { page, selected, rows } = buildMessageTestMenuModel(requestedPage);
  const result = await sendNativeFlowCard(sock, m, {
    title: 'OCHA · MESSAGE TEST LAB',
    subtitle: `OWNER ONLY · KATALOG 16 PENGUJIAN · HALAMAN ${page}/2`,
    body: 'Pilih salah satu pengujian bernomor. Tombol tambahan menguji quick reply, single-select, dan CTA URL melalui serializer yang sama dengan menu utama.',
    footer: 'Ocha Lidya AI · Serializer ButtonBuilder',
    buttons: [
      { name: 'quick_reply', buttonParamsJson: { display_text: 'Jalankan Native Flow Suite', id: '.test nativeflow' } },
      { name: 'quick_reply', buttonParamsJson: { display_text: 'Uji Single Select', id: '.test selection' } },
      { name: 'quick_reply', buttonParamsJson: { display_text: 'Uji Catalog CTA', id: '.test catalog_button' } },
      {
        name: 'cta_url',
        buttonParamsJson: {
          display_text: 'Website Official',
          url: 'https://razzaq-ventures-platform.vercel.app/',
          merchant_url: 'https://razzaq-ventures-platform.vercel.app/',
          webview_interaction: true,
        },
      },
      {
        name: 'single_select',
        buttonParamsJson: {
          title: 'Pilih pengujian',
          sections: [
            {
              title: page === 1 ? '01–08 · LEGACY & NATIVE' : '09–16 · MEDIA, COMMERCE & RICH',
              highlight_label: 'TEST SUITE',
              rows,
            },
          ],
        },
      },
    ],
  });
  if (result.sent) return result.result;
  logger.warn(
    { chat: m.chat, page, reason: result.reason },
    'Message Test Lab Native Flow unavailable; using numbered text fallback',
  );
  const body = [
    '*OCHA · MESSAGE TEST LAB*',
    `OWNER ONLY · HALAMAN ${page}/2`,
    ...selected.map(
      item =>
        `${String(item.number).padStart(2, '0')}. ${item.title} — ${item.description}\n.test select ${item.number}`,
    ),
    '',
    '.test nativeflow — jalankan Native Flow Suite',
    '.test selection — uji Single Select',
    '.test catalog_button — uji tombol katalog',
    page === 1 ? '.test page 2' : '.test select all\n.test page 1',
    'Website: https://razzaq-ventures-platform.vercel.app/',
  ].join('\n');
  return m.reply(body);
}
