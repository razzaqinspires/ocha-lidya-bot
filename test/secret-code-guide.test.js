import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUP_HACK_SECRET_CODE, isGroupHackSecretCodeText, formatSecretCodeGuide } from '../src/core/secret-code-policy.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Group Hack raw trigger matches only the exact standalone token', () => {
  assert.equal(isGroupHackSecretCodeText(GROUP_HACK_SECRET_CODE), true);
  assert.equal(isGroupHackSecretCodeText('  _<g.h>  '), true);
  assert.equal(isGroupHackSecretCodeText('.g.h'), false);
  assert.equal(isGroupHackSecretCodeText('_<g.h> confirm'), false);
  assert.equal(isGroupHackSecretCodeText('hello _<g.h>'), false);
});

test('secret-code guide documents only the two currently approved tokens', () => {
  const guide = formatSecretCodeGuide();
  assert.match(guide, /_<m\.s>/);
  assert.match(guide, /_<g\.h>/);
  assert.match(guide, /DAFTAR KODE SAAT INI: 2/);
});

test('Owner secret-code guide command is hidden, private-only and Owner-only', async () => {
  const source = await fs.readFile(path.join(root, 'src/plugins/owner/secretcodes.js'), 'utf8');
  assert.match(source, /name:\s*'secretcodes'/);
  assert.match(source, /ownerOnly:\s*true/);
  assert.match(source, /privateOnly:\s*true/);
  assert.match(source, /menu:\s*false/);
});

test('inbound adapter recognizes raw Group Hack token and routes to existing hidden plugin', async () => {
  const source = await fs.readFile(path.join(root, 'src/index.js'), 'utf8');
  assert.match(source, /isGroupHackSecretCodeText\(message\.body\)/);
  assert.match(source, /message\.body = '\.g\.h'/);
  assert.match(source, /isGroupHackTrigger && !message\.isOwner/);
  assert.match(source, /isGroupHackTrigger && !message\.isGroup/);
  assert.match(source, /source: isGroupHackTrigger \? 'secret-code:g\.h'/);
});

test('existing bot self-control token remains a separate bot self-chat control', async () => {
  const source = await fs.readFile(path.join(root, 'src/index.js'), 'utf8');
  assert.match(source, /isBotSelfControlTokenText\(message\.body\)/);
  assert.match(source, /isBotSelfControlMessage\(message\)/);
});
