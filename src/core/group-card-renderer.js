import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/group-cards');
const WIDTH = 1344;
const HEIGHT = 756;
const AVATAR = Object.freeze({ x: 145, y: 184, width: 384, height: 384, cx: 337, cy: 376, r: 192 });
const escapeXml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
const clampText = (value, max = 30) => {
  const clean = String(value || '').replace(/[\r\n\t]+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

async function loadSharp() {
  try {
    const mod = await import('sharp');
    return mod.default || mod;
  } catch {
    return null;
  }
}

async function loadAvatar(source) {
  if (!source) return null;
  if (Buffer.isBuffer(source)) return source;
  if (typeof source !== 'string' || !/^https:\/\//i.test(source)) return null;
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = Buffer.from(await response.arrayBuffer());
    return data.length <= 5 * 1024 * 1024 ? data : null;
  } catch {
    return null;
  }
}

function overlaySvg({ mode, memberName, subtitle, metadata }) {
  const leave = mode === 'leave';
  const eyebrow = leave ? 'SAMPAI JUMPA' : 'SELAMAT DATANG';
  const accent = leave ? '#FDA4AF' : '#67E8F9';
  const name = escapeXml(clampText(memberName, 30) || 'Anggota');
  const sub = escapeXml(clampText(subtitle, 48));
  const meta = escapeXml(clampText(metadata, 54));
  const initial = escapeXml((String(memberName || 'A').trim()[0] || 'A').toUpperCase());
  return Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="avatar"><circle cx="${AVATAR.cx}" cy="${AVATAR.cy}" r="${AVATAR.r}"/></clipPath></defs>
    <circle cx="${AVATAR.cx}" cy="${AVATAR.cy}" r="${AVATAR.r}" fill="${leave ? '#27141A' : '#0F1F2E'}"/>
    <text x="${AVATAR.cx}" y="${AVATAR.cy + 48}" text-anchor="middle" font-family="sans-serif" font-size="140" font-weight="700" fill="${accent}">${initial}</text>
    <text x="727" y="300" font-family="sans-serif" font-size="24" letter-spacing="4" fill="${accent}">${eyebrow}</text>
    <text x="727" y="388" font-family="sans-serif" font-size="64" font-weight="700" fill="#FFFFFF" textLength="530" lengthAdjust="spacingAndGlyphs">${name}</text>
    <text x="727" y="474" font-family="sans-serif" font-size="30" fill="#CBD5E1" textLength="520" lengthAdjust="spacingAndGlyphs">${sub}</text>
    <text x="727" y="516" font-family="sans-serif" font-size="22" fill="${leave ? '#C4A5A8' : '#94A3B8'}">${meta}</text>
  </svg>`);
}

/**
 * Renders the supplied 1344x756 welcome/leave template.
 * Returns null when sharp or the local template is unavailable; callers must fall back to text.
 */
export async function renderGroupCard({ mode = 'welcome', memberName = 'Anggota', subtitle = 'Ocha Lidya AI · Nexora 0.1', metadata = '', avatarSource = null } = {}) {
  if (!['welcome', 'leave'].includes(mode)) throw new Error('mode kartu grup harus welcome atau leave.');
  const sharp = await loadSharp();
  if (!sharp) return null;
  const template = path.join(ROOT, mode === 'leave' ? 'leave-blank.jpg' : 'welcome-blank.jpg');
  let base;
  try { base = await readFile(template); } catch { return null; }
  const overlays = [overlaySvg({ mode, memberName, subtitle, metadata })];
  const avatar = await loadAvatar(avatarSource);
  if (avatar) {
    try {
      const circle = Buffer.from(`<svg width="384" height="384" xmlns="http://www.w3.org/2000/svg"><circle cx="192" cy="192" r="192" fill="#fff"/></svg>`);
      const fitted = await sharp(avatar).resize(384, 384, { fit: 'cover', position: 'centre' }).composite([{ input: circle, blend: 'dest-in' }]).png().toBuffer();
      const svg = Buffer.from(`<svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg"><image x="145" y="184" width="384" height="384" href="data:image/png;base64,${fitted.toString('base64')}"/></svg>`);
      overlays.push(svg);
    } catch { /* retain initials fallback */ }
  }
  try {
    return await sharp(base).composite(overlays.map(input => ({ input }))).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  } catch {
    return null;
  }
}

export const groupCardRendererPolicy = Object.freeze({
  width: WIDTH, height: HEIGHT, aspectRatio: '16:9',
  avatar: Object.freeze({ x: AVATAR.x, y: AVATAR.y, width: AVATAR.width, height: AVATAR.height, centerX: AVATAR.cx, centerY: AVATAR.cy, radius: AVATAR.r })
});
