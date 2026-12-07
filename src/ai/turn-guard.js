const DEFAULT_TTL_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 5_000;

function normalizeText(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('id-ID')
    .replace(/@[0-9]{5,20}/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 1200);
}

/** In-memory duplicate guard for repeated user turns, independent of WhatsApp message IDs. */
export class AIInboundTurnGuard {
  constructor({ ttlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES, now = Date.now } = {}) {
    this.ttlMs = Math.max(1_000, Math.min(5 * 60_000, Number(ttlMs) || DEFAULT_TTL_MS));
    this.maxEntries = Math.max(100, Math.min(20_000, Number(maxEntries) || DEFAULT_MAX_ENTRIES));
    this.now = now;
    this.seen = new Map();
  }

  inspect(message) {
    const body = normalizeText(message?.body);
    const chat = String(message?.chat || message?.key?.remoteJid || '');
    const sender = String(message?.sender || message?.key?.participant || chat);
    const quotedId = String(message?.quoted?.key?.id || message?.quoted?.id || '');
    if (!chat || !sender || (!body && !quotedId)) return { allowed: true, reason: 'no_stable_fingerprint' };
    const fingerprint = `${chat}\u001f${sender}\u001f${quotedId}\u001f${body}`;
    const now = this.now();
    for (const [key, timestamp] of this.seen) {
      if (now - timestamp > this.ttlMs) this.seen.delete(key);
      else break;
    }
    const previous = this.seen.get(fingerprint);
    if (previous && now - previous <= this.ttlMs)
      return { allowed: false, reason: 'duplicate_content', ageMs: now - previous };
    this.seen.set(fingerprint, now);
    while (this.seen.size > this.maxEntries) this.seen.delete(this.seen.keys().next().value);
    return { allowed: true, reason: 'new_turn' };
  }
}

export const AI_INBOUND_TURN_GUARD_DEFAULTS = Object.freeze({ ttlMs: DEFAULT_TTL_MS, maxEntries: DEFAULT_MAX_ENTRIES });
