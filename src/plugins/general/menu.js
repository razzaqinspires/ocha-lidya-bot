import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { listPlugins } from '../../core/plugin-loader.js';
import { getPrefixes } from '../../core/prefix.js';
import { getConfig } from '../../core/config.js';
import { applyMenuFont, buildMenuText, getMenuPageCount, getMenuTemplate, MENU_FONTS, MENU_TEMPLATES } from '../../core/menu-renderer.js';
import { ELEMENT_ICONS, getEffectiveMenuProfile, getMenuProfileStatus, resetMenuUserProfile, updateMenuUserProfile } from '../../core/menu-profile-store.js';
import { registerReplySession } from '../../core/reply-sessions.js';
import { sendNativeFlowCard } from '../../core/native-flow-ui.js';
import { getMenuAnalyticsSnapshot, recordMenuCategoryOpen, recordMenuView, recommendMenuCommands, setMenuAnalyticsPrivacy } from '../../core/menu-workload-tracker.js';
import { logger } from '../../core/logger.js';
import { isUserRegistered } from '../../ai/user-profiles.js';

const BANNER_PATH = fileURLToPath(new URL('../../../assets/menu-banner.jpg', import.meta.url));
const CATALOG_URL = 'https://wa.me/c/6283193905842';
const OFFICIAL_URL = 'https://razzaq-ventures-platform.vercel.app/';
const CATEGORY_LABELS = Object.freeze({
  general: 'GENERAL',
  developer: 'DEVELOPER',
  games: 'GAMES · TRENDING',
  owner: 'OWNER / SYSTEM'
});
const CATEGORY_ALIASES = Object.freeze({
  umum: 'general', general: 'general',
  dev: 'developer', developer: 'developer',
  game: 'games', games: 'games',
  owner: 'owner', system: 'owner', 'owner-system': 'owner'
});
const CATEGORY_ORDER = ['general', 'developer', 'games', 'owner'];
const PAGE_SIZE = 7;
const MAX_ROW_TEXT = 24;
const MAX_ROW_DESCRIPTION = 72;
const MENU_ELEMENT_NAMES = Object.keys(ELEMENT_ICONS);

function truncate(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
}

function usageForCommand(plugin, commandName) {
  const usage = String(plugin?.usage || '').trim();
  if (!usage) return '';
  const pieces = usage.split('|').map(item => item.trim()).filter(Boolean);
  const matching = pieces.find(item => {
    const normalized = item.replace(/^[.!/#]+/, '').toLowerCase();
    return normalized === commandName || normalized.startsWith(`${commandName} `);
  });
  if (matching) return matching.replace(/^[.!/#]*[a-z0-9_-]+/i, '').trim();
  return commandName === String(plugin?.name || '').toLowerCase() ? usage : '';
}

function visibleCommands(plugins, isOwner, isGroup = false) {
  const source = (plugins || []).filter(plugin => plugin?.name && plugin.menu !== false
    && (!plugin.ownerOnly || isOwner)
    && (isOwner || String(plugin.menuCategory || plugin.category || '').toLowerCase() !== 'owner')
    && (!isGroup || !plugin.privateOnly));
  const canonicalNames = new Set(source.map(plugin => String(plugin.name).trim().toLowerCase()).filter(Boolean));
  const unique = new Map();
  for (const plugin of source) {
    const canonical = String(plugin.name || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(canonical) || unique.has(canonical)) continue;
    const category = String(plugin.menuCategory || plugin.category || 'other').trim().toLowerCase() || 'other';
    unique.set(canonical, {
      name: canonical, canonical, alias: false, category,
      tag: canonical === 'website' ? 'EXCLUSIVE' : category === 'games' ? 'TRENDING' : '',
      usage: usageForCommand(plugin, canonical),
      description: String(plugin.description || '').trim()
    });
  }
  for (const plugin of source) {
    const canonical = String(plugin.name || '').trim().toLowerCase();
    const category = String(plugin.menuCategory || plugin.category || 'other').trim().toLowerCase() || 'other';
    for (const rawAlias of Array.isArray(plugin.aliases) ? plugin.aliases : []) {
      const alias = String(rawAlias || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]*$/.test(alias) || canonicalNames.has(alias) || unique.has(alias)) continue;
      unique.set(alias, {
        name: alias, canonical, alias: true, category,
        tag: category === 'games' ? 'TRENDING' : '',
        usage: usageForCommand(plugin, alias),
        description: `Alias dari .${canonical}. ${String(plugin.description || '').trim()}`.trim()
      });
    }
  }
  return [...unique.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'en', { numeric: true }));
}

function singleSelect(title, sections) {
  return { name: 'single_select', buttonParamsJson: JSON.stringify({ title, sections }) };
}
function quickReply(displayText, id) {
  return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: displayText, id }) };
}
function urlButton(displayText, url) {
  return { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: displayText, url, merchant_url: url, webview_interaction: true }) };
}

function chunkMenuRows(title, rows, size = 8) {
  const sections = [];
  for (let index = 0; index < rows.length; index += size) sections.push({ title: rows.length > size ? `${title} ${Math.floor(index / size) + 1}` : title, rows: rows.slice(index, index + size) });
  return sections;
}

