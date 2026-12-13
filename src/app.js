import { loadTrending, loadOwn, boardRows, ownLogos, backoffMs, getJson, pickPair, rowFromPair } from './market-core.js';
import { still, enter, reveals, scrollFx, spotlight, count } from './motion.js';

const reg = JSON.parse(document.getElementById('register').textContent);
const source = reg['market-source'];
const ca = reg.ca.state === 'stated' && reg.ca.value ? reg.ca.value : null;
const BRAND = 'assets/givvy-logo.png';
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const $ = (s) => document.querySelector(s);

const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

const money = (v) => '$' + new Intl.NumberFormat('en-US', v >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 }).format(v);
const compact = (v) => '$' + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
const percent = (v) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';

// ---------- logos ----------
function setLogo(box, urls, label) {
  const list = urls.filter((u) => u === BRAND || /^https:\/\//.test(u));
  const key = list.join('|') + label;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.textContent = (label || '?').slice(0, 1).toUpperCase(); // letter tile sits underneath
  const tryAt = (i) => {
    if (i >= list.length) return;
    const img = new Image();
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    if (list[i] === BRAND) img.className = 'brandmark';
    img.onload = () => { if (box.dataset.key === key) { box.textContent = ''; box.append(img); } };
    img.onerror = () => tryAt(i + 1);
    img.src = list[i];
  };
  tryAt(0);
}

// ---------- board ----------
const market = { rows: [], failed: 0, ownFailed: 0, filter: 'all', rank: 'change', own: { row: null, pump: null, error: false } };
const nodes = new Map();

function makeRow(own) {
  const inert = own && !ca;
  const el = h(inert ? 'div' : 'a', 'mrow spot' + (own ? ' own' : ''));
  if (inert) el.setAttribute('aria-disabled', 'true');
  const rank = h('span', 'rank');
  const who = h('span', 'who');
  const logo = h('span', 'coinimg');
  const names = h('span', 'names');
  const sym = h('b'), name = h('small');
  names.append(sym, name);
  who.append(logo, names);
  const price = h('span', 'num'), change = h('span', 'num'), volume = h('span', 'num'), liquidity = h('span', 'num');
  el.append(rank, who, price, change, volume, liquidity);
  return { el, rank, logo, sym, name, price, change, volume, liquidity };
}

function fill(n, row, place) {
  n.rank.textContent = place;
  n.el.classList.toggle('top3', place <= 3);
  n.sym.textContent = row.symbol ?? '—';
  n.name.textContent = row.name ?? '—';
  if (n.el.tagName === 'A') n.el.href = '#token/' + row.address;
  count(n.price, row.price, money);
  count(n.change, row.change, percent);
  n.change.classList.toggle('up', row.change > 0);
  n.change.classList.toggle('down', row.change < 0);
  count(n.volume, row.volume, compact);
  count(n.liquidity, row.liquidity, compact);
}

let ownNode;
function paintOwn() {
  if (!ownNode) ownNode = makeRow(true);
  const n = ownNode;
  if (!ca) {
    n.rank.textContent = '1';
    n.sym.textContent = reg.name.value;
    n.name.textContent = 'Awaiting contract';
    setLogo(n.logo, [BRAND], reg.name.value);
    for (const c of [n.price, n.change, n.volume, n.liquidity]) c.textContent = '· · · · ·';
  } else {
    const { row, pump, error } = market.own;
    const data = row ?? { address: ca, price: null, change: null, volume: null, liquidity: null };
    const symbol = data.symbol ?? pump?.symbol ?? reg.name.value;
    fill(n, { ...data, symbol, name: data.name ?? pump?.name ?? (error ? 'No market data yet' : 'Loading') }, 1);
    setLogo(n.logo, ownLogos(pump?.image, row?.image, BRAND), symbol);
  }
  return n.el;
}

function paintBoard() {
  const host = $('#rows');
  const trending = boardRows(ca, market.rows);
  const shown = trending.filter((r) => market.filter === 'all' || (market.filter === 'up' ? r.change > 0 : r.change < 0));
  const wanted = [paintOwn()];
  const fresh = [];
  shown.forEach((row) => {
    let n = nodes.get(row.address);
    if (!n) { n = makeRow(false); nodes.set(row.address, n); fresh.push(n.el); }
    fill(n, row, trending.indexOf(row) + 2);
    setLogo(n.logo, [row.image], row.symbol);
    wanted.push(n.el);
  });
  if (!market.rows.length) {
    for (let i = 0; i < 9; i++) wanted.push(market.failed ? failedRow(i + 2) : skeletonRow(i + 2));
  }
  host.querySelectorAll(':scope > *').forEach((el) => { if (!wanted.includes(el)) el.remove(); });
  wanted.forEach((el, i) => { if (host.children[i] !== el) host.insertBefore(el, host.children[i] ?? null); });
  fresh.forEach((el, i) => enter(el, i * 60));
}

const cache = new Map();
function skeletonRow(place) {
  const key = 'sk' + place;
  if (!cache.has(key)) {
    const el = h('div', 'mrow');
    el.setAttribute('aria-hidden', 'true');
    el.append(h('span', 'rank', String(place)));
    const who = h('span', 'who');
    const lines = h('span', 'names');
    const bar = h('i', 'sk');
    bar.style.width = '96px';
    lines.append(bar);
    who.append(h('span', 'coinimg sk'), lines);
    el.append(who);
    for (let i = 0; i < 4; i++) { const s = h('span'); s.append(h('i', 'sk')); el.append(s); }
    cache.set(key, el);
  }
  return cache.get(key);
}
function failedRow(place) {
  const key = 'no' + place;
  if (!cache.has(key)) {
    const el = h('div', 'mrow');
    el.append(h('span', 'rank', String(place)));
    for (let i = 0; i < 5; i++) el.append(h('span', 'num', '—'));
    cache.set(key, el);
  }
  return cache.get(key);
}

// ---------- ticker ----------
function paintTicker() {
  const track = $('#track');
  const list = market.rows;
  if (!list.length) {
    delete track.dataset.key;
    track.replaceChildren(h('span', 'tick', market.failed ? '— price feed unreachable' : 'Gathering prices'));
    return;
  }
  const key = list.map((r) => r.address).join();
  if (track.dataset.key !== key) {
    track.dataset.key = key;
    track.replaceChildren();
    for (let c = 0; c < 2; c++) {
      for (const row of list) {
        const a = h('a', 'tick');
        a.href = '#token/' + row.address;
        a.dataset.a = row.address;
        if (c) { a.setAttribute('aria-hidden', 'true'); a.tabIndex = -1; }
        a.append(h('b'), h('span', 'num'), h('span', 'num'));
        track.append(a);
      }
    }
  }
  for (const a of track.children) {
    const row = list.find((r) => r.address === a.dataset.a);
    const [sym, price, change] = a.children;
    sym.textContent = row.symbol ?? '—';
    price.textContent = row.price === null ? '—' : money(row.price);
    change.textContent = row.change === null ? '—' : percent(row.change);
    change.className = 'num' + (row.change > 0 ? ' up' : row.change < 0 ? ' down' : '');
  }
}

// ---------- ranks ----------
function paintRanks() {
  const host = $('#rankrows');
  const key = market.rank;
  const list = [...market.rows].sort((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity));
  host.replaceChildren(...list.map((row, i) => {
    const a = h('a', 'mrow spot' + (i < 3 ? ' top3' : ''));
    a.href = '#token/' + row.address;
    const who = h('span', 'who'), logo = h('span', 'coinimg'), names = h('span', 'names');
    names.append(h('b', '', row.symbol ?? '—'), h('small', '', row.name ?? '—'));
    who.append(logo, names);
    setLogo(logo, [row.image], row.symbol);
    const v = row[key];
    const value = h('span', 'num' + (key === 'change' ? (v > 0 ? ' up' : v < 0 ? ' down' : '') : ''), v === null ? '—' : key === 'change' ? percent(v) : compact(v));
    a.append(h('span', 'rank', String(i + 1)), who, value);
    return a;
  }));
  if (!list.length) host.append(h('div', 'pb hint', market.failed ? '— feed unreachable, retrying' : 'Gathering prices'));
}

function status(id, cls, text) {
  const el = $(id);
  el.className = 'status ' + cls;
  el.lastElementChild.textContent = text;
}

function paintAll() {
  paintBoard(); paintTicker(); paintRanks();
  const note = $('#boardnote');
  note.hidden = !market.failed;
  note.textContent = market.rows.length ? 'Feed hiccup. Showing the last good numbers and retrying.' : '— Feed unreachable. Retrying.';
}

// ---------- polling: never depends on the contract record ----------
let timer = null, busy = false;
async function refresh() {
  clearTimeout(timer);
  if (source.state !== 'stated') { status('#st-market', '', 'Feed off'); return; }
  if (busy || document.hidden) return;
  busy = true;
  probeNode();
  const own = ca ? loadOwn(fetch.bind(window), source, ca, market.own, paintBoard) : null;
  try {
    market.rows = await loadTrending(fetch.bind(window), source, market.rows);
    market.failed = 0;
    status('#st-market', 'ok', 'Live');
  } catch {
    market.failed++;
    status('#st-market', 'bad', 'Retrying');
  }
  paintAll();
  await own; // only the retry delay waits on this
  market.ownFailed = own && market.own.error ? market.ownFailed + 1 : 0;
  busy = false;
  const failures = Math.max(market.failed, market.ownFailed);
  if (!document.hidden) timer = setTimeout(refresh, failures ? backoffMs(failures, source.pollMs) : source.pollMs);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(timer); status('#st-market', '', 'Paused'); }
  else refresh();
});

