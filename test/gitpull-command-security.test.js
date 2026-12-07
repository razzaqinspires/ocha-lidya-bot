import test from 'node:test';
import assert from 'node:assert/strict';
import plugin from '../src/plugins/owner/gitpull.js';
import { isVerifiedOwnerMessage } from '../src/core/identity.js';

const ownerNumber = '6283193905842';

test('gitpull command is hidden, owner-only and private-chat-only', () => {
  assert.equal(plugin.name, 'gitpull');
  assert.deepEqual(plugin.aliases, ['gitupdate']);
  assert.equal(plugin.ownerOnly, true);
  assert.equal(plugin.privateOnly, true);
  assert.equal(plugin.menu, false);
  assert.equal(isVerifiedOwnerMessage({ sender: `${ownerNumber}@s.whatsapp.net`, fromMe: false }, ownerNumber), true);
  assert.equal(isVerifiedOwnerMessage({ sender: '6281234567890@s.whatsapp.net', fromMe: false }, ownerNumber), false);
});

test('gitpull command never accepts arbitrary operation names', async () => {
  let reply = '';
  await plugin.execute({
    m: {
      reply: async value => {
        reply = value;
      },
    },
    args: ['push'],
  });
  assert.match(reply, /Gunakan `\.gitpull`/);
});