function personalMenuSections(profile, prefix) {
  const row = (label, description, command) => ({ id: `${prefix}${command}`, title: truncate(label, 24), description: truncate(description, 72) });
  const themes = Object.keys(MENU_TEMPLATES).map(name => row(`${profile.template === name ? '✓ ' : ''}${name}`, `Gunakan skin ${name}`, `menu set template ${name}`));
  const fonts = Object.keys(MENU_FONTS).map(name => row(`${profile.font === name ? '✓ ' : ''}${name}`, `Gunakan font ${name}`, `menu set font ${name}`));
  const elements = MENU_ELEMENT_NAMES.map(name => row(`${profile.element === name ? '✓ ' : ''}${ELEMENT_ICONS[name] || '·'} ${name}`, `Ikon elemen ${name}`, `menu set element ${name}`));
  const layout = [
    ...['standard', 'compact', 'expanded'].map(name => row(`${profile.layout === name ? '✓ ' : ''}${name}`, `Tata letak ${name}`, `menu set layout ${name}`)),
    ...['solid', 'double', 'dotted', 'minimal', 'none'].map(name => row(`${profile.separator === name ? '✓ ' : ''}${name}`, `Pemisah ${name}`, `menu set separator ${name}`)),
    ...['category', 'az', 'za'].map(name => row(`${profile.order === name ? '✓ ' : ''}${name.toUpperCase()}`, `Urutan command ${name}`, `menu set order ${name}`)),
    ...[0, 1, 2, 3].map(value => row(`${profile.spacing === value ? '✓ ' : ''}Jarak ${value}`, `Kerapatan ${value}`, `menu set spacing ${value}`)),
    ...[10, 25, 50, 100, 200].map(value => row(`${profile.pagination.pageSize === value ? '✓ ' : ''}${value} command`, `Batas halaman fallback ${value}`, `menu set limit ${value}`))
  ];
  const visibility = [
    ['descriptions', profile.showDescriptions], ['banner', profile.showBanner], ['stats', profile.showStats],
    ['recommendations', profile.showRecommendations], ['quicklinks', profile.showQuickLinks],
    ['top-border', profile.topBorder], ['bottom-border', profile.bottomBorder], ['pages', profile.pagination.enabled]
  ].map(([name, enabled]) => row(`${enabled ? '✓ ' : ''}${name} ${enabled ? 'ON' : 'OFF'}`, `Tampilkan/sembunyikan ${name}`, `menu set ${name} ${enabled ? 'off' : 'on'}`));
  visibility.push(row('Status profil', 'Lihat sumber tema dan policy owner', 'menu profile'));
  visibility.push(row('Reset personal', 'Kembali mengikuti default owner', 'menu reset'));
  return [
    ...chunkMenuRows('Skin', themes),
    ...chunkMenuRows('Typography', fonts),
    ...chunkMenuRows('Element Icon', elements),
    ...chunkMenuRows('Layout & Separator', layout),
    ...chunkMenuRows('Visibilitas & Akun', visibility, 10)
  ];
}

function personalMenuHelp(prefix) {
  return [
    'NEXORA · PERSONAL MENU STUDIO',
    `${prefix}menu settings — buka editor tombol`,
    `${prefix}menu profile — status profil aktif`,
    `${prefix}menu set template <nama>`,
    `${prefix}menu set font <nama>`,
    `${prefix}menu set element <none|spark|leaf|fire|water|moon|crown|circuit|star|flower|bolt|diamond|wave|sun>`,
    `${prefix}menu set layout <standard|compact|expanded>`,
    `${prefix}menu set separator <solid|double|dotted|minimal|none>`,
    `${prefix}menu set order <category|az|za>`,
    `${prefix}menu set descriptions|banner|stats|recommendations|quicklinks|pages <on|off>`,
    `${prefix}menu set limit <10|25|50|100|200>`,
    `${prefix}menu set title|subtitle|footer <teks>`,
    `${prefix}menu reset — hapus override personal`
  ].join('\n');
}

async function showPersonalMenuSettings(sock, m, defaults, isOwner = false) {
  const status = await getMenuProfileStatus(m.senderPn || m.sender, defaults, Boolean(m.isGroup), isOwner);
  const profile = status.profile;
  const prefix = getPrefixes()[0] || '';
  const body = [
    `Sumber profil: ${status.source.toUpperCase()}`,
    `Policy owner: #${status.policyRevision} · ${status.locked ? 'LOCKED' : 'OPEN'}`,
    `Skin: ${profile.template} · Font: ${profile.font}`,
    `Element: ${ELEMENT_ICONS[profile.element] || 'none'} ${profile.element} · Layout: ${profile.layout}`,
    `Separator: ${profile.separator} · Order: ${profile.order}`,
    'Pengaturan disimpan pada JSONL privat khusus akun ini. Isi pesan dan argumen tidak disimpan.'
  ].join('\n');
  const sections = status.locked && !isOwner
    ? [{ title: 'Owner Policy', rows: [
      { id: `${prefix}menu profile`, title: 'Status profil', description: 'Lihat default owner yang sedang aktif' },
      { id: `${prefix}menu reset`, title: 'Reset profil lama', description: 'Ikuti default owner yang sedang berlaku' }
    ] }]
    : personalMenuSections(profile, prefix);
  const payload = { title: 'NEXORA · PERSONAL MENU STUDIO', subtitle: 'YOUR MENU PROFILE · JSONL PERSISTENCE', body, footer: status.locked && !isOwner ? 'OWNER POLICY LOCKED' : 'Pilih elemen yang ingin diubah', buttons: [singleSelect('Edit Tampilan Menu', sections)] };
  const result = await sendNativeFlowCard(sock, m, payload);
  if (result.sent) return result.result;
  return m.reply(`${body}\n\n${personalMenuHelp(prefix)}`);
}

