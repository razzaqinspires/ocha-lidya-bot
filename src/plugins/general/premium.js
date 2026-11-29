import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAYMENT_METHODS, normalizePaymentMethod } from '../../rental/payment-methods.js';
import { sendNativeFlowCard } from '../../core/native-flow-ui.js';
import {
  getPremiumStatus,
  grantPremiumEntitlement,
  getUserProfile,
  revokePremiumEntitlement,
} from '../../ai/user-profiles.js';
import {
  getPremiumPlans,
  createPremiumOrder,
  listPremiumOrders,
  selectPremiumPayment,
  reportPremiumPayment,
  savePremiumEvidence,
  getPremiumEvidenceBuffer,
  approvePremiumOrder,
  rejectPremiumOrder,
  updatePremiumPlan,
} from '../../premium/service.js';
import { getConfig } from '../../core/config.js';

const OWNER_JID = () => `${String(getConfig().bot.owner || '').replace(/\D/g, '')}@s.whatsapp.net`;
const ASSET_DIR = fileURLToPath(new URL('../../../assets/premium/', import.meta.url));
const QRIS_PATH = fileURLToPath(new URL('../../../assets/payments/qris-razzaq-ventures.jpg', import.meta.url));
const cleanJid = value =>
  String(value || '')
    .trim()
    .replace(/:\d+(?=@)/, '')
    .toLowerCase();
const phoneJid = value => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return /^\d{8,15}$/.test(digits) ? `${digits}@s.whatsapp.net` : '';
};
const money = value => Number(value || 0).toLocaleString('id-ID');
const date = value => (value ? new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) : '-');
function quickReply(label, id) {
  return { name: 'quick_reply', buttonParamsJson: { display_text: label, id } };
}
function singleSelect(title, sections) {
  return { name: 'single_select', buttonParamsJson: { title, sections } };
}

async function sendPlanCarousel(sock, m) {
  const plans = await getPremiumPlans();
  const cards = [];
  for (const plan of Object.values(plans)) {
    let image;
    try {
      image = await fs.readFile(path.join(ASSET_DIR, `${plan.id}.png`));
    } catch {
      image = null;
    }
    const price =
      Number.isInteger(plan.price) && plan.price >= 1000
        ? `Rp${money(plan.price)} / 30 hari`
        : 'Harga menunggu konfigurasi Owner';
    const body = [
      plan.tagline,
      '',
      `Kredit fitur: ${money(plan.featureTokens)}`,
      `Website Builder: ${plan.websiteSlots} slot pembuatan website`,
      `Kredit website: buat 10 · edit/editor 1 · post/share 2 · publish 5`,
      `Broadcast: ${plan.broadcastTokens} token · 1 token per grup tujuan`,
      `Masa aktif default: 30 hari`,
      `Harga: ${price}`,
      '',
      ...plan.features.map(item => `• ${item}`),
    ].join('\n');
    const durationRows = [30, 60, 90, 180, 360].map(days => ({
      id: `.premium order ${plan.id} ${days}`,
      title: `${days} hari`,
      description: days === 30 ? 'Durasi default paket' : `Perpanjangan ${days} hari`,
    }));
    const buttons = [
      quickReply('Order · 30 Hari', `.premium order ${plan.id} 30`),
      singleSelect('Pilih masa aktif', [{ title: 'Durasi Premium', rows: durationRows }]),
    ];
    cards.push({
      header: { title: plan.name, subtitle: 'OCHA LIDYA · PREMIUM MEMBERSHIP', ...(image ? { image } : {}) },
      body: { text: body },
      footer: { text: 'Premium aktif setelah pembayaran diverifikasi Owner' },
      nativeFlowMessage: { buttons, messageParamsJson: '{}', messageVersion: 1 },
    });
  }
  if (typeof sock.carouselBuilder === 'function') {
    try {
      return await sock
        .carouselBuilder()
        .setTitle('OCHA LIDYA · PREMIUM')
        .setSubtitle('Pilih paket sesuai kebutuhan')
        .setBody(
          'Geser kartu untuk membandingkan tiga paket. Tombol Order memakai durasi default 30 hari; tombol daftar menyediakan pilihan durasi lain.',
        )
        .setFooter('Pembayaran manual · Verifikasi Owner')
        .addCard(cards)
        .send(m.chat, { quoted: m });
    } catch {}
  }
  const summary = Object.values(plans)
    .map(
      plan =>
        `${plan.name}\n${plan.tagline}\nKredit fitur: ${plan.featureTokens} · Website: ${plan.websiteSlots} slot · Broadcast: ${plan.broadcastTokens} token\nHarga: ${Number.isInteger(plan.price) ? `Rp${money(plan.price)}` : 'Belum dikonfigurasi'}\nOrder: .premium order ${plan.id} 30`,
    )
    .join('\n\n');
  return m.reply(
    `*OCHA LIDYA · PREMIUM PACKAGES*\n\n${summary}\n\nPilih durasi: .premium order <paket> <30|60|90|180|360>`,
  );
}

