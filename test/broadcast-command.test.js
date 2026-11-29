import test from 'node:test';
import assert from 'node:assert/strict';
import { broadcastTestHooks } from '../src/plugins/general/broadcast.js';

const user = '6281234567890@s.whatsapp.net';

test('broadcast targets only groups where the requester is a verified admin participant', () => {
  const metadata = {
    participants: [
      { id: user, admin: 'admin' },
      { id: '6281111111111@s.whatsapp.net', admin: null },
    ],
  };
  assert.equal(broadcastTestHooks.isAdminForGroup(metadata, user), true);
  assert.equal(broadcastTestHooks.isAdminForGroup(metadata, '6289999999999@s.whatsapp.net'), false);
});

test('broadcast admin check does not trust non-admin participants or group ids as user identities', () => {
  const metadata = {
    participants: [
      { id: user, admin: null },
      { id: '6281111111111@s.whatsapp.net', admin: 'superadmin' },
    ],
  };
  assert.equal(broadcastTestHooks.isAdminForGroup(metadata, user), false);
  assert.equal(broadcastTestHooks.isAdminForGroup(metadata, '120363000000000000@g.us'), false);
});

test('broadcast plugin is both private-chat-only and Premium-only at the shared execution gate', async () => {
  const { default: plugin } = await import('../src/plugins/general/broadcast.js');
  assert.equal(plugin.privateOnly, true);
  assert.equal(plugin.premiumOnly, true);
  assert.equal(plugin.name, 'broadcast');
});