async function updatePersonalMenuSetting(m, args, defaults, isOwner = false) {
  const prefix = getPrefixes()[0] || '';
  const field = String(args[1] || '').toLowerCase();
  const raw = args.slice(2).join(' ').trim();
  const value = raw.toLowerCase();
  const booleanFields = { descriptions: 'showDescriptions', banner: 'showBanner', stats: 'showStats', recommendations: 'showRecommendations', quicklinks: 'showQuickLinks', 'top-border': 'topBorder', 'bottom-border': 'bottomBorder' };
  let patch;
  if (field === 'template' && Object.hasOwn(MENU_TEMPLATES, value)) patch = { template: value };
  else if (field === 'font' && Object.hasOwn(MENU_FONTS, value)) patch = { font: value };
  else if (field === 'element' && MENU_ELEMENT_NAMES.includes(value)) patch = { element: value };
  else if (field === 'separator' && ['solid', 'double', 'dotted', 'minimal', 'none'].includes(value)) patch = { separator: value };
  else if (field === 'layout' && ['standard', 'compact', 'expanded'].includes(value)) patch = { layout: value };
  else if (field === 'order' && ['category', 'az', 'za'].includes(value)) patch = { order: value };
  else if (field === 'spacing' && /^[0-3]$/.test(value)) patch = { spacing: Number(value) };
  else if (Object.hasOwn(booleanFields, field) && ['on', 'off'].includes(value)) patch = { [booleanFields[field]]: value === 'on' };
  else if (['title', 'subtitle', 'footer'].includes(field) && raw) {
    const key = field === 'title' ? 'customTitle' : field === 'subtitle' ? 'customSubtitle' : 'customFooter';
    patch = { [key]: value === 'reset' ? '' : raw.slice(0, field === 'title' ? 48 : 64) };
  } else if (field === 'pages' && ['on', 'off'].includes(value)) patch = { pagination: { enabled: value === 'on' } };
  else if (field === 'limit' && /^\d+$/.test(value) && Number(value) >= 10 && Number(value) <= 200) patch = { pagination: { pageSize: Number(value) } };
  else return m.reply(personalMenuHelp(prefix));
  try {
    const result = await updateMenuUserProfile(m.senderPn || m.sender, patch, { isOwner, defaults });
    return m.reply(`Profil menu personal tersimpan.\nPolicy: #${result.policyRevision}\nSumber: PERSONAL\nJalankan ${prefix}menu untuk melihat hasilnya.`);
  } catch (error) { return m.reply(`Pengaturan menu tidak diterapkan: ${String(error.message || error).slice(0, 220)}`); }
}

async function handlePersonalMenuCommand(sock, m, args, defaults, isOwner = false) {
  const action = String(args[0] || 'settings').toLowerCase();
  if (m.isGroup || String(m.chat || '').endsWith('@g.us')) return m.reply('Editor menu personal hanya tersedia di chat pribadi. Menu grup selalu mengikuti kebijakan default owner agar satu pengguna tidak mengubah tampilan untuk anggota lain.');
  if (['settings', 'customize', 'edit', 'show'].includes(action)) return showPersonalMenuSettings(sock, m, defaults, isOwner);
  if (action === 'set') return updatePersonalMenuSetting(m, args, defaults, isOwner);
  if (action === 'reset') {
    try { const result = await resetMenuUserProfile(m.senderPn || m.sender); return m.reply(`Override personal direset. Menu sekarang mengikuti ${result.source === 'owner-default' ? 'default owner' : 'default sistem'}. Policy #${result.policyRevision}.`); }
    catch (error) { return m.reply(`Reset profil gagal: ${String(error.message || error).slice(0, 180)}`); }
  }
  if (['profile', 'status'].includes(action)) {
    try { const state = await getMenuProfileStatus(m.senderPn || m.sender, defaults, false, isOwner); return m.reply(`MENU PROFILE\nSumber: ${state.source}\nPersonal override: ${state.personalOverride ? 'ACTIVE' : 'NONE'}\nOwner policy: #${state.policyRevision} · ${state.locked ? 'LOCKED' : 'OPEN'}\nSkin: ${state.profile.template} · Font: ${state.profile.font} · Element: ${state.profile.element} · Layout: ${state.profile.layout}`); }
    catch (error) { return m.reply(`Status profil gagal: ${String(error.message || error).slice(0, 180)}`); }
  }
  return m.reply(personalMenuHelp(getPrefixes()[0] || ''));
}