function helpText(isOwner = false) {
  return [
    '*OCHA PREMIUM*',
    '.premium — lihat tiga paket dalam carousel',
    '.premium status — status akun dan token',
    '.premium order <pratama|profesional|ultimate> [hari] — buat invoice (default 30 hari)',
    '.premium pay <invoice> <qris|ovo|gopay|dana|seabank> — pilih pembayaran',
    '.premium paid <invoice> — laporkan pembayaran',
    '.premium bukti <invoice> — kirim foto bukti dengan caption',
    ...(isOwner
      ? [
          '',
          '*OWNER*',
          '.premium orders [pending|payment_reported] — daftar invoice',
          '.premium approve <invoice> — setujui setelah dana diverifikasi',
          '.premium reject <invoice> [alasan] — tolak invoice',
          '.premium evidence <invoice> [id] — tampilkan bukti pembayaran tersimpan',
          '.premium grant <nomor> <paket> [hari] — upgrade akun terdaftar',
          '.premium revoke <nomor> — cabut Premium',
          '.premium set <paket> <harga30hari> [kredit] [broadcast] [website-slot] — atur paket',
        ]
      : []),
  ].join('\n');
}

async function sendPaymentMethodPicker(sock, m, order) {
  const rows = Object.values(PAYMENT_METHODS).map(method => ({
    id: `.premium pay ${order.id} ${method.id}`,
    title: method.name,
    description: method.receiver,
  }));
  const body = `Invoice: ${order.id}\nPaket: ${order.planName}\nDurasi: ${order.days} hari\nNominal: *Rp${money(order.amount)}*\nBatas bayar: ${date(order.expiresAt)}\n\nPilih metode pembayaran. Setelah transfer, laporkan pembayaran atau kirim foto bukti.`;
  const result = await sendNativeFlowCard(sock, m, {
    title: 'INVOICE PREMIUM · PAYMENT',
    subtitle: order.id,
    body,
    footer: 'Pembayaran diverifikasi manual oleh Owner',
    buttons: [singleSelect('Pilih metode pembayaran', [{ title: 'Metode tersedia', rows }])],
  });
  if (result.sent) return result.result;
  return m.reply(
    `${body}\n\nMetode: ${Object.keys(PAYMENT_METHODS).join(', ')}\nContoh: .premium pay ${order.id} qris`,
  );
}

