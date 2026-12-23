import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BOT_SELF_CONTROL_TOKEN,
  evaluateBotAccessMode,
  isBotPrincipalMessage,
  isBotSelfControlMessage,
  isBotSelfControlTokenText
} from '../src/core/bot-access-policy.js';

const root = path.resolve(import.meta.dirname, '..');

const owner = evaluateBotAccessMode('self', true);
test('SELF admits the verified Owner and a separately marked bot-self principal only', () => {
  assert.equal(owner.ok, true);
  assert.equal(evaluateBotAccessMode('self', false).ok, false);
  assert.equal(evaluateBotAccessMode('self', false, { botPrincipal: true, fromMe: true }).ok, true);
  assert.equal(evaluateBotAccessMode('self', false, { fromMe: true }).ok, false);
});

test('PUBLIC allows external senders but denies every fromMe message to prevent loops', () => {
  assert.equal(evaluateBotAccessMode('public', true).ok, true);
  assert.equal(evaluateBotAccessMode('public', false).ok, true);
  assert.equal(evaluateBotAccessMode('public', false).owner, false);
  assert.equal(evaluateBotAccessMode('public', false, { fromMe: true, botPrincipal: true }).ok, false);
  assert.equal(evaluateBotAccessMode('public', false, { fromMe: true }).reason, 'bot_disabled_public');
});

test('bot principal requires a manual private self-chat and explicit serializer provenance', () => {
  const base = { fromMe: true, isGroup: false, isBaileys: false, chat: '6281234567890@s.whatsapp.net', sender: '6281234567890:4@s.whatsapp.net' };
  assert.equal(isBotPrincipalMessage(base, false), true);
  assert.equal(isBotPrincipalMessage({ ...base, isBaileys: true }, false), false);
  assert.equal(isBotPrincipalMessage(base, true), false);
  assert.equal(isBotPrincipalMessage({ ...base, isGroup: true }, false), false);
  assert.equal(isBotPrincipalMessage({ ...base, chat: '6289999999999@s.whatsapp.net' }, false), false);
  assert.equal(isBotPrincipalMessage({ ...base, isBaileys: undefined }, false), false, 'missing serializer provenance must fail closed');
});

test('prefixless token is exact and only recognized for the validated bot principal', () => {
  assert.equal(BOT_SELF_CONTROL_TOKEN, '_<m.s>');
  assert.equal(isBotSelfControlTokenText('  _<m.s>  '), true);
  assert.equal(isBotSelfControlTokenText('_<m.s> extra'), false);
  assert.equal(isBotSelfControlTokenText('._<m.s>'), false);
  assert.equal(isBotSelfControlMessage({ isBotPrincipal: true, fromMe: true, isGroup: false, body: '_<m.s>' }), true);
  assert.equal(isBotSelfControlMessage({ isBotPrincipal: false, fromMe: false, isGroup: false, body: '_<m.s>' }), false);
  assert.equal(isBotSelfControlMessage({ isBotPrincipal: true, fromMe: true, isGroup: true, body: '_<m.s>' }), false);
});

test('unknown persisted modes fail closed except for verified Owner recovery', () => {
  assert.equal(evaluateBotAccessMode('unexpected', false).ok, false);
  assert.equal(evaluateBotAccessMode('unexpected', true).ok, true);
});

test('dispatcher applies the global gate before registration, reply sessions, Master, plugins, games and AI', async () => {
  const source = await fs.readFile(path.join(root, 'src/core/dispatcher.js'), 'utf8');
  const gate = source.indexOf('const access = authorizeBotAccess(message, config)');
  assert.notEqual(gate, -1);
  for (const marker of ['isUserRegistered(', 'dispatchReplySession(', 'runMasterCommand(', 'executeRegisteredPlugin(', 'answerMessage(sock, message)']) {
    const position = source.indexOf(marker);
    assert.notEqual(position, -1);
    assert.ok(gate < position, `mode gate must precede ${marker}`);
  }
  assert.match(source, /if \(message\.fromMe && !ownerVerified && !message\.isBotPrincipal\) return;/);
  const permissions = await fs.readFile(path.join(root, 'src/core/permissions.js'), 'utf8');
  assert.match(permissions, /command\.ownerOnly && !access\.owner/);
});

test('inbound pipeline handles the bot-only token and access gate before application side effects', async () => {
  const source = await fs.readFile(path.join(root, 'src/index.js'), 'utf8');
  const token = source.indexOf('if (isBotSelfControlTokenText(message.body))');
  const gate = source.indexOf('const accessPolicy = authorizeBotAccess(message, getConfig())');
  assert.ok(token !== -1 && gate > token);
  for (const marker of ['observeIncomingMessage(message)', 'recordIncomingMessage(', 'addContactFromPnJid(senderPn)', 'ensureGroupMetadata(sock, message.chat)', 'classifyReactionTarget(sock, message)']) {
    const position = source.indexOf(marker, token);
    assert.notEqual(position, -1);
    assert.ok(gate < position, `global mode gate must precede ${marker}`);
  }
  assert.match(source, /isBotPrincipal = isBotPrincipalMessage\(message, botSentMessage\)/);
  assert.match(source, /await updateConfig\(current => \{ current\.mode = 'self'; \}/);
});

test('AI trigger permits only the validated manual bot-self principal; dispatch echoes stay blocked', async () => {
  const source = await fs.readFile(path.join(root, 'src/ai/engine.js'), 'utf8');
  assert.match(source, /message\.fromMe/);
  assert.match(source, /message\.fromMe && message\.isBotPrincipal !== true/);
  assert.match(source, /bot_access_mode_changed/);
  assert.match(source, /bot_access_mode_self_recovery_gate/);
});