export function buildMenuButtonModel({ plugins = [], prefixes = ['.'], isOwner = false, isGroup = false, category = '', page = 1, order = 'category', config = {}, recommendations = [], analytics = {} } = {}) {
  const prefix = Array.isArray(prefixes) ? (prefixes[0] || '') : String(prefixes || '');
  const commands = visibleCommands(plugins, isOwner, isGroup);
  const categories = [...new Set(commands.map(command => command.category))];
  const selectedCategory = CATEGORY_ALIASES[String(category || '').toLowerCase()] || String(category || '').toLowerCase();
  const canonicalPlugins = new Set(commands.filter(command => !command.alias).map(command => command.name));
  const stats = {
    commands: canonicalPlugins.size,
    plugins: canonicalPlugins.size,
    aliases: commands.filter(command => command.alias).length,
    entryPoints: commands.length,
    categories: categories.length
  };

  if (!selectedCategory) {
    const orderedCategories = CATEGORY_ORDER.filter(key => categories.includes(key));
    orderedCategories.push(...categories.filter(key => !orderedCategories.includes(key)).sort());
    const categoryRows = orderedCategories.map(key => {
      const count = commands.filter(command => command.category === key).length;
      const label = CATEGORY_LABELS[key] || key.replace(/[_-]+/g, ' ').toUpperCase();
      return {
        header: key === 'games' ? 'TRENDING' : key === 'owner' ? 'OWNER' : 'CATEGORY',
        id: `${prefix}menu ${key} 1`,
        title: truncate(label, MAX_ROW_TEXT),
        description: `${count} command tersedia · buka direktori`
      };
    });
    const featureRows = [];
    if (canonicalPlugins.has('website')) featureRows.push({ header: 'EXCLUSIVE', id: `${prefix}website`, title: 'Website Builder', description: 'Bangun dan kelola website profesional' });
    if (categories.includes('games')) featureRows.push({ header: 'TRENDING', id: `${prefix}menu games 1`, title: 'Games & Mini Games', description: `${commands.filter(command => command.category === 'games').length} command permainan` });
    if (canonicalPlugins.has('order_lumora')) featureRows.push({ header: 'LUMÓRA', id: `${prefix}order_lumora`, title: 'Order LUMÓRA Lavender', description: 'Aromatherapy Candle · katalog resmi' });
    if (isOwner && canonicalPlugins.has('test')) featureRows.push({ header: 'OWNER LAB', id: `${prefix}test`, title: 'Message Test Lab', description: '16 pengujian payload WhatsApp' });
    if (!isGroup) featureRows.push({ header: 'PERSONAL', id: `${prefix}menu settings`, title: 'Atur Tampilan Menu', description: 'Tema, ikon, font, layout dan preferensi pribadi' });
    if (isOwner) featureRows.push({ header: 'OWNER', id: `${prefix}master status`, title: 'Master Console', description: 'Status runner dan kontrol owner' });
    const sections = [];
    if (categoryRows.length) sections.push({ title: 'Direktori Perintah', highlight_label: 'COMMANDS', rows: categoryRows.slice(0, 10) });
    if (featureRows.length) sections.push({ title: 'Featured & Special', highlight_label: 'FEATURED', rows: featureRows.slice(0, 10) });

    const topRecommendation = recommendations.find(item => canonicalPlugins.has(item.name) && item.name !== 'menu');
    const actions = [];
    if (canonicalPlugins.has('order_lumora')) actions.push(quickReply('Order LUMÓRA · Rp39.900', `${prefix}order_lumora`));
    if (canonicalPlugins.has('premium')) actions.push(quickReply('Paket Premium', `${prefix}premium`));
    actions.push(urlButton('Lihat Katalog Produk', CATALOG_URL));
    actions.push(urlButton('Website Official', OFFICIAL_URL));
    if (topRecommendation) actions.push(quickReply(`Rekomendasi · .${topRecommendation.name}`, `${prefix}${topRecommendation.name}`));
    return {
      kind: 'categories', title: 'Pilih kategori command', sections,
      buttons: [singleSelect('Kategori Command', sections)], actions,
      stats, analytics, recommendations: recommendations.slice(0, 3),
      totalCommands: commands.length, totalPages: 1
    };
  }

  const categoryCommands = commands.filter(command => command.category === selectedCategory);
  categoryCommands.sort((a, b) => order === 'za'
    ? b.name.localeCompare(a.name, 'en', { numeric: true })
    : a.name.localeCompare(b.name, 'en', { numeric: true }));
  const totalPages = Math.max(1, Math.ceil(categoryCommands.length / PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(totalPages, Math.floor(Number(page) || 1)));
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = categoryCommands.slice(start, start + PAGE_SIZE);
  const rows = visible.map(command => ({
    header: command.tag,
    id: `${prefix}${command.name}`.trim(),
    title: truncate(`${prefix}${command.name}`, MAX_ROW_TEXT),
    description: truncate([command.usage, config?.menu?.showDescriptions ? command.description : ''].filter(Boolean).join(' · ') || 'Jalankan command ini', MAX_ROW_DESCRIPTION)
  }));
  if (currentPage > 1) rows.push({ id: `${prefix}menu ${selectedCategory} ${currentPage - 1}`, title: '← Halaman sebelumnya', description: `Kembali ke halaman ${currentPage - 1}` });
  if (currentPage < totalPages) rows.push({ id: `${prefix}menu ${selectedCategory} ${currentPage + 1}`, title: 'Halaman berikutnya →', description: `Lihat halaman ${currentPage + 1} dari ${totalPages}` });
  rows.push({ id: `${prefix}menu`, title: '← Kategori utama', description: 'Kembali ke pilihan kategori' });
  const sections = [{ title: `${CATEGORY_LABELS[selectedCategory] || selectedCategory.toUpperCase()} · COMMAND LIST`, highlight_label: selectedCategory === 'games' ? 'TRENDING' : 'DIRECTORY', rows: rows.slice(0, 10) }];
  const topRecommendation = recommendations.find(item => categoryCommands.some(command => command.name === item.name));
  const actions = [quickReply('← Menu Utama', `${prefix}menu`)];
  actions.push(urlButton('Katalog Produk', CATALOG_URL));
  actions.push(urlButton('Website Official', OFFICIAL_URL));
  if (topRecommendation) actions.push(quickReply(`Coba .${topRecommendation.name}`, `${prefix}${topRecommendation.name}`));

  return {
    kind: 'commands', title: `${CATEGORY_LABELS[selectedCategory] || selectedCategory.toUpperCase()} · ${currentPage}/${totalPages}`,
    sections, body: visible, buttons: [singleSelect('Pilih command', sections)], actions,
    totalCommands: categoryCommands.length, totalPages, currentPage, category: selectedCategory,
    stats, analytics, recommendations: recommendations.slice(0, 3)
  };
}

function parseMenuArgs(args = []) {
  const first = String(args[0] || '').toLowerCase();
  const category = CATEGORY_ALIASES[first] || '';
  if (category) return { category, page: Number(args[1]) || 1 };
  return { category: '', page: Number(args[0]) || 1 };
}

function menuPrivacyHelp(prefix) {
  return [
    '*MENU RECOMMENDATION PRIVACY*',
    `${prefix}menu privacy status — status telemetry pribadi`,
    `${prefix}menu privacy on — opt-in rekomendasi dan mulai mencatat metadata command`,
    `${prefix}menu privacy off — hapus riwayat pseudonim dan berhenti merekam`,
    `${prefix}menu privacy reset — hapus riwayat tanpa mengubah pilihan opt-in`,
    '',
    'Tracking per pengguna NONAKTIF secara default dan hanya dimulai setelah opt-in. Data yang dicatat hanya nama command, kategori, dan waktu. Tidak ada isi pesan, argumen, JID mentah, atau percakapan yang disimpan atau dikirim ke AI provider. Identitas dipseudonimkan dengan HMAC lokal dan data dihapus otomatis setelah 30 hari.'
  ].join('\n');
}

async function handleMenuPrivacy(m, args, prefix) {
  const action = String(args[1] || 'status').toLowerCase();
  if (!['on', 'off', 'status', 'reset'].includes(action)) return m.reply(menuPrivacyHelp(prefix));
  try {
    const state = await setMenuAnalyticsPrivacy(m.sender, action);
    if (action === 'off') return m.reply('Telemetry rekomendasi untuk akun ini dinonaktifkan. Riwayat command pseudonim milik Anda sudah dihapus. Statistik global yang tersisa tidak dapat menautkan aktivitas sebelumnya ke akun Anda.');
    if (action === 'on') return m.reply('Telemetry rekomendasi diaktifkan kembali. Hanya command dan kategori yang akan dicatat secara pseudonim; isi pesan dan argumen tidak disimpan.');
    if (action === 'reset') return m.reply('Riwayat rekomendasi akun Anda dihapus. Status privasi tidak berubah.');
    return m.reply(`Menu telemetry: ${state.enabled ? 'ON' : 'OFF'}\nRiwayat command yang tersimpan: ${state.retainedEvents}\n\n${menuPrivacyHelp(prefix)}`);
  } catch (error) {
    return m.reply(`Menu privacy belum dapat diproses: ${String(error.message || error).slice(0, 180)}`);
  }
}

async function sendInteractiveMenu(sock, message, options, image = null) {
  const buttons = [...(options.actions || []), ...(options.buttons || [])];
  const result = await sendNativeFlowCard(sock, message, {
    title: options.title || '',
    subtitle: options.subtitle || 'OCHA LIDYA · NEXORA COMMAND CENTER',
    body: options.body || '',
    footer: options.footer || 'Razzaq Ventures · Meta Native Flow',
    image,
    buttons
  });
  if (result.sent) return result.result;
  logger.warn({ chat: message?.chat, reason: result.reason, runtimeMode: result.runtimeMode }, 'Menu Native Flow unavailable; caller will use text fallback');
  return null;
}

async function safeAnalyticsSnapshot(sender) {
  try { return await getMenuAnalyticsSnapshot(sender); }
  catch (error) {
    logger.warn({ err: error }, 'Menu analytics snapshot unavailable');
    return { totalMenuViews: 0, totalCategoryOpens: 0, totalCommandUses: 0, userCommandUses: 0, userMenuViews: 0, categoryOpens: {}, userEnabled: false, trackedUsers: 0 };
  }
}

async function safeRecommendations(sender, plugins, isOwner, isGroup, enabled) {
  if (!enabled) return [];
  const candidates = visibleCommands(plugins, isOwner, isGroup)
    .filter(command => !command.alias)
    .map(({ name, category, description }) => ({ name, category, description }));
  try { return await recommendMenuCommands({ sender, candidates, limit: 3, enabled }); }
  catch (error) {
    logger.warn({ err: error }, 'Menu recommendations unavailable');
    return [];
  }
}


async function sendMenuPage(sock, message, { category = '', page = 1, isOwner = false } = {}) {
  if (!isOwner) {
    const registered = await isUserRegistered(message.senderPn || message.sender).catch(() => false);
    if (!registered) {
      const body = '*OCHA LIDYA · ACCOUNT ACCESS*\n\nAkun WhatsApp Anda belum terdaftar. Registrasi gratis diperlukan sebelum menggunakan command lain.\n\nSetelah terdaftar, command umum dapat digunakan. Paket Premium bersifat opsional dan membuka kuota fitur tambahan.\n\nTekan tombol di bawah atau ketik .register.';
      const result = await sendNativeFlowCard(sock, message, {
        title: 'SELAMAT DATANG DI OCHA', subtitle: 'REGISTRASI AKUN', body,
        footer: 'Registrasi gratis · Premium opsional',
        buttons: [{ name: 'quick_reply', buttonParamsJson: { display_text: 'Daftar Akun', id: '.register' } }]
      });
      if (result.sent) return result.result;
      return message.reply(`${body}\n\n.register`);
    }
  }
  const config = getConfig();
  const plugins = listPlugins();
  const prefixes = getPrefixes();
  const prefix = prefixes[0] || '';
  const isGroup = Boolean(message.isGroup || String(message.chat || '').endsWith('@g.us'));
  let profileState;
  try {
    profileState = await getEffectiveMenuProfile({ identity: message.senderPn || message.sender, defaults: config.menu || {}, isGroup: isGroup, isOwner });
  } catch (error) {
    logger.warn({ err: error }, 'Menu profile unavailable; falling back to safe global display defaults');
    profileState = { profile: normalizeMenuProfile(config.menu || {}), source: 'profile-error-fallback', policyRevision: 0, locked: false, personalOverride: false };
  }
  const menuConfig = { ...(config.menu || {}), ...profileState.profile, pagination: { ...(config.menu?.pagination || {}), ...(profileState.profile?.pagination || {}) }, analytics: config.menu?.analytics || { enabled: true } };
  const renderConfig = { ...config, menu: menuConfig };
  const analyticsEnabled = config.menu?.analytics?.enabled !== false;
  if (analyticsEnabled) {
    if (category) await recordMenuCategoryOpen(message.sender, category).catch(error => logger.warn({ err: error }, 'Could not record menu category open'));
    else await recordMenuView(message.sender).catch(error => logger.warn({ err: error }, 'Could not record menu view'));
  }
  const analytics = await safeAnalyticsSnapshot(message.sender);
  const recommendations = menuConfig.showRecommendations === false ? [] : await safeRecommendations(message.senderPn || message.sender, plugins, isOwner, isGroup, analyticsEnabled && analytics.userEnabled);
  const prefixLabel = prefix || '(tanpa prefix)';
  const font = menuConfig.font || 'normal';
  const decorate = value => applyMenuFont(value, font);
  const template = getMenuTemplate(renderConfig);
  const elementIcon = ELEMENT_ICONS[menuConfig.element] || '';
  const separatorLine = menuConfig.separator === 'none' ? '' : menuConfig.separator === 'double' ? '════════════════════' : menuConfig.separator === 'dotted' ? '┈ · ┈ · ┈ · ┈ · ┈' : menuConfig.separator === 'minimal' ? '────────────────────' : template.bottom;
  const effectiveSpacing = menuConfig.layout === 'compact' ? 0 : menuConfig.layout === 'expanded' ? 2 : menuConfig.spacing;
  let image = null;
  if (menuConfig.showBanner !== false && !category && Number(page) <= 1) {
    try { image = await fs.readFile(BANNER_PATH); } catch (error) { logger.warn({ err: error }, 'Menu banner missing; sending text header'); }
  }

  if (category) {
    const model = buildMenuButtonModel({ plugins, prefixes, isOwner, isGroup: isGroup, category, page, order: menuConfig.order, config: renderConfig, recommendations, analytics });
    const headerLines = [
      menuConfig.topBorder !== false ? `${template.top} ${elementIcon} ${decorate(menuConfig.customTitle || 'OCHA LIDYA · COMMAND CENTER')}` : `${elementIcon} ${decorate(menuConfig.customTitle || 'OCHA LIDYA · COMMAND CENTER')}`,
      `${decorate('Kategori')}: *${decorate(CATEGORY_LABELS[model.category] || model.category.toUpperCase())}*`,
      `${decorate('Command & alias tersedia')}: *${model.totalCommands}* · ${decorate('Halaman')} *${model.currentPage}/${model.totalPages}*`,
      `Kategori dibuka #${analytics.categoryOpens?.[model.category] || 0} · statistik opt-in`,
      '',
      ...model.body.flatMap((command, index) => {
        const tag = command.tag ? `[${command.tag}] ` : '';
        const lines = [`${String((model.currentPage - 1) * PAGE_SIZE + index + 1).padStart(2, '0')}. ${tag}${prefix}${command.name}${command.usage ? ` ${command.usage}` : ''}`];
        if (menuConfig.showDescriptions && command.description) lines.push(`    ${command.description}`);
        for (let gap = 0; gap < Math.max(0, Math.min(3, Number(effectiveSpacing) || 0)); gap += 1) lines.push('');
        return lines;
      }),
      '',
      ...(menuConfig.showStats !== false ? [`COMMAND HANDLERS: ${model.stats.commands} · ALIASES: ${model.stats.aliases} · COMMAND IDS: ${model.stats.entryPoints}`, `Aktivitas global: ${analytics.totalCommandUses} command · ${analytics.totalCategoryOpens} kategori dibuka`] : []),
      ...(menuConfig.showRecommendations !== false ? [recommendations.length ? `Rekomendasi: ${recommendations.slice(0, 2).map(item => `.${item.name}`).join(' · ')}` : 'Rekomendasi adaptif belum tersedia untuk akun ini.'] : []),
      decorate('Pilih command dari tombol; jika Native Flow tidak tersedia, gunakan ID command di bawah.'),
      `Navigasi: ${[model.currentPage > 1 ? `${prefix}menu ${model.category} ${model.currentPage - 1}` : '', model.currentPage < model.totalPages ? `${prefix}menu ${model.category} ${model.currentPage + 1}` : '', `${prefix}menu`].filter(Boolean).join(' · ')}`
    ];
    if (menuConfig.bottomBorder !== false && separatorLine) headerLines.push(separatorLine);
    const header = headerLines.join('\n');
    const sent = await sendInteractiveMenu(sock, message, {
      title: menuConfig.customTitle || model.title,
      subtitle: menuConfig.customSubtitle || 'NEXORA · COMMAND CATEGORY',
      body: header,
      footer: menuConfig.customFooter || 'Pilih command atau kembali ke kategori utama',
      actions: model.actions,
      buttons: model.buttons
    });
    if (sent) return sent;
    return message.reply(`${header}\n\nAkses cepat: ${prefix}order_lumora · ${prefix}menu · ${OFFICIAL_URL}\nKatalog: ${CATALOG_URL}`);
  }

  const menuPlugins = plugins.filter(plugin => plugin?.name && plugin.menu !== false
    && (isOwner || !plugin.ownerOnly)
    && (isOwner || String(plugin.menuCategory || plugin.category || '').toLowerCase() !== 'owner')
    && (!message.isGroup || !plugin.privateOnly));
  const model = buildMenuButtonModel({ plugins: menuPlugins, prefixes, isOwner, isGroup: isGroup, order: menuConfig.order, config: renderConfig, recommendations, analytics });
  const stats = { commands: model.stats.commands, categories: model.stats.categories };
  const quickLinks = isGroup ? [] : [`${prefix}menu settings`];
  const availableCategories = [...new Set(menuPlugins.map(plugin => String(plugin.menuCategory || plugin.category || 'other').toLowerCase()))];
  const categoryLinks = [...CATEGORY_ORDER.filter(category => availableCategories.includes(category)), ...availableCategories.filter(category => !CATEGORY_ORDER.includes(category)).sort()]
    .map(category => `${prefix}menu ${category}`);
  if (availableCategories.includes('general')) quickLinks.push(`${prefix}menu general`);
  if (availableCategories.includes('games')) quickLinks.push(`${prefix}menu games`);
  if (menuPlugins.some(plugin => plugin.name === 'order_lumora')) quickLinks.push(`${prefix}order_lumora`);
  if (isOwner && menuPlugins.some(plugin => plugin.name === 'nadi')) quickLinks.push(`${prefix}nadi status`);
  const summary = [
    menuConfig.topBorder !== false ? `${template.top} ${elementIcon} ${decorate(menuConfig.customTitle || 'OCHA LIDYA AI · NEXORA 0.1')}` : `${elementIcon} ${decorate(menuConfig.customTitle || 'OCHA LIDYA AI · NEXORA 0.1')}`,
    `*${decorate('CONTROL HUB · COMMAND DIRECTORY')}*`,
    '',
    `Halo *${String(message.pushName || 'User').replace(/[\\*_~]/g, '').slice(0, 48)}*, selamat datang di pusat kendali Ocha Lidya AI.`,
    '',
    ...(menuConfig.showStats !== false ? [`TOTAL COMMANDS: *${stats.commands}*`, `PLUGINS: *${model.stats.plugins}* · ALIASES: *${model.stats.aliases}* · COMMAND IDS: *${model.stats.entryPoints}* · CATEGORIES: *${stats.categories}*`, `MENU VIEW #${analytics.totalMenuViews} · CATEGORY OPENS: *${analytics.totalCategoryOpens}* (OPT-IN)`, `COMMAND EXECUTIONS: *${analytics.totalCommandUses}* (OPT-IN USERS)`] : []),
    `Prefix: *${prefixLabel}* · Mode: *${String(config.mode || 'public').toUpperCase()}*`,
    '',
    `LUMÓRA: *Aromatherapy Candle Lavender 85g · Rp39.900*`,
    `Katalog: ${CATALOG_URL}`,
    `Official: ${OFFICIAL_URL}`,
    '',
    ...(menuConfig.showRecommendations !== false ? [recommendations.length ? `*REKOMENDASI DINAMIS*\n${recommendations.slice(0, 3).map((item, index) => `${index + 1}. .${item.name} — ${item.description || item.category}`).join('\n')}` : (analytics.userEnabled ? '*REKOMENDASI*\nData belum cukup; gunakan command dari kategori untuk memperkaya rekomendasi.' : '*REKOMENDASI*\nOpsional: ketik .menu privacy on untuk mengaktifkan rekomendasi personal.')] : []),
    '',
    'Pilih kategori pada tombol di bawah. Website Builder bertanda EXCLUSIVE dan Games bertanda TRENDING.',
    ...(menuConfig.showQuickLinks !== false ? [`Akses cepat: ${quickLinks.join(' · ') || 'Pilih kategori dari tombol di bawah.'}`] : []),
    `Tampilan: ${profileState.source.toUpperCase()} · Policy #${profileState.policyRevision}`,
    decorate('Rekomendasi memakai statistik command pseudonim lokal; tidak membaca isi pesan atau argumen.'),
    ...(menuConfig.bottomBorder !== false && separatorLine ? [separatorLine] : [])
  ].join('\n');

  const sent = await sendInteractiveMenu(sock, message, {
    title: decorate(menuConfig.customTitle || 'OCHA LIDYA · NEXORA CONTROL HUB'),
    subtitle: menuConfig.customSubtitle || 'OFFICIAL AI ASSISTANT · RAZZAQ VENTURES',
    body: summary,
    footer: menuConfig.customFooter || 'Meta Native Flow · Razzaq Ventures',
    actions: model.actions,
    buttons: model.buttons
  }, image);
  if (sent) return sent;

  const pageCount = getMenuPageCount(menuPlugins, renderConfig, Boolean(isOwner));
  const selected = Math.max(1, Math.min(pageCount, Math.floor(Number(page) || 1)));
  const body = `${summary}\n\n${buildMenuText({ plugins: menuPlugins, config: renderConfig, prefixes, masterEnabled: Boolean(isOwner), page: selected })}\n\nKatalog: ${CATALOG_URL}\nWebsite: ${OFFICIAL_URL}\nKategori: ${categoryLinks.join(' · ')}`;
  let payload = { text: body };
  if (image) payload = { image, caption: body };
  let sentFallback;
  try { sentFallback = await sock.sendMessage(message.chat, payload, { quoted: message }); }
  catch { sentFallback = await message.reply(body); }
  if (pageCount > 1 && sentFallback?.key?.id) {
    registerReplySession({
      chat: message.chat,
      messageId: sentFallback.key.id,
      sender: message.sender,
      kind: 'menu-pagination',
      choices: Array.from({ length: pageCount }, (_, index) => ({ key: String(index + 1), label: `Page ${index + 1}`, value: index + 1 })),
      helpText: `Balas pesan menu ini dengan nomor halaman 1–${pageCount}.`,
      ttlMs: 15 * 60_000,
      onSelect: async ({ sock: replySock, message: replyMessage, value }) => sendMenuPage(replySock, replyMessage, { page: value, isOwner })
    });
  }
  return sentFallback;
}

export const menuButtonTestHooks = Object.freeze({ sendInteractiveMenu, buildMenuButtonModel, visibleCommands, parseMenuArgs, safeRecommendations, personalMenuSections, personalMenuHelp, updatePersonalMenuSetting, handlePersonalMenuCommand });

export default {
  name: 'menu', aliases: ['help', 'commands'], category: 'general', usage: '[kategori|privacy|settings|profile|set|reset] [halaman|aksi]',
  fullButton: false,
  description: 'Command directory Native Flow bertingkat, personal menu studio, katalog, statistik, dan rekomendasi dinamis',
  async execute({ sock, m, args, isOwner }) {
    const prefix = getPrefixes()[0] || '';
    if (!isOwner && !(await isUserRegistered(m.senderPn || m.sender).catch(() => false))) {
      return sendMenuPage(sock, m, { isOwner: false });
    }
    if (String(args[0] || '').toLowerCase() === 'privacy') return handleMenuPrivacy(m, args, prefix);
    const owner = Boolean(isOwner || m.isOwner);
    const first = String(args[0] || '').toLowerCase();
    if (['settings', 'customize', 'edit', 'set', 'reset', 'profile', 'status'].includes(first)) return handlePersonalMenuCommand(sock, m, args, getConfig().menu || {}, owner);
    const parsed = parseMenuArgs(args);
    return sendMenuPage(sock, m, { ...parsed, isOwner: owner });
  }
};