async function sendPaymentInstructions(sock, m, order, methodId) {
  const method = PAYMENT_METHODS[methodId];
  const caption = `*OCHA PREMIUM · PEMBAYARAN*\nInvoice: ${order.id}\nPaket: ${order.planName}\nDurasi: ${order.days} hari\nNominal: *Rp${money(order.amount)}*\nMetode: ${method.name}\nPenerima: ${method.receiver}\n\nTransfer sesuai nominal invoice. Setelah berhasil, ketik .premium paid ${order.id} atau kirim foto bukti dengan caption .premium bukti ${order.id}. Status Premium baru aktif setelah Owner memeriksa dana masuk.`;
  if (methodId === 'qris') {
    try {
      const image = await fs.readFile(QRIS_PATH);
      return sock.sendMessage(m.chat, { image, caption }, { quoted: m });
    } catch {}
    return m.reply(`${caption}\nQRIS belum dapat dibaca dari assets/payments.`);
  }
  const account = String(method.account || '');
  const buttons = [
    ...(account
      ? [{ name: 'cta_copy', buttonParamsJson: { display_text: `Salin nomor ${method.name}`, copy_code: account } }]
      : []),
    quickReply('Saya sudah membayar', `.premium paid ${order.id}`),
  ];
  const result = await sendNativeFlowCard(sock, m, {
    title: 'PREMIUM · PAYMENT DETAILS',
    subtitle: method.name,
    body: caption,
    footer: 'Pastikan nama penerima dan nominal benar.',
    buttons,
  });
  if (result.sent) return result.result;
  return m.reply(`${caption}${account ? `\nNomor tujuan: ${account}` : ''}`);
}

async function forwardEvidence(sock, order, evidence) {
  const owner = OWNER_JID();
  const caption = `*PREMIUM PAYMENT EVIDENCE*\nInvoice: ${order.id}\nUser: ${order.userJid}\nPaket: ${order.planName}\nNominal: Rp${money(order.amount)}\nMetode: ${order.paymentMethod || '-'}\nStatus: MENUNGGU VERIFIKASI\nFile: ${evidence.fileName}\n\nPeriksa mutasi rekening/merchant. Screenshot bukan bukti settlement.\nApprove: .premium approve ${order.id}\nReject: .premium reject ${order.id} [alasan]`;
  await sock.sendMessage(owner, { image: evidence.buffer, caption });
}

