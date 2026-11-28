import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NUMBERED_TESTS,
  buildMessageTestMenuModel,
  sendMessageTestMenu,
} from '../src/plugins/owner/message-test-catalog.js';

test('Message Test Lab catalog contains all 16 numbered payload suites in the supplied order', () => {
  assert.equal(NUMBERED_TESTS.length, 16);
  const page2 = buildMessageTestMenuModel(2);
  assert.ok(page2.rows.some(row => row.id === '.test select all'));
  assert.ok(page2.rows.some(row => row.id === '.test page 1'));
  assert.equal(page2.rows.length, 10, 'second page must remain within the Native Flow row limit');
  assert.deepEqual(
    NUMBERED_TESTS.map(item => item.number),
    Array.from({ length: 16 }, (_, index) => index + 1),
  );
  assert.match(NUMBERED_TESTS[0].title, /Legacy buttonsMessage/i);
  assert.match(NUMBERED_TESTS[7].title, /Native Flow Core/i);
  assert.match(NUMBERED_TESTS[13].title, /Carousel/i);
  assert.match(NUMBERED_TESTS[15].title, /AIRich/i);
});

test('Message Test Lab menu fails closed to numbered text fallback when private Native Flow is unavailable', async () => {
  const replies = [];
  const sock = {
    buttonBuilder: () => ({
      send: async () => {
        throw new Error('must not be used in public mode');
      },
    }),
  };
  const m = {
    chat: '6283193905842@s.whatsapp.net',
    key: { id: 'owner-command' },
    reply: async text => {
      replies.push(text);
      return { key: { id: `fallback-${replies.length}` } };
    },
  };
  await sendMessageTestMenu(sock, m, 1);
  await sendMessageTestMenu(sock, m, 2);
  assert.equal(replies.length, 2);
  assert.match(replies[0], /\.test select 1/);
  assert.match(replies[1], /\.test select 9/);
  assert.match(replies[1], /\.test select all/);
  assert.match(replies[0], /\.test nativeflow/);
});