// ---------- Solana node ----------
const rpc = async (method, params = []) => {
  const res = await fetch(reg.rpc.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
};
// Re-checked on every poll, so one failed probe does not stick.
function probeNode() {
  if (reg.rpc.state !== 'stated') return;
  rpc('getHealth').then(() => status('#st-rpc', 'ok', 'Solana node up')).catch(() => status('#st-rpc', 'bad', 'Solana node quiet'));
}

// ---------- token lookup ----------
async function showToken(address) {
  const view = $('#v-token');
  view.replaceChildren(h('div', 'empty', 'Fetching this mint'));
  const [pairs, account] = await Promise.allSettled([
    getJson(fetch.bind(window), source.token + address),
    rpc('getAccountInfo', [address, { encoding: 'jsonParsed' }]),
  ]);
  if (location.hash !== '#token/' + address) return;
  const pair = pairs.status === 'fulfilled' ? pickPair(pairs.value) : null;
  const row = rowFromPair(address, pair);
  const mint = account.status === 'fulfilled' && account.value?.value?.data?.parsed?.type === 'mint' ? account.value.value.data.parsed.info : null;
  if (!pair && !mint) { view.replaceChildren(h('div', 'empty', '— Nothing found for that address.')); return; }

  const head = h('div', 'coinhead');
  const logo = h('span', 'coinimg');
  setLogo(logo, [row.image], row.symbol);
  const title = h('div');
  const heading = h('h2', '', row.name ?? 'Unlisted mint');
  if (row.symbol) heading.append(h('small', '', ' $' + row.symbol));
  title.append(heading);
  const links = h('div', 'links');
  for (const [label, url] of [['pump.fun ↗', 'https://pump.fun/coin/'], ['Solscan ↗', 'https://solscan.io/token/'], ['DexScreener ↗', 'https://dexscreener.com/solana/']]) {
    const a = h('a', '', label);
    a.href = url + address; a.target = '_blank'; a.rel = 'noopener';
    links.append(a);
  }
  title.append(links);
  const stats = h('div', 'stats');
  for (const [label, value] of [['Price', row.price === null ? '—' : money(row.price)], ['24h', row.change === null ? '—' : percent(row.change)], ['Volume', row.volume === null ? '—' : compact(row.volume)], ['Liquidity', row.liquidity === null ? '—' : compact(row.liquidity)]]) {
    const s = h('div', 'stat spot');
    s.append(h('b', '', value), h('span', '', label));
    stats.append(s);
  }
  head.append(logo, title, stats);

  const moves = h('div', 'moves');
  for (const [label, key] of [['5 min', 'm5'], ['1 hour', 'h1'], ['6 hours', 'h6'], ['24 hours', 'h24']]) {
    const v = Number(pair?.priceChange?.[key] ?? NaN);
    const tile = h('div', 'stat spot');
    tile.append(h('b', 'num' + (v > 0 ? ' up' : v < 0 ? ' down' : ''), Number.isFinite(v) ? percent(v) : '—'), h('span', '', label));
    moves.append(tile);
  }
  const movesPanel = h('div', 'panel');
  const body = h('div', 'pb');
  body.append(moves);
  movesPanel.append(h('div', 'ph', 'Price swings'), body);
  const panel = h('div', 'panel');
  const kv = h('div', 'kv pb');
  const supply = mint ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(mint.supply) / 10 ** mint.decimals) : '—';
  for (const [k, v] of [['Mint', address], ['Supply', supply], ['Decimals', mint ? String(mint.decimals) : '—'], ['Minting authority', mint ? (mint.mintAuthority ?? 'revoked') : '—'], ['Freeze authority', mint ? (mint.freezeAuthority ?? 'revoked') : '—']]) {
    kv.append(h('span', '', k), h('b', '', v));
  }
  panel.append(h('div', 'ph', 'Solana node readout'), kv);
  const grid = h('div', 'grid2w');
  grid.append(movesPanel, panel);
  view.replaceChildren(head, grid);
  enter(head); enter(grid, 70);
}

