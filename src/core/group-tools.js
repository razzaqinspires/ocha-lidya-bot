import { getRecord, putRecord } from './repository.js';
import { getGroupMetadata } from './group-metadata.js';
import { renderGroupCard } from './group-card-renderer.js';

const validGroup = jid => typeof jid === 'string' && /^\d{5,30}(?:-\d{1,25})?@g\.us$/.test(jid);
const nowIso = () => new Date().toISOString();

function participantJid(item, meta) {
  const raw = typeof item === 'string' ? item : (item?.phoneNumber || item?.phone_number || item?.pn || item?.participantPn || item?.id);
  const jid = String(raw || '').replace(/:\d+(?=@)/, '');
  if (/^\d{8,15}@s\.whatsapp\.net$/.test(jid)) return jid;
  const cached = (meta?.participants || []).find(participant => [participant?.id, participant?.lid].filter(Boolean).some(value => String(value).replace(/:\d+(?=@)/, '') === jid));
  const pn = String(cached?.phoneNumber || '').replace(/:\d+(?=@)/, '');
  return /^\d{8,15}@s\.whatsapp\.net$/.test(pn) ? pn : '';
}
function participantName(item, jid) {
  return String(item?.notify || item?.name || item?.pushName || item?.verifiedName || (jid ? jid.split('@')[0] : 'Anggota')).slice(0, 80);
}
async function avatarFor(sock, jid) {
  if (!jid || typeof sock?.profilePictureUrl !== 'function') return null;
  try { return await sock.profilePictureUrl(jid, 'image'); } catch { return null; }
}

export async function getGroupTools(groupJid) {
  if (!validGroup(groupJid)) return { welcome: { enabled: false, text: '', cardEnabled: true }, leave: { enabled: false, text: '', cardEnabled: true }, rules: '' };
  const stored = await getRecord('group.tools', groupJid) || {};
  return {
    welcome: { enabled: stored.welcome?.enabled === true, text: String(stored.welcome?.text || ''), cardEnabled: stored.welcome?.cardEnabled !== false },
    leave: { enabled: stored.leave?.enabled === true, text: String(stored.leave?.text || ''), cardEnabled: stored.leave?.cardEnabled !== false },
    rules: String(stored.rules || '')
  };
}

async function persistGroupTools(groupJid, next, actor, reason) {
  await putRecord('group.tools', groupJid, { ...next, updatedAt: nowIso(), updatedBy: actor }, { actor, reason });
  return next;
}

export async function updateGroupWelcome(groupJid, enabled, text = '', actor = '') {
  if (!validGroup(groupJid)) throw new Error('ID grup tidak valid.');
  const welcomeText = String(text || '').trim();
  if (welcomeText.length > 500) throw new Error('Pesan sambutan maksimal 500 karakter.');
  const current = await getGroupTools(groupJid);
  return persistGroupTools(groupJid, { ...current, welcome: { ...current.welcome, enabled: Boolean(enabled), text: welcomeText } }, actor, `group welcome ${enabled ? 'enabled' : 'disabled'}`);
}

export async function updateGroupLeave(groupJid, enabled, text = '', actor = '') {
  if (!validGroup(groupJid)) throw new Error('ID grup tidak valid.');
  const leaveText = String(text || '').trim();
  if (leaveText.length > 500) throw new Error('Pesan perpisahan maksimal 500 karakter.');
  const current = await getGroupTools(groupJid);
  return persistGroupTools(groupJid, { ...current, leave: { ...current.leave, enabled: Boolean(enabled), text: leaveText } }, actor, `group leave ${enabled ? 'enabled' : 'disabled'}`);
}

export async function updateGroupCardSetting(groupJid, mode, enabled, actor = '') {
  if (!validGroup(groupJid) || !['welcome', 'leave'].includes(mode)) throw new Error('Pengaturan kartu grup tidak valid.');
  const current = await getGroupTools(groupJid);
  const next = { ...current, [mode]: { ...current[mode], cardEnabled: Boolean(enabled) } };
  return persistGroupTools(groupJid, next, actor, `group ${mode} card ${enabled ? 'enabled' : 'disabled'}`);
}

export async function updateGroupRules(groupJid, rules, actor = '') {
  if (!validGroup(groupJid)) throw new Error('ID grup tidak valid.');
  const text = String(rules || '').trim();
  if (text.length > 1500) throw new Error('Aturan grup maksimal 1.500 karakter.');
  const current = await getGroupTools(groupJid);
  return persistGroupTools(groupJid, { ...current, rules: text }, actor, text ? 'group rules updated' : 'group rules cleared');
}

async function handleMembershipNotice(sock, groupJid, participants, mode) {
  if (!['welcome', 'leave'].includes(mode) || !validGroup(groupJid) || !Array.isArray(participants) || !participants.length) return { sent: false, reason: 'invalid-event' };
  const settings = await getGroupTools(groupJid);
  const eventSettings = settings[mode];
  if (!eventSettings.enabled) return { sent: false, reason: 'disabled' };
  const meta = getGroupMetadata(groupJid);
  const memberCount = Number(meta?.participants?.length || 0);
  let sent = 0;
  for (const item of participants.slice(0, 25)) {
    const jid = participantJid(item, meta);
    const name = participantName(item, jid);
    const mentions = jid ? [jid] : [];
    const captionText = mode === 'welcome'
      ? `Selamat datang ${jid ? `@${jid.split('@')[0]}` : name} di ${meta?.subject || 'grup ini'}!\n\n${eventSettings.text || 'Silakan baca aturan grup dan jaga suasana tetap nyaman.'}${settings.rules ? '\n\nKetik .gadmin aturan untuk membaca aturan grup.' : ''}`
      : `Sampai jumpa ${jid ? `@${jid.split('@')[0]}` : name}.\n\n${eventSettings.text || 'Terima kasih telah menjadi bagian dari komunitas ini.'}`;
    let image = null;
    if (eventSettings.cardEnabled) {
      image = await renderGroupCard({
        mode, memberName: name,
        subtitle: String(meta?.subject || 'Ocha Lidya AI').slice(0, 48),
        metadata: mode === 'welcome' ? `Anggota #${memberCount || '—'} · ${new Date().toLocaleDateString('id-ID')}` : `Komunitas Ocha Lidya · ${new Date().toLocaleDateString('id-ID')}`,
        avatarSource: await avatarFor(sock, jid)
      });
    }
    if (image) await sock.sendMessage(groupJid, { image, caption: captionText, ...(mentions.length ? { mentions } : {}) });
    else await sock.sendMessage(groupJid, { text: captionText, ...(mentions.length ? { mentions } : {}) });
    sent += 1;
  }
  return { sent: sent > 0, count: sent, mode, renderer: eventSettings.cardEnabled ? 'card-or-text-fallback' : 'text' };
}

export async function handleGroupWelcome(sock, groupJid, participants = [], action = '') {
  if (action !== 'add') return { sent: false, reason: 'not-a-join-event' };
  return handleMembershipNotice(sock, groupJid, participants, 'welcome');
}

export async function handleGroupLeave(sock, groupJid, participants = [], action = '') {
  if (!['remove', 'leave'].includes(action)) return { sent: false, reason: 'not-a-leave-event' };
  return handleMembershipNotice(sock, groupJid, participants, 'leave');
}
