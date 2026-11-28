import test from 'node:test';
import assert from 'node:assert/strict';
import { menuButtonTestHooks } from '../src/plugins/general/menu.js';

test('menu refuses to label public compatibility text as a working native-flow button', async () => {
  const calls = { sent: false };
  const sock = {
    buttonBuilder: () => ({
      send: async () => {
        calls.sent = true;
      },
    }),
    sendInteractive: async () => {
      throw new Error('must not call the public text serializer as native flow');
    },
  };
  const quoted = { chat: '628111111111@s.whatsapp.net', key: { id: 'quoted-menu' } };
  const options = {
    title: 'OCHA MENU',
    subtitle: 'NEXORA',
    body: 'Choose category',
    footer: 'Footer',
    buttons: [
      {
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: 'Select category',
          sections: [
            { title: 'Commands', rows: [{ id: '.menu general 1', title: 'General', description: 'Open general' }] },
          ],
        }),
      },
    ],
  };
  const result = await menuButtonTestHooks.sendInteractiveMenu(sock, quoted, options);
  assert.equal(result, null);
  assert.equal(calls.sent, false);
});
