import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMenuButtonModel } from '../src/plugins/general/menu.js';

const plugins = [
  { name: 'menu', category: 'general', description: 'Menu' },
  { name: 'profile', category: 'general', description: 'Profil akun' },
  { name: 'kernel', category: 'general', description: 'Dashboard kernel' },
  { name: 'website', category: 'general', description: 'Website builder' },
  { name: 'order_lumora', category: 'general', description: 'Order LUMÓRA' },
  { name: 'tictactoe', category: 'games', privateOnly: true, description: 'Game Tic Tac Toe' },
  {
    name: 'yts',
    aliases: ['ytsearch', 'ytmp3', 'ytmp4', 'ytm', 'ytmusic', 'ytplay'],
    category: 'general',
    usage: '.yts <query> | .ytmp3 <url> | .ytmp4 <url> [resolusi] | .ytm <judul lagu>',
    description: 'Pencarian dan unduhan YouTube',
  },
  { name: 'run', category: 'developer', description: 'Run code' },
  { name: 'jid', category: 'developer', ownerOnly: true, description: 'Inspect JID' },
  { name: 'rentals', category: 'owner', ownerOnly: true, description: 'Rental administration' },
  { name: 'config', category: 'owner', ownerOnly: true, description: 'Bot configuration' },
  { name: 'test', category: 'owner', ownerOnly: true, privateOnly: true, description: 'Message Test Lab' },
];

function rows(model, sectionIndex = 0) {
  return JSON.parse(model.buttons[0].buttonParamsJson).sections[sectionIndex].rows;
}
function allRows(model) {
  return JSON.parse(model.buttons[0].buttonParamsJson).sections.flatMap(section => section.rows);
}

test('main command menu builds a native-flow category selector and hides owner-only entries', () => {
  const model = buildMenuButtonModel({ plugins, prefixes: ['.'], isOwner: false });
  assert.equal(model.kind, 'categories');
  const list = rows(model);
  assert.ok(list.some(row => row.id === '.menu general 1'));
  assert.ok(list.some(row => row.id === '.menu developer 1'));
  assert.ok(list.some(row => row.id === '.menu games 1' && row.header === 'TRENDING'));
  assert.ok(allRows(model).some(row => row.id === '.website' && row.header === 'EXCLUSIVE'));
  assert.ok(allRows(model).some(row => row.id === '.order_lumora'));
  assert.ok(
    model.actions.some(
      button =>
        button.name === 'cta_url' && JSON.parse(button.buttonParamsJson).url === 'https://wa.me/c/6283193905842',
    ),
  );
  assert.ok(
    model.actions.some(
      button =>
        button.name === 'cta_url' &&
        JSON.parse(button.buttonParamsJson).url === 'https://razzaq-ventures-platform.vercel.app/',
    ),
  );
  assert.ok(
    model.actions.some(
      button => button.name === 'quick_reply' && JSON.parse(button.buttonParamsJson).id === '.order_lumora',
    ),
  );
  assert.ok(model.actions.length <= 4, 'main menu should keep four action buttons plus one category selector');
  assert.ok(
    model.actions.length + model.buttons.length <= 5,
    'mixed main card should stay within five native-flow buttons',
  );
  assert.ok(model.actions.every(button => ['quick_reply', 'cta_url'].includes(button.name)));
  assert.ok(
    model.actions.every(button => JSON.parse(button.buttonParamsJson).id !== '.status'),
    'menu must not expose an unregistered shortcut',
  );
  assert.equal(model.stats.commands, model.stats.plugins, 'total command count represents canonical handlers');
  assert.equal(
    model.stats.entryPoints,
    model.stats.commands + model.stats.aliases,
    'command IDs include aliases without inflating handler count',
  );
  assert.ok(!list.some(row => row.id.includes('owner')));
});

test('category menu emits executable command IDs and bounded pagination rows', () => {
  const manyPlugins = Array.from({ length: 25 }, (_, index) => ({
    name: `command${index + 1}`,
    category: 'general',
    usage: '<action>',
    description: `Command ${index + 1}`,
  }));
  const model = buildMenuButtonModel({ plugins: manyPlugins, prefixes: ['!'], category: 'general', page: 2 });
  const list = rows(model);
  assert.equal(model.currentPage, 2);
  assert.ok(list.length <= 10);
  assert.ok(model.actions.length <= 4, 'category page should keep four action buttons plus one selector');
  assert.ok(
    model.actions.length + model.buttons.length <= 5,
    'category card should stay within five native-flow buttons',
  );
  assert.equal(list[0].id, '!command8');
  assert.ok(list.some(row => row.id === '!menu general 1'));
  assert.ok(list.some(row => row.id === '!menu general 3'));
  assert.ok(!list[0].id.includes('<action>'));
});

test('owner category is available only to verified owners and no-prefix mode emits plain commands', () => {
  const publicModel = buildMenuButtonModel({ plugins, prefixes: [], isOwner: false });
  const ownerModel = buildMenuButtonModel({ plugins, prefixes: [], isOwner: true });
  assert.ok(!rows(publicModel).some(row => row.id.startsWith('menu owner')));
  const ownerRows = allRows(ownerModel);
  assert.ok(ownerRows.some(row => row.id === 'menu owner 1'));
  assert.ok(
    ownerRows.some(row => row.id === 'test'),
    'owner menu should expose Message Test Lab',
  );
  assert.ok(
    ownerRows.some(row => row.id === 'master status'),
    'owner menu should expose Master Console status',
  );
  const category = buildMenuButtonModel({ plugins, prefixes: [], isOwner: true, category: 'owner' });
  assert.ok(rows(category).some(row => row.id === 'rentals'));
});

test('YouTube canonical command and every registered alias are visible in the general menu', () => {
  const first = buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'general', isOwner: false, page: 1 });
  const commands = [...first.body];
  for (let page = 2; page <= first.totalPages; page += 1) {
    commands.push(
      ...buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'general', isOwner: false, page }).body,
    );
  }
  const names = commands.map(item => item.name);
  for (const name of ['yts', 'ytsearch', 'ytmp3', 'ytmp4', 'ytm', 'ytmusic', 'ytplay'])
    assert.ok(names.includes(name), `${name} should be visible`);
  const mp3 = commands.find(item => item.name === 'ytmp3');
  assert.equal(mp3.canonical, 'yts');
  assert.equal(mp3.alias, true);
});

test('games alias resolves to games category and website command is tagged EXCLUSIVE', () => {
  const games = buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'game', isOwner: false });
  assert.equal(games.category, 'games');
  assert.equal(games.title.startsWith('GAMES'), true);
  const general = buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'general', isOwner: false });
  assert.ok(general.body.some(command => command.name === 'website' && command.tag === 'EXCLUSIVE'));
});

test('group menu hides private-only commands but DM menu exposes permitted games', () => {
  const group = buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'games', isGroup: true });
  const dm = buildMenuButtonModel({ plugins, prefixes: ['.'], category: 'games', isGroup: false });
  assert.equal(group.totalCommands, 0);
  assert.ok(dm.body.some(command => command.name === 'tictactoe'));
});
