import test from 'node:test';
import assert from 'node:assert/strict';
import { AIInboundTurnGuard } from '../src/ai/turn-guard.js';

test('duplicate inbound text with different WhatsApp IDs is suppressed during the guard window', () => {
  let now = 1_000;
  const guard = new AIInboundTurnGuard({ ttlMs: 30_000, now: () => now });
  const first = { chat: 'chat@s.whatsapp.net', sender: 'user@s.whatsapp.net', body: 'Tolong periksa ini', id: 'one' };
  assert.equal(guard.inspect(first).allowed, true);
  now += 5_000;
  assert.equal(guard.inspect({ ...first, id: 'two' }).allowed, false);
});

test('same text from another sender or with a different quoted parent remains a new turn', () => {
  const guard = new AIInboundTurnGuard();
  const first = {
    chat: 'chat@g.us',
    sender: 'one@s.whatsapp.net',
    body: 'Jelaskan ini',
    quoted: { key: { id: 'quote-1' } },
  };
  assert.equal(guard.inspect(first).allowed, true);
  assert.equal(guard.inspect({ ...first, sender: 'two@s.whatsapp.net' }).allowed, true);
  assert.equal(guard.inspect({ ...first, quoted: { key: { id: 'quote-2' } } }).allowed, true);
});

test('duplicate guard expires entries and accepts the same user turn later', () => {
  let now = 1_000;
  const guard = new AIInboundTurnGuard({ ttlMs: 2_000, now: () => now });
  const message = { chat: 'chat@s.whatsapp.net', sender: 'user@s.whatsapp.net', body: 'Jelaskan ini' };
  assert.equal(guard.inspect(message).allowed, true);
  now += 2_500;
  assert.equal(guard.inspect(message).allowed, true);
});
