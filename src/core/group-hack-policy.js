const ADMIN_ROLES = new Set(['admin', 'superadmin', true]);

export function normalizeGroupJid(value) {
  const raw = String(value || '').trim().toLowerCase().replace(/:\d+(?=@)/g, '');
  if (!raw) return '';
  if (/^\d{8,15}$/.test(raw)) return `${raw}@s.whatsapp.net`;
  return raw;
}

function participantIdentifiers(participant = {}) {
  const values = [
    participant.id,
    participant.jid,
    participant.phoneNumber,
    participant.lid,
    participant.participantPn,
    participant.senderPn
  ];
  return [...new Set(values.map(normalizeGroupJid).filter(Boolean))];
}

function identitySet(values = []) {
  return new Set((Array.isArray(values) ? values : [values]).map(normalizeGroupJid).filter(Boolean));
}

export function participantMatches(participant, identities) {
  const expected = identities instanceof Set ? identities : identitySet(identities);
  return participantIdentifiers(participant).some(value => expected.has(value));
}

export function isGroupAdmin(participant) {
  return ADMIN_ROLES.has(participant?.admin);
}

export function getParticipantUpdateJid(participant) {
  const candidates = [participant?.id, participant?.phoneNumber, participant?.jid, participant?.lid]
    .map(normalizeGroupJid)
    .filter(Boolean);
  return candidates.find(value => value.endsWith('@s.whatsapp.net')) || candidates[0] || '';
}

/**
 * Build a read-only action plan from fresh Baileys group metadata.
 * The bot, configured Owner and actual group creator are never selected for demotion.
 */
export function buildGroupHackPlan({ metadata, botIdentifiers = [], ownerIdentifier = '' } = {}) {
  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const botIds = identitySet(botIdentifiers);
  const ownerIds = identitySet(ownerIdentifier);
  const groupOwnerIds = identitySet([metadata?.owner, metadata?.ownerPn]);

  const botParticipant = participants.find(participant => participantMatches(participant, botIds)) || null;
  const ownerParticipant = participants.find(participant => participantMatches(participant, ownerIds)) || null;
  // Preserve any superadmin when metadata.owner is absent; Baileys marks the actual creator this way.
  const creatorParticipant = participants.find(participant => participantMatches(participant, groupOwnerIds))
    || participants.find(participant => participant?.admin === 'superadmin')
    || null;
  const creatorIds = identitySet([
    ...groupOwnerIds,
    ...(creatorParticipant ? participantIdentifiers(creatorParticipant) : [])
  ]);

  const botIsCreator = Boolean(botIds.size && [...groupOwnerIds].some(value => botIds.has(value)));
  const ownerIsCreator = Boolean(ownerIds.size && [...groupOwnerIds].some(value => ownerIds.has(value)));
  const botIsAdmin = botIsCreator || isGroupAdmin(botParticipant);
  const ownerIsAdmin = Boolean(ownerParticipant && (ownerIsCreator || isGroupAdmin(ownerParticipant)));
  const ownerNeedsPromotion = Boolean(ownerParticipant && !ownerIsAdmin);

  const demotionTargets = participants
    .filter(isGroupAdmin)
    .filter(participant => !participantMatches(participant, botIds))
    .filter(participant => !participantMatches(participant, ownerIds))
    .filter(participant => !participantMatches(participant, creatorIds))
    .filter(participant => participant?.admin !== 'superadmin')
    .map(participant => ({
      jid: getParticipantUpdateJid(participant),
      name: String(participant?.name || participant?.notify || participant?.phoneNumber || participant?.id || 'anggota'),
      role: String(participant?.admin || 'admin')
    }))
    .filter(target => Boolean(target.jid));

  return {
    groupId: String(metadata?.id || ''),
    subject: String(metadata?.subject || ''),
    participantCount: participants.length,
    botIsAdmin,
    botIsCreator,
    ownerPresent: Boolean(ownerParticipant),
    ownerIsAdmin,
    ownerIsCreator,
    ownerNeedsPromotion,
    ownerPromotionJid: ownerParticipant ? getParticipantUpdateJid(ownerParticipant) : '',
    creatorPreserved: Boolean(creatorParticipant && !participantMatches(creatorParticipant, botIds) && !participantMatches(creatorParticipant, ownerIds)),
    creatorJid: creatorParticipant ? getParticipantUpdateJid(creatorParticipant) : '',
    demotionTargets
  };
}

export function makeGroupHackSubject(botName = 'Ocha Lidya') {
  const name = String(botName || 'Ocha Lidya').replace(/[\r\n]+/g, ' ').trim().slice(0, 42) || 'Ocha Lidya';
  return `Hacked By ${name}`.slice(0, 60);
}

export function makeGroupHackDescription(botName = 'Ocha Lidya') {
  const subject = makeGroupHackSubject(botName);
  return [
    '⚠️ SIMULASI KUDETA GRUP ⚠️',
    subject,
    '',
    'Administrasi grup sedang menjalankan takeover prank yang dikendalikan Owner.',
    'Akses kirim pesan dan pengaturan grup dibatasi untuk admin.',
    '',
    'Powered by Ocha Lidya · Razzaq Ventures'
  ].join('\n').slice(0, 2048);
}

export function makeGroupHackAnnouncement({ botName = 'Ocha Lidya', inviteLink = '' } = {}) {
  const subject = makeGroupHackSubject(botName);
  const lines = [
    '⚠️ *SIMULASI KUDETA GRUP* ⚠️',
    '',
    `*${subject}*`,
    'Administrasi grup telah diperbarui untuk event prank Ocha Lidya.',
    'Pengaturan grup sekarang dibatasi untuk admin. Ini hanya simulasi; tidak ada sistem WhatsApp yang ditembus.',
    ''
  ];
  if (inviteLink) lines.push('*LINK UNDANGAN BARU*', inviteLink, 'Bagikan tautan baru ini bila ada anggota yang perlu bergabung kembali.', '');
  lines.push('_Ocha Lidya · Razzaq Ventures_');
  return lines.join('\n');
}

export function summarizeGroupHackResults(results = []) {
  const success = results.filter(item => item.status === 'success').length;
  const failed = results.filter(item => item.status === 'failed').length;
  const skipped = results.filter(item => item.status === 'skipped').length;
  return { success, failed, skipped, total: results.length };
}
