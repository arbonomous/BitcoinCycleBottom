import { fetchCoinMetrics, metricsAt, scoreSignals } from "../signals.mjs";
const cm = (await fetchCoinMetrics()).filter((r) => r.price != null && r.mvrv != null);
const marks = ["2011-11-18","2015-01-14","2018-12-15","2020-03-13","2022-11-21","2013-12-04","2017-12-17","2021-11-10","2024-03-14","2025-10-06","2026-12-04"];
for (const d of marks) {
  const i = cm.findIndex((r) => r.t === Date.parse(d + "T00:00:00Z"));
  if (i < 1500) { console.log(d, "skip"); continue; }
  const m = metricsAt(cm, i); m.fng = null;
  const s = scoreSignals(m);
  console.log(d, "price", Math.round(m.price), "score", s.composite, JSON.stringify(Object.fromEntries(Object.entries(s.signals).map(([k,v]) => [k, v && Math.round(v.score)]))),
    "mvrv", m.mvrv.toFixed(2), "z", m.mvrvz.toFixed(2), "puell", m.puell.toFixed(2), "wma", m.wmaRatio.toFixed(2));
}
