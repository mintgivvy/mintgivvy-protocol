// Gates for every branch of the register. Exit code 0 only when all pass.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { ROOT, build, readRegister } from './build.mjs';
import { pickTrending, pickPair, boardRows, ownLogos, backoffMs, loadTrending, loadOwn } from '../src/market-core.js';

const STATES = ['stated', 'absent', 'unconfirmed'];
export const FIXTURE_CA = 'So11111111111111111111111111111111111111112';

// Both branches are forced, so the result never depends on today's register.
export function branches(base = readRegister()) {
  const absent = structuredClone(base);
  absent.ca = { state: 'absent', value: null };
  absent.x = { state: 'absent', url: null };
  absent.github = { state: 'unconfirmed', url: 'https://github.com/not-shown' };
  const stated = structuredClone(base);
  stated.ca = { state: 'stated', value: FIXTURE_CA };
  stated.x = { state: 'stated', url: 'https://x.com/examplehandle' };
  stated.github = { state: 'stated', url: 'https://github.com/examplehandle' };
  return { absent, stated };
}

const read = (dir, f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
const textFiles = (dir) => fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(html|css|js|svg|json|md)$/.test(f));

export function visibleText(html) {
  return html
    .replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' | ')
    .replace(/<meta name="viewport"[^>]*>/g, ' | ')
    .replace(/<[^>]*?\b(?:placeholder|content|alt|aria-label)="([^"]*)"[^>]*>/g, ' | $1 | ')
    .replace(/<\/?(?:em|code)\b[^>]*>/g, ' ')
    .replace(/<[^>]+>/g, ' | ');
}
export function bigrams(text) {
  const out = [];
  for (const chunk of text.toLowerCase().split(/[|.!?;:,()]\s|[|()]|\.$/m)) {
    const words = chunk.match(/[a-z0-9]+(?:[.'][a-z0-9]+)*/g) ?? [];
    for (let i = 1; i < words.length; i++) out.push(words[i - 1] + ' ' + words[i]);
  }
  return out;
}
export const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

function jsStrings(js) {
  return [...js.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2]).filter((s) => / /.test(s)).join(' | ');
}

export async function branchGates(dir, register, label) {
  const results = [];
  const gate = (name, ok, detail = '') => results.push({ name: `${label}: ${name}`, ok: Boolean(ok), detail });
  const html = read(dir, 'index.html');
  const logo = path.join(dir, 'assets', 'givvy-logo.png');

  gate('logo file present in output', fs.existsSync(logo));
  const srcs = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  gate('logo referenced by relative path', srcs.length > 0 && srcs.every((s) => s === 'assets/givvy-logo.png'), srcs.join(','));
  let fringe = 'missing';
  if (fs.existsSync(logo)) {
    const { data } = await sharp(logo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let edge = 0, dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 32 && data[i + 3] < 224) { edge++; if (data[i] < 150) dark++; }
    }
    fringe = edge ? dark / edge : 'no soft edge';
  }
  gate('logo edges free of black fringe (premultiplied)', typeof fringe === 'number' && fringe < 0.01, String(fringe));
  gate('relative asset paths only', !/(?:src|href)="\/(?!\/)/.test(html));
  const icon = read(dir, 'favicon.svg');
  gate('favicon 32x32 traced and linked', /viewBox="0 0 32 32"/.test(icon) && (icon.match(/<rect /g) ?? []).length > 20 && html.includes('href="favicon.svg"'));

  gate('register states are valid', Object.values(register).every((r) => STATES.includes(r.state)));
  const embedded = JSON.parse(html.match(/<script type="application\/json" id="register">([\s\S]*?)<\/script>/)?.[1] ?? '{}');
  gate('page carries the same register', JSON.stringify(embedded) === JSON.stringify(register));

  const slot = html.match(/<(div|button)[^>]*class="castrip"[\s\S]*?<\/\1>/)?.[0] ?? '';
  if (register.ca.state === 'stated') {
    gate('contract slot shows full address', slot.includes(`>${register.ca.value}<`));
    gate('contract slot is a copy button', slot.startsWith('<button') && slot.includes('data-ca="stated"'));
  } else {
    gate('contract slot inert', slot.startsWith('<div') && slot.includes('data-ca="absent"') && slot.includes('aria-disabled="true"'));
    gate('contract slot has no address', slot && !/[1-9A-HJ-NP-Za-km-z]{32,44}/.test(slot));
  }
  gate('contract slot sits in sticky header', /<header class="top">[\s\S]*class="castrip"[\s\S]*<\/header>/.test(html));

  for (const key of ['x', 'github']) {
    const tags = html.match(new RegExp(`<(a|span) data-social="${key}"[^>]*>`, 'g')) ?? [];
    const rec = register[key];
    if (rec.state === 'stated') {
      const handle = new URL(rec.url).pathname.split('/').filter(Boolean)[0];
      gate(`${key} icon links with derived handle`, tags.length === 1 && tags[0].startsWith('<a ') && tags[0].includes(`href="${rec.url}"`) && tags[0].includes(handle), tags[0]);
    } else {
      gate(`${key} icon present and inert`, tags.length === 1 && tags[0].startsWith('<span') && !tags[0].includes('href') && (!rec.url || !html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '').includes(rec.url)), tags[0]);
    }
  }

  // Address-shaped strings must be in the register; the contract itself is exempt.
  const allowed = new Set([register.ca.state === 'stated' ? register.ca.value : null]);
  const stray = [];
  for (const f of textFiles(dir)) {
    const body = read(dir, f);
    for (const [s] of body.matchAll(/(?<![A-Za-z0-9])(?:0x[0-9a-fA-F]{40}(?:[0-9a-fA-F]{24})?|[1-9A-HJ-NP-Za-km-z]{32,44})(?![A-Za-z0-9])/g)) {
      const looksReal = s.startsWith('0x') || (/\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s));
      if (looksReal && !allowed.has(s)) stray.push(`${f}:${s}`);
    }
  }
  gate('no unregistered addresses', !stray.length, stray.join(' '));

  const literal = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(/g;
  const loose = [];
  for (const f of ['styles.css', 'app.js', 'motion.js', 'market-core.js', 'index.html']) {
    let body = read(dir, f);
    if (f === 'index.html') body = body.replace(/<meta name="theme-color"[^>]*>/, '').replace(/<script type="application\/json"[\s\S]*?<\/script>/, '').replace(/(?:href|&)#[\w-]+/g, '');
    if (f.endsWith('.js')) body = body.replace(/'#[\w-]+[^'\n]*'/g, "''");
    loose.push(...[...body.matchAll(literal)].map((m) => `${f}:${m[0]}`));
  }
  gate('colour literals only in tokens.css', !loose.length, loose.join(' '));
  gate('no ch units', !/\d(?:\.\d+)?ch\b/.test(read(dir, 'styles.css') + read(dir, 'tokens.css') + html));

  const shown = visibleText(html) + ' | ' + jsStrings(read(dir, 'app.js'));
  const dated = shown.match(/\b(?:19|20)\d\d\b|\bas of\b|\bago\b|\b(?:january|february|march|april|june|july|august|september|october|november|december)\b|\bchecked\b/gi);
  const clock = /new Date|toLocale(?:Date|Time)String|pairCreatedAt/.test(read(dir, 'app.js') + read(dir, 'market-core.js'));
  gate('no dates or clock strings', !dated && !clock, String(dated ?? ''));

  const ref = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'ref-bigrams.json'), 'utf8')));
  const shared = [...new Set(bigrams(shown))].filter((b) => ref.has(hash(b)));
  gate('no two-word run shared with reference', !shared.length, shared.join(' / '));
  gate('reduced-motion override present', /prefers-reduced-motion:\s*reduce[\s\S]*animation:\s*none!important/.test(read(dir, 'styles.css')));
  const css = read(dir, 'styles.css');
  const frames = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const used = [...css.matchAll(/animation:\s*([^;}]+)/g)].map((m) => m[1]).join(' ').split(/[\s,!]+/);
  const orphan = frames.filter((f) => !used.includes(f));
  gate('every keyframe is applied', frames.length >= 6 && !orphan.length, orphan.join());
  gate('own-row pulse and accent border', /\.mrow\.own\{border-left:2px solid var\(--color-accent\)[^}]*animation:ownPulse/.test(read(dir, 'styles.css')));
  const dead = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'outage.mjs'), dir], { encoding: 'utf8', timeout: 30000 });
  gate('page survives a dead network and backs off', dead.status === 0, (dead.stdout + dead.stderr).slice(0, 300));
  return results;
}

