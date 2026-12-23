export const WHATSAPP_WEB_VERSION_SOURCE = 'whatsapp-web-sw';
export const WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS = 2;

export function normalizeLatestWhatsAppWebVersion(result) {
  const version = Array.isArray(result?.version) ? result.version.map(Number) : null;
  const validVersion = version?.length === 3
    && version.every(value => Number.isSafeInteger(value) && value > 0);

  if (result?.isLatest !== true || !validVersion) {
    return {
      version: null,
      source: null,
      reason: result?.isLatest === true ? 'invalid_version_shape' : 'latest_revision_not_verified'
    };
  }

  return {
    version,
    source: WHATSAPP_WEB_VERSION_SOURCE,
    reason: null
  };
}

/**
 * A new phone-number pairing must use an explicitly verified live WhatsApp Web
 * revision. The bundled Baileys default can lag behind the server's accepted
 * device-registration revision. Existing registered sessions and QR mode are
 * not blocked by this policy.
 */
export function requiresVerifiedLiveVersionBeforePairing({ authMode, registered } = {}) {
  return authMode === 'pairing' && registered !== true;
}

export function formatWhatsAppWebVersion(version) {
  return Array.isArray(version) && version.length === 3
    ? version.join('.')
    : null;
}

export function shouldRecoverWhatsAppWebVersionAfter405({
  statusCode,
  attempts = 0,
  maxAttempts = WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
  currentVersion = null,
  currentSource = null,
  candidateVersion = null,
  candidateSource = null
} = {}) {
  if (Number(statusCode) !== 405) return false;
  if (!Number.isSafeInteger(Number(attempts)) || Number(attempts) < 0) return false;
  if (!Number.isSafeInteger(Number(maxAttempts)) || Number(maxAttempts) < 1) return false;
  if (Number(attempts) >= Number(maxAttempts)) return false;
  if (!Array.isArray(candidateVersion) || candidateVersion.length !== 3
    || !candidateVersion.every(value => Number.isSafeInteger(Number(value)) && Number(value) > 0)) return false;
  if (candidateSource !== WHATSAPP_WEB_VERSION_SOURCE) return false;

  const currentIsVerifiedLiveVersion = currentSource === WHATSAPP_WEB_VERSION_SOURCE
    && Array.isArray(currentVersion)
    && currentVersion.length === 3
    && currentVersion.every(value => Number.isSafeInteger(Number(value)) && Number(value) > 0);
  if (currentIsVerifiedLiveVersion
    && currentVersion.map(Number).every((value, index) => value === Number(candidateVersion[index]))) return false;

  return true;
}
