import test from 'node:test';
import assert from 'node:assert/strict';

test('broadcast remains registered but fails closed until explicit recipient opt-in is available', async () => {
  const { default: plugin } = await import('../src/plugins/general/broadcast.js');
  let sent = 0;
  let replyText = '';
  assert.equal(plugin.name, 'broadcast');
  assert.deepEqual(plugin.aliases, ['bc']);
  assert.equal(plugin.privateOnly, true);
  assert.equal(plugin.premiumOnly, true);
  await plugin.execute({
    m: {
      reply: async text => {
        replyText = text;
      },
    },
    sock: {
      sendMessage: async () => {
        sent += 1;
      },
    },
  });
  assert.match(replyText, /opt-in/i);
  assert.equal(sent, 0);
});