async function projectGates() {
  const results = [];
  const gate = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail });

  const assets = ['brand/LOGO GIVVY PNG...png', 'brand/LOGO GIVVY PNG.png', 'reference/SAMPUL GIVVY JPG.jpg.jpeg', 'reference/GIVVY 1.jpg.jpeg'];
  const tokens = [...fs.readFileSync(path.join(ROOT, 'src', 'tokens.css'), 'utf8').matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});\s*\/\*\s*([\w-]+):/g)];
  const pixels = new Set();
  for (const a of assets) {
    const data = await sharp(path.join(ROOT, a)).ensureAlpha().raw().toBuffer();
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) pixels.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
  }
  const declared = (fs.readFileSync(path.join(ROOT, 'src', 'tokens.css'), 'utf8').match(/:\s*#[0-9a-f]{6};/gi) ?? []).length;
  gate('every palette token has provenance', tokens.length === declared, `${tokens.length}/${declared}`);
  const invented = tokens.filter((t) => !pixels.has(parseInt(t[2].slice(1), 16))).map((t) => t[1] + ' ' + t[2]);
  gate('every palette token is a real asset pixel', !invented.length, invented.join(', '));

  const banned = ['CLAUDE.md', '.claude'].filter((f) => fs.existsSync(path.join(ROOT, f)));
  gate('no assistant files in repo', !banned.length, banned.join());
  const docs = ['README.md', 'docs/whitepaper.md', 'LICENSE'];
  gate('repo documents exist', docs.every((f) => fs.existsSync(path.join(ROOT, f))));
  gate('no AI attribution in repo documents', !docs.some((f) => /claude|anthropic|generated (?:with|by)|co-authored|openai|chatgpt/i.test(read(ROOT, f))));

  // Market behaviour, run against a fake network.
  const boosts = [{ chainId: 'ethereum', tokenAddress: 'e', totalAmount: 999 }, ...Array.from({ length: 14 }, (_, i) => ({ chainId: 'solana', tokenAddress: 't' + i, totalAmount: i })), { chainId: 'solana', tokenAddress: 't13', totalAmount: 1 }];
  const top = pickTrending(boosts);
  gate('trending: solana only, ten, ordered, unique', top.length === 10 && top[0] === 't13' && !top.includes('e') && new Set(top).size === 10, top.join());
  gate('own pair picked by 24h volume', pickPair([{ id: 1, volume: { h24: 1 } }, { id: 2, volume: { h24: 9 } }]).id === 2);
  const rows = top.map((address) => ({ address }));
  const deduped = boardRows('t13', rows);
  gate('own token removed from trending rows', deduped.length === 9 && !deduped.some((r) => r.address === 't13'));
  gate('logo order: pump, dex, brand', ownLogos('p', 'd', 'b').join() === 'p,d,b' && ownLogos(null, null, 'b').join() === 'b');
  gate('backoff doubles and caps', [1, 2, 3, 99].map((n) => backoffMs(n, 60000)).join() === '2000,4000,8000,60000');

  const source = { boosts: 'B', token: 'T/', own: 'O/', pump: 'P/' };
  const ok = (json) => Promise.resolve({ ok: true, json: () => Promise.resolve(json) });
  const net = (url) => (url === 'B' ? ok(boosts) : url === 'T/t13' ? Promise.reject(new Error('down')) : ok([{ baseToken: { symbol: 'S' }, priceUsd: '1' }]));
  const loaded = await loadTrending(net, source, [{ address: 't13', price: 7 }]);
  gate('one failed token keeps its last good row', loaded[0].price === 7 && loaded[1].price === 1);

  const outage = (url) => (url === 'B' ? ok(boosts) : Promise.reject(new Error('down')));
  gate('total token outage counts as a failure', await loadTrending(outage, source).then(() => false, () => true));

  let release;
  const slowPump = (url) => (url.startsWith('P/') ? new Promise((_, reject) => { release = reject; }) : ok({ pairs: [{ baseToken: { symbol: 'OWN' }, priceUsd: '2', volume: { h24: 1 } }] }));
  const state = { row: null, pump: null, error: false };
  let dexSeen = false;
  const done = loadOwn(slowPump, source, 'C', state, () => { dexSeen ||= Boolean(state.row); });
  await new Promise((r) => setImmediate(r));
  gate('DexScreener renders without waiting for pump.fun', dexSeen && state.row.price === 2);
  release(new Error('530'));
  await done;
  gate('pump.fun failure is harmless', state.row.price === 2 && !state.error);

  const app = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'src', 'market-core.js'), 'utf8');
  const trendingLoader = core.slice(core.indexOf('function loadTrending'), core.indexOf('function loadOwn'));
  gate('trending fetch never reads the contract', trendingLoader.length > 100 && !/\bca\b/.test(trendingLoader) && /market\.rows = await loadTrending\(fetch\.bind\(window\), source, market\.rows\)/.test(app));
  return results;
}

export async function runAll() {
  const { absent, stated } = branches();
  const results = [];
  for (const [label, register, out] of [['absent', absent, '.tmp/absent'], ['stated', stated, '.tmp/stated'], ['deploy', readRegister(), 'dist']]) {
    results.push(...await branchGates(await build({ register, out }), register, label));
  }
  return results.concat(await projectGates());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await runAll();
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  -> ' + r.detail}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\ngates: ${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
}
