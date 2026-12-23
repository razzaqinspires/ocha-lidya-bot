import { getConfig } from './config.js';
import { isVerifiedOwnerMessage } from './identity.js';
import { evaluateBotAccessMode } from './bot-access-policy.js';

/** Verify the bot-wide mode independently from each command's own permissions. */
export function authorizeBotAccess(message, config = getConfig()) {
  const owner = isVerifiedOwnerMessage(message, config.bot.owner);
  return evaluateBotAccessMode(config.mode, owner, {
    botPrincipal: message?.isBotPrincipal === true,
    fromMe: message?.fromMe === true
  });
}

export function authorize(message, command = {}) {
  const config = getConfig();
  const access = authorizeBotAccess(message, config);
  // Keep the more specific Owner-only explanation for Owner plugins in PUBLIC mode.
  if (command.ownerOnly && !access.owner) return { ok: false, reason: 'owner', owner: false, mode: access.mode };
  if (!access.ok) return access;
  if (command.groupOnly && !message.isGroup) return { ok: false, reason: 'group', owner: access.owner, mode: access.mode };
  if (command.privateOnly && message.isGroup) return { ok: false, reason: 'private', owner: access.owner, mode: access.mode };
  return { ok: true, owner: access.owner, mode: access.mode };
}
