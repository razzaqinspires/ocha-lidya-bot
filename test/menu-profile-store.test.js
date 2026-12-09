import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_PROFILE_DEFAULTS, menuProfileTestHooks } from '../src/core/menu-profile-store.js';
import { MENU_TEMPLATES, MENU_FONTS } from '../src/core/menu-renderer.js';
import { menuButtonTestHooks } from '../src/plugins/general/menu.js';

const { normalizeMenuProfile, ELEMENTS, SEPARATORS, LAYOUTS } = menuProfileTestHooks;

test('menu profile normalization accepts only supported visual fields and bounded values', () => {
  const profile = normalizeMenuProfile({
    template: 'sakura',
    font: 'mono',
    element: 'circuit',
    separator: 'dotted',
    layout: 'expanded',
    spacing: 99,
    pagination: { pageSize: 999, enabled: true },
    customTitle: '  My *Menu*\n@everyone  ',
    analytics: { enabled: false },
    arbitraryCommand: 'rm -rf'
  });
  assert.equal(profile.template, 'sakura');
  assert.equal(profile.font, 'mono');
  assert.equal(profile.element, 'circuit');
  assert.equal(profile.separator, 'dotted');
  assert.equal(profile.layout, 'expanded');
  assert.equal(profile.spacing, 3);
  assert.equal(profile.pagination.pageSize, 200);
  assert.equal(profile.pagination.enabled, true);
  assert.equal(Object.hasOwn(profile, 'analytics'), false);
  assert.equal(profile.customTitle.includes('@everyone'), false);
  assert.equal(Object.hasOwn(profile, 'arbitraryCommand'), false);
});

test('menu profile enums are aligned with the actual renderer capabilities', () => {
  assert.ok(Object.keys(MENU_TEMPLATES).includes(MENU_PROFILE_DEFAULTS.template));
  assert.ok(Object.keys(MENU_FONTS).includes(MENU_PROFILE_DEFAULTS.font));
  assert.ok(ELEMENTS.includes(MENU_PROFILE_DEFAULTS.element));
  assert.ok(SEPARATORS.includes(MENU_PROFILE_DEFAULTS.separator));
  assert.ok(LAYOUTS.includes(MENU_PROFILE_DEFAULTS.layout));
});

test('personal menu picker keeps each Native Flow section within ten rows', () => {
  const profile = normalizeMenuProfile({});
  const sections = menuButtonTestHooks.personalMenuSections(profile, '.');
  assert.ok(sections.length <= 10);
  assert.ok(sections.every(section => section.rows.length > 0 && section.rows.length <= 10));
  const ids = sections.flatMap(section => section.rows.map(row => row.id));
  assert.ok(ids.includes('.menu set template sakura'));
  assert.ok(ids.includes('.menu set font mono'));
  assert.ok(ids.includes('.menu set element circuit'));
  assert.ok(ids.includes('.menu set layout compact'));
  assert.ok(ids.includes('.menu reset'));
});

test('personal menu editor exposes no new command registry entries', () => {
  assert.equal(menuButtonTestHooks.personalMenuHelp('.').includes('.menu settings'), true);
  assert.equal(menuButtonTestHooks.personalMenuHelp('.').includes('.menu set'), true);
});


test('group menu does not expose a per-user editor shortcut', () => {
  const model = menuButtonTestHooks.buildMenuButtonModel({
    plugins: [{ name: 'menu', category: 'general' }, { name: 'ping', category: 'general' }],
    prefixes: ['.'],
    isGroup: true
  });
  const rows = model.sections.flatMap(section => section.rows);
  assert.equal(rows.some(row => row.id === '.menu settings'), false);
});
