// BTC Cycle Bottom Radar: shared data + scoring. Runs in the browser and in Node 18+.
// Everything here uses free, key-less public APIs. Nothing moves funds.

export const SOURCES = {
  coinbase: "https://api.exchange.coinbase.com/products/BTC-USD",
  coinmetrics: "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics",
  fng: "https://api.alternative.me/fng/",
  coingecko: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd",
};

const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
// linear score: `zero` -> 0, `full` -> 100 (works for either direction)
const lin = (x, zero, full) => clamp(((x - zero) / (full - zero)) * 100);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };
const day = (ms) => new Date(ms).toISOString().slice(0, 10);

async function getJson(url, ms = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(url.split("?")[0] + " HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function fetchSpot() {
  try {
    const j = await getJson(SOURCES.coinbase + "/ticker", 8000);
    return { price: +j.price, at: Date.parse(j.time), source: "Coinbase" };
  } catch (e) {
    const j = await getJson(SOURCES.coingecko, 8000);
    return { price: j.bitcoin.usd, at: Date.now(), source: "CoinGecko" };
  }
}

export async function fetchFng() {
  const j = await getJson(SOURCES.fng + "?limit=30");
  const rows = j.data.map((d) => ({ v: +d.value, label: d.value_classification, at: +d.timestamp * 1000 }));
  return { value: rows[0].v, label: rows[0].label, at: rows[0].at, avg7: mean(rows.slice(0, 7).map((r) => r.v)), avg30: mean(rows.map((r) => r.v)) };
}

export async function fetchCoinbaseDaily() {
  // Coinbase returns at most 300 daily candles per call, so page back ~580 days (covers the whole cycle since the peak).
  // candle = [time, low, high, open, close, volume]
  const DAY = 864e5, end = Date.now();
  const pages = await Promise.all([0, 1].map((k) => {
    const e = end - k * 290 * DAY, s = e - 290 * DAY;
    const q = "?granularity=86400&start=" + new Date(s).toISOString() + "&end=" + new Date(e).toISOString();
    return getJson(SOURCES.coinbase + "/candles" + q);
  }));
  const byT = new Map();
  for (const rows of pages) for (const r of rows) byT.set(r[0], { t: r[0] * 1000, low: r[1], high: r[2], close: r[4] });
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

let cmCache = null;
export async function fetchCoinMetrics(maxAgeMs = 0) {
  if (maxAgeMs && cmCache && Date.now() - cmCache.at < maxAgeMs) return cmCache.rows;
  const rows = await fetchCoinMetricsRaw();
  cmCache = { at: Date.now(), rows };
  return rows;
}
async function fetchCoinMetricsRaw() {
  const url = SOURCES.coinmetrics + "?assets=btc&metrics=PriceUSD,CapMrktCurUSD,CapMVRVCur,IssTotUSD&frequency=1d&start_time=2011-01-01&page_size=10000";
  const j = await getJson(url, 40000);
  return j.data.map((d) => ({
    t: Date.parse(d.time),
    price: d.PriceUSD == null ? null : +d.PriceUSD,
    mcap: d.CapMrktCurUSD == null ? null : +d.CapMrktCurUSD,
    mvrv: d.CapMVRVCur == null ? null : +d.CapMVRVCur,
    iss: d.IssTotUSD == null ? null : +d.IssTotUSD,
  }));
}

// ---- scoring -------------------------------------------------------------
// Each signal: score 0 (nothing like a bottom) to 100 (textbook bottom), with a weight.
export const WEIGHTS = { mvrv: 20, mvrvz: 15, wma200: 15, drawdown: 15, puell: 10, fng: 10, dma200: 5, timing: 10 };

export function scoreSignals(m) {
  const s = {};
  s.mvrv = { score: lin(m.mvrv, 1.4, 0.75) };
  s.mvrvz = { score: lin(m.mvrvz, 1.5, -0.3) };
  s.wma200 = { score: lin(m.wmaRatio, 2.0, 0.95) };
  s.drawdown = { score: lin(m.drawdown, -0.4, -0.8) };
  s.puell = { score: lin(m.puell, 1.0, 0.45) };
  s.fng = m.fng == null ? null : { score: lin(m.fng, 50, 8) };
  s.dma200 = { score: lin(m.dmaRatio, 1.0, 0.6) };
  // cycle timing: past lows landed ~12-13 months after the peak. Full marks 330-450 days, fading outside.
  const d = m.daysSincePeak;
  s.timing = { score: d < 200 ? 0 : d < 330 ? lin(d, 200, 330) : d <= 450 ? 100 : lin(d, 700, 450) };
  let tot = 0, w = 0;
  for (const k of Object.keys(WEIGHTS)) if (s[k]) { tot += s[k].score * WEIGHTS[k]; w += WEIGHTS[k]; }
  return { signals: s, composite: Math.round(tot / w) };
}

export const LEVELS = [
  { min: 85, id: 5, name: "Extreme bottom zone", note: "Every major gauge is at historic-low territory." },
  { min: 72, id: 4, name: "Bottom zone", note: "Most gauges are in the range of past cycle lows." },
  { min: 58, id: 3, name: "Approaching", note: "Getting close. Not there yet." },
  { min: 40, id: 2, name: "Building", note: "Cooling off, but past bottoms looked a lot lower." },
  { min: 0, id: 1, name: "Far", note: "Nowhere near a cycle bottom." },
];
export const levelOf = (score) => LEVELS.find((l) => score >= l.min);

// Build the metric set at index i of the merged daily series.
export function metricsAt(series, i, opts = {}) {
  const row = series[i];
  const prices = series.slice(0, i + 1).map((r) => r.price);
  const last = (n) => prices.slice(Math.max(0, prices.length - n));
  const price = opts.livePrice ?? row.price;
  const ath = Math.max(...prices);
  const athIdx = prices.lastIndexOf(ath);
  const m = { price, ath, athDate: day(series[athIdx].t) };
  m.drawdown = price / ath - 1;
  m.daysSincePeak = Math.round(((opts.nowMs ?? row.t) - series[athIdx].t) / 86400000);
  const w = last(1400); m.wma200 = mean(w); m.wmaRatio = price / m.wma200; m.wmaFull = w.length >= 1400;
  const d2 = last(200); m.dma200 = mean(d2); m.dmaRatio = price / m.dma200;
  // on-chain: last row at or before i with data
  let j = i; while (j >= 0 && (series[j].mvrv == null || series[j].mcap == null)) j--;
  if (j >= 0) {
    const oc = series[j];
    const hist = series.slice(0, j + 1).filter((r) => r.mcap != null).map((r) => r.mcap);
    const sd = std(hist);
    const realCap = oc.mcap / oc.mvrv;
    const scale = price / oc.price; // move the daily on-chain snapshot to the live price
    m.onchainDate = day(oc.t);
    m.mvrv = oc.mvrv * scale;
    m.mvrvz = (oc.mcap * scale - realCap) / sd;
    m.realizedPrice = oc.price / oc.mvrv;
    const iss = series.slice(0, j + 1).map((r) => r.iss).filter((v) => v != null);
    const ma365 = mean(iss.slice(-365));
    m.puell = oc.iss / ma365; // daily issuance (USD) / its 365-day average
  }
  return m;
}

export function mergeSeries(cm, cb) {
  const out = cm.filter((r) => r.price != null).map((r) => ({ ...r }));
  if (cb) {
    const idx = new Map(out.map((r, k) => [r.t, k]));
    for (const c of cb) {
      if (idx.has(c.t)) out[idx.get(c.t)].price = c.close; // exchange close beats the reference rate for recent days
      else out.push({ t: c.t, price: c.close, mcap: null, mvrv: null, iss: null });
    }
    out.sort((a, b) => a.t - b.t);
  }
  return out;
}

export async function snapshot() {
  const errors = [];
  const [spot, fng, cb, cm] = await Promise.all([
    fetchSpot().catch((e) => (errors.push("price: " + e.message), null)),
    fetchFng().catch((e) => (errors.push("fear&greed: " + e.message), null)),
    fetchCoinbaseDaily().catch((e) => (errors.push("coinbase daily: " + e.message), null)),
    fetchCoinMetrics(30 * 60000).catch((e) => (errors.push("coinmetrics: " + e.message), null)),
  ]);
  if (!cm || !spot) return { ok: false, errors, spot, fng };
  // on-chain snapshot must come from the CoinMetrics series; its price series is the base
  const series = mergeSeries(cm, cb);
  const now = Date.now();
  // drop a trailing partial UTC day from the daily-close math, then use the live price for "today"
  const todayT = Date.parse(day(now) + "T00:00:00Z");
  const base = series.filter((r) => r.t < todayT);
  const i = base.length - 1;
  const m = metricsAt(base, i, { livePrice: spot.price, nowMs: now });
  m.fng = fng ? fng.value : null;
  // cycle low since the peak (daily closes + today's live price)
  const athT = Date.parse(m.athDate + "T00:00:00Z");
  const since = base.filter((r) => r.t >= athT);
  let low = Infinity, lowT = 0;
  for (const r of since) if (r.price < low) { low = r.price; lowT = r.t; }
  if (spot.price < low) { low = spot.price; lowT = now; }
  // lowest DAILY CLOSE since the peak (closed UTC days only). Kept under the old names for the status check.
  const lowClose = Math.min(...since.map((r) => r.price));
  const lowCloseT = since.find((r) => r.price === lowClose).t;
  m.cycleLow = lowClose; m.cycleLowDate = day(lowCloseT);
  m.aboveCycleLow = spot.price / lowClose - 1;
  // lowest INTRADAY price since the peak: Coinbase candle lows (incl. today's partial candle) and the live price.
  m.cycleLowIntraday = null; m.cycleLowIntradayDate = null; m.aboveIntradayLow = null;
  const cands = (cb || []).filter((c) => c.t >= athT);
  if (cands.length) {
    let il = Infinity, ilT = 0;
    for (const c of cands) if (c.low < il) { il = c.low; ilT = c.t; }
    if (spot.price < il) { il = spot.price; ilT = now; }
    m.cycleLowIntraday = il; m.cycleLowIntradayDate = day(ilT);
    m.aboveIntradayLow = spot.price / il - 1;
  }
  const p = (n) => base[base.length - n]?.price;
  m.chg24h = spot.price / base[base.length - 1].price - 1; // vs. yesterday's UTC close
  m.chg7d = p(7) ? spot.price / p(7) - 1 : null;
  m.chg30d = p(30) ? spot.price / p(30) - 1 : null;
  const sc = scoreSignals(m);
  const chart = base.slice(-540).map((r) => ({ t: r.t, price: r.price, real: r.mvrv ? r.price / r.mvrv : null }));
  const wmaLine = base.map((r, k) => k >= 1399 ? mean(base.slice(k - 1399, k + 1).map((x) => x.price)) : null).slice(-540);
  chart.forEach((c, k) => { c.wma = wmaLine[k]; });
  m.capitulation = (m.chg7d != null && m.chg7d <= -0.18) || (m.chg24h != null && m.chg24h <= -0.08);
  const lvl = levelOf(sc.composite);
  return {
    ok: true, errors, at: now, spot, fng, m, chart, ...sc, level: lvl,
    dataAges: { price: spot.at, onchain: Date.parse(m.onchainDate + "T00:00:00Z"), fng: fng?.at ?? null },
  };
}
