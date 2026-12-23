/**
 * Bot-wide access policy. Owner identity comes from verified WhatsApp sender
 * metadata. The bot principal is assigned only by the inbound adapter after
 * checking a manually-authored, private self-chat message and serializer send
 * provenance. Never infer either identity from message text or user claims.
 */
export const BOT_SELF_CONTROL_TOKEN = '_<m.s>';

function normalizeJid(value) {
  return String(value || '').replace(/:\d+(?=@)/g, '').trim().toLowerCase();
}

export function isBotPrincipalMessage(message, isBotSentMessage = false) {
  if (!message || message.fromMe !== true) return false;
  if (message.isGroup === true || message.isBaileys !== false || isBotSentMessage === true) return false;
  const chat = normalizeJid(message.chat);
  const sender = normalizeJid(message.sender || message.senderPn);
  return Boolean(chat && sender && chat === sender);
}

export function isBotSelfControlTokenText(body) {
  return String(body || '').trim() === BOT_SELF_CONTROL_TOKEN;
}

export function isBotSelfControlMessage(message) {
  return message?.isBotPrincipal === true
    && message?.fromMe === true
    && message?.isGroup !== true
    && isBotSelfControlTokenText(message?.body);
}

export function evaluateBotAccessMode(mode, ownerVerified, options = {}) {
  const owner = ownerVerified === true;
  const botPrincipal = options?.botPrincipal === true;
  const fromMe = options?.fromMe === true;

  if (mode !== 'self' && mode !== 'public') {
    return { ok: owner, reason: owner ? 'invalid_mode_owner_recovery' : 'invalid_mode', mode: null, owner, botPrincipal: false };
  }

  if (mode === 'public' && fromMe) {
    return { ok: false, reason: 'bot_disabled_public', mode, owner, botPrincipal: false };
  }

  if (mode === 'self' && !owner && !botPrincipal) {
    return { ok: false, reason: 'self', mode, owner, botPrincipal: false };
  }

  return { ok: true, reason: null, mode, owner, botPrincipal: mode === 'self' && botPrincipal };
}