// ---------- routing ----------
function route() {
  const hash = location.hash.slice(1);
  const [first, arg] = hash.split('/');
  const anchor = first.startsWith('d-') ? first : null;
  const view = anchor ? 'guide' : ['board', 'studio', 'ranks', 'guide', 'token'].includes(first) ? first : 'board';
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + view));
  document.querySelectorAll('.side [data-v]').forEach((a) => a.classList.toggle('on', a.dataset.v === view));
  if (view === 'token') {
    if (ADDRESS.test(arg ?? '')) showToken(arg);
    else $('#v-token').replaceChildren(h('div', 'empty', 'Unrecognised Solana address.'));
  }
  if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
  else window.scrollTo(0, 0);
  dispatchEvent(new Event('scroll'));
}
addEventListener('hashchange', route);

document.querySelectorAll('form.search').forEach((form) => form.addEventListener('submit', (e) => {
  e.preventDefault();
  const value = form.q.value.trim();
  if (ADDRESS.test(value)) location.hash = 'token/' + value;
  else { form.q.setCustomValidity('Mint addresses only, please'); form.q.reportValidity(); }
}));
document.querySelectorAll('input[name=q]').forEach((i) => i.addEventListener('input', () => i.setCustomValidity('')));

const pills = (id, attr, apply) => $(id).addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  apply(b.dataset[attr], b);
});
pills('#filters', 'f', (f) => { market.filter = f; paintBoard(); });
pills('#ranktabs', 'k', (k, b) => { market.rank = k; $('#ranktitle').textContent = b.textContent; paintRanks(); });

