import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMenuText } from '../src/core/menu-renderer.js';
import {
  buildGroupHackPlan,
  isGroupAdmin,
  makeGroupHackAnnouncement,
  makeGroupHackDescription,
  makeGroupHackSubject,
  normalizeGroupJid,
  participantMatches
} from '../src/core/group-hack-policy.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('normalizes phone JIDs and device-qualified JIDs consistently', () => {
  assert.equal(normalizeGroupJid('6281234567890:17@s.whatsapp.net'), '6281234567890@s.whatsapp.net');
  assert.equal(normalizeGroupJid('6281234567890'), '6281234567890@s.whatsapp.net');
  assert.equal(normalizeGroupJid('12345@lid'), '12345@lid');
});

test('group admin plan promotes Owner, excludes bot and actual creator, and demotes only remaining admins', () => {
  const metadata = {
    id: '120363000000000000@g.us',
    subject: 'Old Group',
    owner: '6283333333333@s.whatsapp.net',
    ownerPn: '6283333333333@s.whatsapp.net',
    participants: [
      { id: '6281111111111@s.whatsapp.net', admin: null, name: 'Configured Owner' },
      { id: '6282222222222@s.whatsapp.net', admin: 'admin', name: 'Bot' },
      { id: '6283333333333@s.whatsapp.net', admin: 'superadmin', name: 'Creator' },
      { id: '6284444444444@s.whatsapp.net', admin: 'admin', name: 'Admin A' },
      { id: '6285555555555@s.whatsapp.net', admin: null, name: 'Member' }
    ]
  };
  const plan = buildGroupHackPlan({
    metadata,
    botIdentifiers: ['6282222222222@s.whatsapp.net'],
    ownerIdentifier: '6281111111111@s.whatsapp.net'
  });
  assert.equal(plan.botIsAdmin, true);
  assert.equal(plan.ownerPresent, true);
  assert.equal(plan.ownerNeedsPromotion, true);
  assert.equal(plan.creatorPreserved, true);
  assert.deepEqual(plan.demotionTargets.map(item => item.jid), ['6284444444444@s.whatsapp.net']);
});

test('owner and bot identities match alternate PN/LID metadata without treating non-admin members as admins', () => {
  const participant = { id: '998877665544@lid', phoneNumber: '6281234567890@s.whatsapp.net', admin: 'admin' };
  assert.equal(participantMatches(participant, ['6281234567890@s.whatsapp.net']), true);
  assert.equal(isGroupAdmin(participant), true);
  assert.equal(isGroupAdmin({ id: '6281234567890@s.whatsapp.net', admin: null }), false);
});

test('unknown group-creator metadata never causes a superadmin to be demoted', () => {
  const plan = buildGroupHackPlan({
    metadata: {
      id: '120363000000000000@g.us',
      participants: [
        { id: '6282222222222@s.whatsapp.net', admin: 'admin', name: 'Bot' },
        { id: '6283333333333@s.whatsapp.net', admin: 'superadmin', name: 'Creator' },
        { id: '6284444444444@s.whatsapp.net', admin: 'admin', name: 'Admin A' }
      ]
    },
    botIdentifiers: ['6282222222222@s.whatsapp.net'],
    ownerIdentifier: '6281111111111@s.whatsapp.net'
  });
  assert.equal(plan.creatorPreserved, true);
  assert.deepEqual(plan.demotionTargets.map(item => item.jid), ['6284444444444@s.whatsapp.net']);
});

test('group takeover policy fails closed when the bot is not an admin', () => {
  const plan = buildGroupHackPlan({
    metadata: { id: '120363000000000000@g.us', participants: [{ id: '6281234567890@s.whatsapp.net', admin: null }] },
    botIdentifiers: ['6281234567890@s.whatsapp.net'],
    ownerIdentifier: '6281111111111@s.whatsapp.net'
  });
  assert.equal(plan.botIsAdmin, false);
  assert.equal(plan.demotionTargets.length, 0);
});

test('playful group brand strings are bounded and announcement only includes a real invite URL', () => {
  assert.equal(makeGroupHackSubject('Ocha Lidya'), 'Hacked By Ocha Lidya');
  assert.match(makeGroupHackDescription('Ocha Lidya'), /SIMULASI KUDETA GRUP/);
  const announcement = makeGroupHackAnnouncement({ botName: 'Ocha Lidya', inviteLink: 'https://chat.whatsapp.com/test-code' });
  assert.match(announcement, /SIMULASI KUDETA GRUP/);
  assert.match(announcement, /https:\/\/chat\.whatsapp\.com\/test-code/);
  assert.doesNotMatch(makeGroupHackAnnouncement({ botName: 'Ocha Lidya' }), /https:\/\/chat\.whatsapp\.com/);
});

test('g.h is a hidden Owner-only group command with collision-free alias', async () => {
  const pluginPath = path.join(root, 'src/plugins/general/grouphack.js');
  const source = await fs.readFile(pluginPath, 'utf8');
  assert.match(source, /name:\s*'grouphack'/);
  assert.match(source, /aliases:\s*\['g\.h'\]/);
  assert.match(source, /ownerOnly:\s*true/);
  assert.match(source, /menu:\s*false/);
  assert.match(source, /groupRevokeInvite/);
  assert.match(source, /groupParticipantsUpdate/);
  assert.match(source, /groupSettingUpdate/);
  assert.match(source, /updateProfilePicture/);
  assert.match(source, /CONFIRMATION_TTL_MS/);
  const menu = buildMenuText({ plugins: [{ name: 'grouphack', aliases: ['g.h'], category: 'owner', ownerOnly: true, menu: false }], config: { mode: 'public', bot: { name: 'Ocha Lidya' } }, prefixes: ['.'] });
  assert.doesNotMatch(menu, /\.g\.h|\.grouphack/);

  const pluginRoot = path.join(root, 'src/plugins');
  const walk = async dir => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(entries.map(entry => entry.isDirectory()
      ? walk(path.join(dir, entry.name))
      : entry.name.endsWith('.js') ? [path.join(dir, entry.name)] : []));
    return nested.flat();
  };
  const identifiers = new Map();
  for (const file of await walk(pluginRoot)) {
    const text = await fs.readFile(file, 'utf8');
    const start = text.lastIndexOf('export default {');
    if (start < 0) continue;
    const descriptor = text.slice(start);
    const name = descriptor.match(/\bname\s*:\s*['"]([^'"]+)['"]/)?.[1];
    if (!name) continue;
    const aliasesText = descriptor.match(/\baliases\s*:\s*\[([^\]]*)\]/)?.[1] || '';
    const aliases = [...aliasesText.matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
    for (const identifier of [name, ...aliases]) {
      const key = identifier.toLowerCase();
      assert.equal(identifiers.has(key), false, `identifier collision: ${key}`);
      identifiers.set(key, name);
    }
  }
  assert.equal(identifiers.get('g.h'), 'grouphack');
});
