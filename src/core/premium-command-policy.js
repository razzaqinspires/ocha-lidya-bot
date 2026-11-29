import { getPremiumStatus, consumePremiumTokens, refundPremiumTokens } from '../ai/user-profiles.js';

export async function authorizePremiumCommand({ plugin, userId, isOwner = false } = {}) {
  if (isOwner) return { allowed: true, ownerBypass: true, cost: 0, status: null };
  const premiumOnly = plugin?.premiumOnly === true;
  const cost = Math.max(0, Math.min(100_000, Math.floor(Number(plugin?.premiumTokenCost) || 0)));
  if (!premiumOnly && cost === 0) return { allowed: true, ownerBypass: false, cost: 0, status: null };
  const status = await getPremiumStatus(userId);
  if (!status.active) return { allowed: false, reason: 'premium_required', cost: 0, status };
  if (cost > 0) {
    try {
      await consumePremiumTokens(userId, 'feature', cost);
    } catch (error) {
      return { allowed: false, reason: 'premium_tokens', cost: 0, status, error };
    }
  }
  return { allowed: true, ownerBypass: false, cost, status };
}

export async function refundPremiumCommandCost(userId, cost, reason = 'premium command failed') {
  const amount = Math.max(0, Math.min(100_000, Math.floor(Number(cost) || 0)));
  if (!userId || !amount) return { refunded: 0 };
  const result = await refundPremiumTokens(userId, 'feature', amount, reason);
  return { refunded: amount, remaining: result.remaining };
}
