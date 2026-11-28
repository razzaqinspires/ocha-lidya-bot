import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const GROUP_ID = '120363987654321000-1234567890@g.us';

test('setmenu and group mute updates are serialized and survive a fresh process restart', async () => {
  const original = process.cwd();
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-config-durable-state-'));
  process.chdir(temporary);
  try {
    const source = name => pathToFileURL(path.resolve(original, `src/${name}`)).href;
    const config = await import(source('config.js'));
    await config.loadConfig();
    const setmenu = (await import(source('plugins/owner/setmenu.js'))).default;
    const groupControl = await import(source('core/group-control.js'));
    const replies = [];
    const ownerMessage = {
      sender: '6283193905842@s.whatsapp.net',
      chat: '6283193905842@s.whatsapp.net',
      fromMe: false,
      isGroup: false,
      reply: async text => {
        replies.push(String(text));
      },
    };

    // These updates deliberately overlap. Before the config mutation queue,
    // both could clone the same old config and the later commit lost one edit.
    const [menuResult, groupResult] = await Promise.all([
      setmenu.execute({ sock: {}, m: ownerMessage, args: ['template', 'sakura'] }),
      groupControl.setGroupInteractionMuted(GROUP_ID, false, {
        actor: ownerMessage.sender,
        reason: 'regression: preserve group activation beside setmenu write',
      }),
    ]);

    assert.equal(menuResult, undefined);
    assert.equal(groupResult.active, true);
    assert.equal(config.getConfig().menu.template, 'sakura');
    assert.equal(config.getConfig().features.groupMuteOverrides[GROUP_ID], false);
    assert.ok(replies.some(text => text.includes('berhasil disimpan')));

    const childSource = `
      const config = await import(${JSON.stringify(source('config.js'))});
      await config.loadConfig();
      const groups = await import(${JSON.stringify(source('core/group-control.js'))});
      const group = groups.getGroupInteractionState(${JSON.stringify(GROUP_ID)});
      console.log('DURABLE_STATE:' + JSON.stringify({ menu: config.getConfig().menu, group }));
    `;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', childSource], {
      cwd: temporary,
      encoding: 'utf8',
      env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8' },
      timeout: 15000,
    });
    assert.equal(child.status, 0, child.stderr || child.stdout);
    const line = child.stdout.split(/\r?\n/).find(value => value.startsWith('DURABLE_STATE:'));
    assert.ok(line, child.stdout);
    const restored = JSON.parse(line.slice('DURABLE_STATE:'.length));
    assert.equal(restored.menu.template, 'sakura');
    assert.equal(restored.group.muted, false);
    assert.equal(restored.group.source, 'group-override');
  } finally {
    process.chdir(original);
    await fs.rm(temporary, { recursive: true, force: true });
  }
});

test('runtime storage root is project-anchored outside tests, independent of shell CWD', async () => {
  const original = process.cwd();
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'ocha-storage-root-'));
  const projectRoot = path.resolve(original);
  const storageUrl = pathToFileURL(path.resolve(original, 'src/core/storage-paths.js')).href;
  try {
    const childSource = `
      const paths = await import(${JSON.stringify(storageUrl)});
      console.log('DATA_ROOT:' + paths.getDataRoot());
      console.log('PROJECT_RELATIVE:' + paths.resolveProjectPath('data/roo')); 
    `;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', childSource], {
      cwd: temporary,
      encoding: 'utf8',
      env: { ...process.env, NODE_TEST_CONTEXT: '' },
      timeout: 10000,
    });
    assert.equal(child.status, 0, child.stderr || child.stdout);
    const line = child.stdout.split(/\r?\n/).find(value => value.startsWith('DATA_ROOT:'));
    assert.ok(line, child.stdout);
    assert.equal(path.resolve(line.slice('DATA_ROOT:'.length)), path.join(projectRoot, 'data'));
    const projectRelative = child.stdout.split(/\r?\n/).find(value => value.startsWith('PROJECT_RELATIVE:'));
    assert.equal(
      path.resolve(projectRelative.slice('PROJECT_RELATIVE:'.length)),
      path.join(projectRoot, 'data', 'roo'),
    );
  } finally {
    await fs.rm(temporary, { recursive: true, force: true });
  }
});
