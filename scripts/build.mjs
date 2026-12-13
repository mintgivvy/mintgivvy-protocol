import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOGO = path.join(ROOT, 'brand', 'LOGO GIVVY PNG...png'); // the transparent master

const X_PATH = 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';
const GH_PATH = 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z';

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const stated = (r, key) => r?.state === 'stated' && Boolean(r[key]);

export function socialHtml(register) {
  return [['x', 'X', `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${X_PATH}"/></svg>`],
    ['github', 'GitHub', `<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${GH_PATH}"/></svg>`]]
    .map(([key, label, icon]) => {
      const rec = register[key];
      if (!stated(rec, 'url')) return `<span data-social="${key}" role="img" aria-label="${label}, not published" aria-disabled="true">${icon}</span>`;
      const handle = new URL(rec.url).pathname.split('/').filter(Boolean)[0] ?? '';
      return `<a data-social="${key}" href="${escape(rec.url)}" target="_blank" rel="noopener" aria-label="${label} ${escape(handle)}">${icon}</a>`;
    }).join('');
}

export function caHtml(register) {
  if (!stated(register.ca, 'value')) {
    return '<div class="castrip" data-ca="absent" aria-disabled="true"><span class="ca-label">Contract</span><span class="ca-value">Not announced yet</span></div>';
  }
  const ca = escape(register.ca.value);
  return `<button type="button" class="castrip" data-ca="stated" aria-label="Copy contract address ${ca}"><span class="ca-label">Contract</span><span class="ca-value">${ca}</span><span class="ca-hint" aria-live="polite">Tap to copy</span></button>`;
}

const tokenHex = (css, name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1];

// Trace the mark on a 32x32 grid; each cell takes the closest logo token.
async function favicon(css, mark) {
  const { data } = await sharp(mark).resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const palette = ['ember', 'gold', 'orange', 'accent', 'flame', 'deep'].map((n) => {
    const hex = tokenHex(css, n);
    return { hex, rgb: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) };
  });
  const nearest = (i) => palette.reduce((best, p) => {
    const d = p.rgb.reduce((s, v, k) => s + (v - data[i + k]) ** 2, 0);
    return d < best.d ? { d, hex: p.hex } : best;
  }, { d: Infinity }).hex;
  let rects = '';
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32;) {
      const i = (y * 32 + x) * 4;
      if (data[i + 3] < 128) { x++; continue; }
      const fill = nearest(i);
      let w = 1;
      while (x + w < 32 && data[i + w * 4 + 3] >= 128 && nearest(i + w * 4) === fill) w++;
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${fill}"/>`;
      x += w;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" shape-rendering="crispEdges">${rects}</svg>\n`;
}

export async function build({ register, out }) {
  const dir = path.resolve(ROOT, out);
  if (!dir.startsWith(ROOT + path.sep)) throw new Error('output must stay inside the project');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });

  const src = (f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  const css = src('tokens.css');

  // Transparent areas of the master are pure black: sharp premultiplies alpha
  // before resampling, so edges do not pick up a dark fringe.
  const mark = await sharp(LOGO).trim({ threshold: 1 }).png().toBuffer();
  await sharp(mark).resize({ width: 512 }).png({ compressionLevel: 9 }).toFile(path.join(dir, 'assets', 'givvy-logo.png'));

  const meta = await sharp(path.join(dir, 'assets', 'givvy-logo.png')).metadata();
  const html = src('index.html')
    .replace('{{themeColor}}', tokenHex(css, 'ink-1'))
    .replace('{{social}}', () => socialHtml(register))
    .replace('{{caSlot}}', () => caHtml(register))
    .replace('width="512" height="525"', `width="512" height="${meta.height}"`)
    .replace('{{register}}', () => JSON.stringify(register).replace(/</g, '\\u003c'));
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  for (const f of ['tokens.css', 'styles.css', 'app.js', 'market-core.js', 'motion.js']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'favicon.svg'), await favicon(css, mark));
  return dir;
}

export const readRegister = (file = path.join(ROOT, 'src', 'register.json')) => JSON.parse(fs.readFileSync(file, 'utf8'));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const register = readRegister(process.env.GIVVY_REGISTER && path.resolve(ROOT, process.env.GIVVY_REGISTER));
  const dir = await build({ register, out: process.env.GIVVY_OUT || 'dist' });
  console.log(`built ${path.relative(ROOT, dir)}/ (contract: ${register.ca.state})`);
}
