import test from 'node:test';
import assert from 'node:assert/strict';
import { MENU_CARD_FILES, resolveMenuBannerSelection } from '../src/core/menu-banner.js';

test('menu banner defaults to the existing fixed banner for backward compatibility', () => {
  assert.deepEqual(resolveMenuBannerSelection({ menu: {} }), {
    enabled: true, mode: 'default', filename: 'menu-banner.jpg', index: null
  });
});

test('menu banner can be disabled independently from menu text and Native Flow', () => {
  assert.deepEqual(resolveMenuBannerSelection({ menu: { banner: { enabled: false, mode: 'random' } } }), {
    enabled: false, mode: 'random', filename: null, index: null
  });
});

test('random mode deterministically maps values to one of seven menu cards', () => {
  assert.equal(MENU_CARD_FILES.length, 7);
  const selected = resolveMenuBannerSelection({ menu: { banner: { enabled: true, mode: 'random' } } }, 0.5);
  assert.equal(selected.index, 3);
  assert.equal(selected.filename, MENU_CARD_FILES[3]);
});

test('default mode ignores random selection and uses existing standard banner', () => {
  const selected = resolveMenuBannerSelection({ menu: { banner: { enabled: true, mode: 'default' } } }, 0.99);
  assert.equal(selected.filename, 'menu-banner.jpg');
  assert.equal(selected.index, null);
});