// ---------- contract copy (element only exists as a button when stated) ----------
const copy = $('button.castrip');
if (copy) {
  let back;
  copy.addEventListener('click', async () => {
    const hint = copy.querySelector('.ca-hint');
    try { await navigator.clipboard.writeText(ca); hint.textContent = 'Copied ✓'; copy.classList.add('done'); }
    catch {
      // Clipboard API refused: select the address and try the older copy command.
      getSelection().selectAllChildren(copy.querySelector('.ca-value'));
      const done = document.execCommand('copy');
      hint.textContent = done ? 'Copied ✓' : 'Selected, press copy';
      copy.classList.toggle('done', done);
    }
    clearTimeout(back);
    back = setTimeout(() => { hint.textContent = 'Tap to copy'; copy.classList.remove('done'); }, 1800);
  });
}

// ---------- studio preview: runs locally, sends nothing ----------
$('#art').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const side = 48, scale = side / Math.max(bmp.width, bmp.height);
    const canvas = h('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(img.data[i + c] / 85) * 85;
    ctx.putImageData(img, 0, 0);
    $('#preview').replaceChildren(canvas);
    $('#k-grid').textContent = `${canvas.width} × ${canvas.height}`;
    const packed = new Blob([img.data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    $('#k-size').textContent = `${(await new Response(packed).arrayBuffer()).byteLength} B`;
  } catch {
    $('#preview').textContent = 'Unreadable picture file.';
  }
});

route();
reveals();
scrollFx();
spotlight();
paintAll();
refresh();
