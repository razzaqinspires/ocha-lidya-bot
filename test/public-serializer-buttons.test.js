import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSerializerTestHooks } from '../src/private-runtime/public-serializer.js';

test('public compatibility ButtonBuilder supports mixed CTA and multi-section selection as text fallback', async () => {
  const sent = [];
  const sock = {
    sendMessage: async (jid, content, options) => {
      sent.push({ jid, content, options });
      return { key: { id: 'text-fallback' } };
    },
  };
  const builder = new publicSerializerTestHooks.TextButtonBuilder(sock)
    .setTitle('Ocha menu')
    .setSubtitle('Nexora')
    .setBody('Command directory')
    .setFooter('Razzaq Ventures')
    .addReply('Order', '.order_lumora')
    .addUrl('Catalog', 'https://wa.me/c/6283193905842')
    .addUrl('Website', 'https://razzaq-ventures-platform.vercel.app/')
    .addSelection('Categories')
    .makeSection('Directory', 'POPULAR')
    .makeRow('TRENDING', 'Games', 'Games commands', '.menu games 1')
    .makeSection('Featured', 'EXCLUSIVE')
    .makeRow('EXCLUSIVE', 'Website Builder', 'Build websites', '.website');
  await builder.send('6281000000000@s.whatsapp.net');
  assert.equal(sent.length, 1);
  assert.match(sent[0].content.text, /Order.*\.order_lumora/);
  assert.match(sent[0].content.text, /Catalog: https:\/\/wa\.me\/c\/6283193905842/);
  assert.match(sent[0].content.text, /Website: https:\/\/razzaq-ventures-platform\.vercel\.app/);
  assert.match(sent[0].content.text, /Games/);
  assert.match(sent[0].content.text, /Website Builder/);
  assert.match(sent[0].content.text, /Mode publik: tombol interaktif tidak tersedia/);
});
