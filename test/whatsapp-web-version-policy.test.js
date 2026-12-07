import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS,
  WHATSAPP_WEB_VERSION_SOURCE,
  formatWhatsAppWebVersion,
  normalizeLatestWhatsAppWebVersion,
  shouldRecoverWhatsAppWebVersionAfter405,
} from '../src/core/whatsapp-web-version-policy.js';

const liveVersion = [2, 3000, 1056658690];

test('accepts only an explicitly latest three-part WhatsApp Web revision', () => {
  assert.deepEqual(normalizeLatestWhatsAppWebVersion({ version: liveVersion, isLatest: true }), {
    version: liveVersion,
    source: WHATSAPP_WEB_VERSION_SOURCE,
    reason: null,
  });
  assert.equal(normalizeLatestWhatsAppWebVersion({ version: liveVersion, isLatest: false }).version, null);
  assert.equal(
    normalizeLatestWhatsAppWebVersion({ version: [2, 3000], isLatest: true }).reason,
    'invalid_version_shape',
  );
  assert.equal(normalizeLatestWhatsAppWebVersion({ version: [2, 3000, -1], isLatest: true }).version, null);
  assert.equal(normalizeLatestWhatsAppWebVersion({ version: [2, 3000, 'not-a-number'], isLatest: true }).version, null);
});

test('formats only valid version arrays as dotted revisions', () => {
  assert.equal(formatWhatsAppWebVersion(liveVersion), '2.3000.1056658690');
  assert.equal(formatWhatsAppWebVersion(null), null);
  assert.equal(formatWhatsAppWebVersion([2, 3000]), null);
});

test('405 recovery is limited to a verified live revision and a bounded attempt budget', () => {
  assert.equal(WHATSAPP_WEB_VERSION_RECOVERY_MAX_ATTEMPTS, 2);
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: 0,
      currentSource: 'baileys-package-default',
      candidateVersion: liveVersion,
      candidateSource: WHATSAPP_WEB_VERSION_SOURCE,
    }),
    true,
  );
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 408,
      attempts: 0,
      candidateVersion: liveVersion,
      candidateSource: WHATSAPP_WEB_VERSION_SOURCE,
    }),
    false,
  );
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: 2,
      candidateVersion: liveVersion,
      candidateSource: WHATSAPP_WEB_VERSION_SOURCE,
    }),
    false,
  );
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: 0,
      candidateVersion: liveVersion,
      candidateSource: 'baileys-package-default',
    }),
    false,
  );
});

test('does not retry a 405 when the same verified live revision is rejected again', () => {
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: 1,
      currentVersion: liveVersion,
      currentSource: WHATSAPP_WEB_VERSION_SOURCE,
      candidateVersion: [...liveVersion],
      candidateSource: WHATSAPP_WEB_VERSION_SOURCE,
    }),
    false,
  );
  assert.equal(
    shouldRecoverWhatsAppWebVersionAfter405({
      statusCode: 405,
      attempts: 1,
      currentVersion: liveVersion,
      currentSource: WHATSAPP_WEB_VERSION_SOURCE,
      candidateVersion: [2, 3000, 1056658691],
      candidateSource: WHATSAPP_WEB_VERSION_SOURCE,
    }),
    true,
  );
});