export default {
  name: 'premium',
  aliases: ['upgrade'],
  category: 'general',
  usage: '[status|order|pay|paid|bukti|orders|approve|reject|grant|revoke|set]',
  description: 'Katalog paket Premium, checkout, bukti pembayaran, masa aktif, token, dan pengelolaan Owner.',
  async execute({ sock, m, args, isOwner }) {
    const action = String(args[0] || '').toLowerCase();
    const userJid = cleanJid(m.senderPn || m.sender);
    if (m.isGroup && !isOwner)
      return m.reply(
        'Paket Premium, invoice, dan pembayaran hanya diproses melalui chat pribadi. Buka chat pribadi Ocha lalu ketik .premium.',
      );

    if (['', 'plans', 'paket', 'catalog', 'katalog'].includes(action)) return sendPlanCarousel(sock, m);

    if (action === 'status') {
      const target = args[1] && isOwner ? phoneJid(args[1]) : userJid;
      if (!target) return m.reply('Nomor pengguna tidak valid.');
      const profile = await getUserProfile(target);
      const status = await getPremiumStatus(target);
      return m.reply(
        `*PREMIUM ACCOUNT STATUS*\nPengguna: ${profile.displayName}\nRegistrasi: ${profile.registeredAt ? date(profile.registeredAt) : 'BELUM TERDAFTAR'}\nPremium: ${status.active ? 'ACTIVE' : 'INACTIVE'}\nPaket: ${status.plan || '-'}\nMulai: ${date(status.startedAt)}\nBerakhir: ${date(status.expiresAt)}\nSisa: ${status.active ? `${Math.ceil(status.remainingMs / 86_400_000)} hari` : '0 hari'}\nKredit fitur: ${status.tokens}\nToken broadcast: ${status.broadcastTokens}\nSlot website tersisa: ${status.websiteSlotsRemaining}/${status.websiteSlotsGranted}`,
      );
    }

    if (action === 'order') {
      const planId = String(args[1] || '').toLowerCase();
      const days = Number(args[2]) || 30;
      const result = await createPremiumOrder({ userJid, planId, days });
      const order = result.order;
      if (result.reused) await m.reply(`Invoice aktif ${order.id} digunakan kembali.\n`);
      return sendPaymentMethodPicker(sock, m, order);
    }

    if (action === 'pay') {
      const orderId = String(args[1] || '').toUpperCase();
      const methodId = normalizePaymentMethod(args[2]);
      if (!orderId) return m.reply('Gunakan .premium pay <invoice> <qris|ovo|gopay|dana|seabank>.');
      if (!methodId) {
        const rows = Object.values(PAYMENT_METHODS).map(method => ({
          id: `.premium pay ${orderId} ${method.id}`,
          title: method.name,
          description: method.receiver,
        }));
        const result = await sendNativeFlowCard(sock, m, {
          title: 'PILIH METODE PEMBAYARAN',
          subtitle: orderId,
          body: 'Pilih metode pembayaran untuk invoice Premium.',
          footer: 'Pembayaran diverifikasi manual oleh Owner',
          buttons: [singleSelect('Metode pembayaran', [{ title: 'Metode tersedia', rows }])],
        });
        if (result.sent) return result.result;
        return m.reply(`Metode: ${Object.keys(PAYMENT_METHODS).join(', ')}.\nContoh: .premium pay ${orderId} qris`);
      }
      const order = await selectPremiumPayment(orderId, userJid, methodId);
      return sendPaymentInstructions(sock, m, order, methodId);
    }

    if (action === 'paid') {
      const order = await reportPremiumPayment(args[1], userJid, args.slice(2).join(' '));
      await sock.sendMessage(OWNER_JID(), {
        text: `*PREMIUM PAYMENT REPORTED*\nInvoice: ${order.id}\nUser: ${order.userJid}\nNominal: Rp${money(order.amount)}\nMetode: ${order.paymentMethod || '-'}\n\nPeriksa settlement, lalu .premium approve ${order.id} atau .premium reject ${order.id} [alasan].`,
      });
      return m.reply(
        `Pembayaran invoice ${order.id} sudah dilaporkan dan diteruskan ke Owner. Premium belum aktif sampai dana benar-benar diverifikasi.`,
      );
    }

    if (action === 'bukti' || action === 'proof') {
      const orderId = String(args[1] || '').toUpperCase();
      if (!orderId || m.type !== 'imageMessage' || typeof m.download !== 'function')
        return m.reply('Kirim gambar JPG/PNG/WEBP dengan caption .premium bukti <invoice> [catatan].');
      const downloaded = await m.download();
      const buffer = Buffer.isBuffer(downloaded) ? downloaded : Buffer.from(downloaded || []);
      const evidence = await savePremiumEvidence({
        orderId,
        userJid,
        buffer,
        mimeType: m.mimetype || m.msg?.mimetype,
        note: args.slice(2).join(' '),
      });
      try {
        await forwardEvidence(sock, evidence.order, evidence.evidence);
        return m.reply(
          `Bukti pembayaran invoice ${orderId} sudah diteruskan kepada Owner. Status tetap menunggu verifikasi dana.`,
        );
      } catch {
        return m.reply(
          `Bukti invoice ${orderId} sudah tersimpan secara privat, tetapi notifikasi langsung ke Owner gagal. Owner dapat mengambilnya melalui .premium evidence ${orderId}.`,
        );
      }
    }

    if (!isOwner) return m.reply(helpText(false));

    if (action === 'evidence') {
      const result = await getPremiumEvidenceBuffer(args[1], args[2] || '');
      await sock.sendMessage(
        m.chat,
        {
          image: result.buffer,
          caption: `Bukti invoice ${result.order.id}\nUser: ${result.order.userJid}\nMetode: ${result.order.paymentMethod || '-'}\nTanggal: ${date(result.evidence.submittedAt)}\nStatus: ${result.order.status.toUpperCase()}`,
        },
        { quoted: m },
      );
      return null;
    }

    if (action === 'orders' || action === 'list') {
      const status = ['pending', 'payment_reported', 'approved', 'rejected'].includes(
        String(args[1] || '').toLowerCase(),
      )
        ? String(args[1]).toLowerCase()
        : '';
      const orders = await listPremiumOrders({ status });
      if (!orders.length) return m.reply('Tidak ada invoice Premium pada filter tersebut.');
      return m.reply(
        `*PREMIUM ORDERS · ${orders.length}*\n\n${orders
          .slice(0, 40)
          .map(
            order =>
              `${order.id}\n${order.userJid} · ${order.planName} · ${order.days} hari\nRp${money(order.amount)} · ${order.status.toUpperCase()} · Bukti ${(order.paymentEvidence || []).length}\n${date(order.createdAt)}`,
          )
          .join('\n\n')}`,
      );
    }

    if (action === 'approve') {
      const result = await approvePremiumOrder(args[1], userJid);
      await sock.sendMessage(result.order.userJid, {
        text: `*PREMIUM AKTIF*\nInvoice: ${result.order.id}\nPaket: ${result.order.planName}\nMasa aktif sampai: ${date(result.order.premiumExpiresAt)}\nKredit fitur: +${result.order.featureTokens}\nToken broadcast: +${result.order.broadcastTokens}\nSlot Website Builder: +${result.order.websiteSlots}\n\nTerima kasih. Ketik .premium status untuk melihat saldo dan masa aktif.`,
      });
      return m.reply(
        `Invoice ${result.order.id} ${result.alreadyApproved ? 'sudah pernah disetujui' : 'berhasil disetujui'}. Premium aktif sampai ${date(result.order.premiumExpiresAt)}.`,
      );
    }

    if (action === 'reject') {
      const order = await rejectPremiumOrder(args[1], userJid, args.slice(2).join(' '));
      await sock.sendMessage(order.userJid, {
        text: `Invoice Premium ${order.id} ditolak oleh Owner.${order.rejectionReason ? `\nAlasan: ${order.rejectionReason}` : ''}\nJika terjadi kesalahan, hubungi Owner sebelum membuat invoice baru.`,
      });
      return m.reply(`Invoice ${order.id} ditolak.`);
    }

    if (action === 'grant') {
      const target = phoneJid(args[1]);
      const plans = await getPremiumPlans();
      const plan = plans[String(args[2] || '').toLowerCase()];
      const days = Number(args[3]) || 30;
      if (!target || !plan)
        return m.reply(
          'Gunakan .premium grant <nomor> <pratama|profesional|ultimate> [hari]. Pengguna harus sudah registrasi.',
        );
      const grant = await grantPremiumEntitlement(target, {
        planId: plan.id,
        days,
        tokens: plan.featureTokens,
        broadcastTokens: plan.broadcastTokens,
        websiteSlots: plan.websiteSlots,
        actor: userJid,
        reason: 'owner manual grant',
      });
      await sock.sendMessage(target, {
        text: `Owner memberikan Premium ${plan.name}.\nBerakhir: ${date(grant.expiresAt)}\nKredit fitur: +${plan.featureTokens}\nToken broadcast: +${plan.broadcastTokens}\nSlot website: +${plan.websiteSlots}`,
      });
      return m.reply(`Premium ${plan.name} diberikan kepada ${target} sampai ${date(grant.expiresAt)}.`);
    }

    if (action === 'revoke') {
      const target = phoneJid(args[1]);
      if (!target) return m.reply('Gunakan .premium revoke <nomor>.');
      await revokePremiumEntitlement(target, { actor: userJid, reason: 'owner manual revoke' });
      await sock.sendMessage(target, { text: 'Status Premium akun Anda telah dicabut oleh Owner.' });
      return m.reply(`Premium ${target} dicabut.`);
    }

    if (action === 'set') {
      const [planId, price, featureTokens, broadcastTokens, websiteSlots] = args.slice(1);
      const patch = {};
      if (price !== undefined) patch.price = Number(price);
      if (featureTokens !== undefined) patch.featureTokens = Number(featureTokens);
      if (broadcastTokens !== undefined) patch.broadcastTokens = Number(broadcastTokens);
      if (websiteSlots !== undefined) patch.websiteSlots = Number(websiteSlots);
      const plan = await updatePremiumPlan(planId, patch, userJid);
      return m.reply(
        `Paket ${plan.name} diperbarui. Harga 30 hari: Rp${money(plan.price)} · Kredit: ${plan.featureTokens} · Broadcast: ${plan.broadcastTokens} · Website slot: ${plan.websiteSlots}.`,
      );
    }

    return m.reply(helpText(true));
  },
};
