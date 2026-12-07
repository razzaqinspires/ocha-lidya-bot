export const DEFAULT_AUTO_HANDOFF_STABLE_MS = 90_000;
export const DEFAULT_MAX_AUTO_HANDOFF_FILES = 12;

/**
 * Source replacement must never tear down WhatsApp while pairing/reconnecting.
 * Large deployment/update batches are manual-only so a bulk sync cannot
 * repeatedly spawn replacement processes while auth is unstable.
 */
export function evaluateAutomaticRuntimeHandoff({
  connectionState,
  authenticated,
  connectedForMs = 0,
  fileCount = 0,
  authRecoveryInProgress = false,
  stableWindowMs = DEFAULT_AUTO_HANDOFF_STABLE_MS,
  maxFiles = DEFAULT_MAX_AUTO_HANDOFF_FILES,
} = {}) {
  const count = Math.max(0, Number(fileCount) || 0);
  if (count > maxFiles) {
    return { allowed: false, mode: 'manual', reason: 'bulk_source_update', fileCount: count };
  }
  if (authRecoveryInProgress) {
    return { allowed: false, mode: 'defer', reason: 'auth_recovery_in_progress', fileCount: count };
  }
  if (connectionState !== 'open' || authenticated !== true) {
    return { allowed: false, mode: 'defer', reason: 'whatsapp_not_authenticated', fileCount: count };
  }
  const stableFor = Math.max(0, Number(connectedForMs) || 0);
  if (stableFor < stableWindowMs) {
    return {
      allowed: false,
      mode: 'defer',
      reason: 'connection_not_stable',
      retryAfterMs: stableWindowMs - stableFor,
      fileCount: count,
    };
  }
  return { allowed: true, mode: 'automatic', reason: 'authenticated_and_stable', fileCount: count };
}
