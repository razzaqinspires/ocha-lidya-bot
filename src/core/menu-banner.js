import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');
export const MENU_CARD_FILES = Object.freeze([
  '01-01-emerald-gold-serif.jpg',
  '02-02-amber-obsidian-extended.jpg',
  '03-03-crimson-velvet-condensed.jpg',
  '04-04-glacier-silver-light.jpg',
  '05-05-midnight-copper-italic.jpg',
  '06-06-violet-iridescent-chrome.jpg',
  '07-07-brushed-titanium-swiss.jpg'
]);

export function resolveMenuBannerSelection(config = {}, randomValue = Math.random()) {
  const setting = config?.menu?.banner || {};
  const enabled = setting.enabled !== false;
  const mode = setting.mode === 'random' ? 'random' : 'default';
  if (!enabled) return { enabled: false, mode, filename: null, index: null };
  if (mode === 'random') {
    const value = Number.isFinite(randomValue) ? Math.max(0, Math.min(0.999999, randomValue)) : 0;
    const index = Math.floor(value * MENU_CARD_FILES.length);
    return { enabled: true, mode, filename: MENU_CARD_FILES[index], index };
  }
  return { enabled: true, mode: 'default', filename: 'menu-banner.jpg', index: null };
}

export async function getMenuBanner(config = {}, randomValue = Math.random()) {
  const selection = resolveMenuBannerSelection(config, randomValue);
  if (!selection.enabled) return { ...selection, buffer: null };
  const candidates = selection.mode === 'random'
    ? [path.join(ASSETS, 'menu-cards', selection.filename), path.join(ASSETS, 'menu-banner.jpg')]
    : [path.join(ASSETS, 'menu-banner.jpg')];
  for (const filename of candidates) {
    try { return { ...selection, buffer: await readFile(filename) }; } catch { /* try fixed fallback */ }
  }
  return { ...selection, buffer: null };
}
