// Pure market logic. No DOM, no timers: imported by the page and by the gates.

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export function pickTrending(boosts, n = 10) {
  const best = new Map();
  for (const b of Array.isArray(boosts) ? boosts : []) {
    if (b?.chainId !== 'solana' || !b.tokenAddress) continue;
    const amount = num(b.totalAmount) ?? 0;
    if (!best.has(b.tokenAddress) || amount > best.get(b.tokenAddress)) best.set(b.tokenAddress, amount);
  }
  return [...best].sort((a, b) => b[1] - a[1]).slice(0, n).map(([address]) => address);
}

export function pickPair(pairs) {
  const list = Array.isArray(pairs) ? pairs.filter(Boolean) : [];
  return list.sort((a, b) => (num(b.volume?.h24) ?? 0) - (num(a.volume?.h24) ?? 0))[0] ?? null;
}

export function rowFromPair(address, pair) {
  const token = pair?.baseToken?.address === address || !pair?.quoteToken ? pair?.baseToken : pair?.quoteToken?.address === address ? pair.quoteToken : pair?.baseToken;
  return {
    address,
    symbol: token?.symbol ?? null,
    name: token?.name ?? null,
    image: pair?.info?.imageUrl ?? null,
    price: num(pair?.priceUsd),
    change: num(pair?.priceChange?.h24),
    volume: num(pair?.volume?.h24),
    liquidity: num(pair?.liquidity?.usd),
  };
}

// Own token is row one; it never shows twice.
export function boardRows(ownAddress, trending, size = 10) {
  return trending.filter((r) => !ownAddress || r.address !== ownAddress).slice(0, size - 1);
}

export function ownLogos(pumpImage, dexImage, brand) {
  return [pumpImage, dexImage, brand].filter(Boolean);
}

export const backoffMs = (failures, poll) => Math.min(poll, 2000 * 2 ** Math.max(0, failures - 1));

export async function getJson(fetcher, url, ms = 8000) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function loadTrending(fetcher, source, previous = []) {
  const addresses = pickTrending(await getJson(fetcher, source.boosts));
  if (!addresses.length) throw new Error('empty list');
  const known = new Map(previous.map((r) => [r.address, r]));
  let answered = 0;
  const rows = await Promise.all(addresses.map(async (address) => {
    try {
      const pair = pickPair(await getJson(fetcher, source.token + address));
      if (!pair) throw new Error('no pair');
      answered++;
      return rowFromPair(address, pair);
    } catch {
      return known.get(address) ?? rowFromPair(address, null);
    }
  }));
  // Every lookup failing is an outage, not a fresh list: let the caller back off.
  if (!answered) throw new Error("token source unreachable");
  return rows;
}

// DexScreener and pump.fun run side by side; each reports through onUpdate on its own.
export function loadOwn(fetcher, source, ca, state, onUpdate) {
  const dex = getJson(fetcher, source.own + ca).then((json) => {
    const pair = pickPair(json?.pairs);
    if (!pair) throw new Error('no pair');
    state.row = rowFromPair(ca, pair);
    state.error = false;
    onUpdate();
  }).catch(() => { state.error = true; onUpdate(); });
  const pump = getJson(fetcher, source.pump + ca).then((coin) => {
    state.pump = { image: coin?.image_uri ?? null, symbol: coin?.symbol ?? null, name: coin?.name ?? null };
    onUpdate();
  }).catch(() => {});
  return Promise.allSettled([dex, pump]);
}
