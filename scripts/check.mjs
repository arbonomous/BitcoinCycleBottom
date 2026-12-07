// 15-minute status check. Writes status.json (and prints it). Never trades or moves funds.
import { snapshot, LEVELS } from "../signals.mjs";
import fs from "node:fs";

const out = process.argv[2] || "status.json";
let prev = null;
try { prev = JSON.parse(fs.readFileSync(out, "utf8")); } catch {}

const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const pct = (x) => (x >= 0 ? "+" : "") + (x * 100).toFixed(1) + "%";

const snap = await snapshot();
const now = new Date().toISOString();
if (!snap.ok) {
  const status = { checkedAt: now, ok: false, priority: "routine", errors: snap.errors,
    message: "BTC radar: data feeds failed this check (" + snap.errors.join("; ") + "). Last good reading " + (prev?.score ?? "n/a") + "/100." };
  fs.writeFileSync(out, JSON.stringify({ ...prev, ...status }, null, 2));
  console.log(JSON.stringify(status, null, 2));
  process.exit(0);
}

const m = snap.m;
const events = [];
if (prev?.ok !== false && prev?.levelId) {
  if (snap.level.id > prev.levelId) events.push("Level UP: " + prev.level + " -> " + snap.level.name);
  if (snap.level.id < prev.levelId) events.push("Level down: " + prev.level + " -> " + snap.level.name);
  if (prev.cycleLow && m.cycleLow < prev.cycleLow - 1) events.push("New lowest daily close " + usd(m.cycleLow));
}
if (m.capitulation && !prev?.capitulation) events.push("Capitulation-size drop (vs yesterday " + pct(m.chg24h ?? 0) + ", 7d " + pct(m.chg7d ?? 0) + ")");
if (snap.composite >= 85 && !(prev?.score >= 85)) events.push("Score crossed 85 (extreme zone)");
if (snap.fng && snap.fng.value <= 10 && !(prev?.fng <= 10)) events.push("Fear & Greed at extreme low (" + snap.fng.value + ")");

const bits = [
  "BTC " + usd(snap.spot.price) + (m.chg24h != null ? " (vs yesterday's close " + pct(m.chg24h) + ")" : ""),
  "Bottom score " + snap.composite + "/100, " + snap.level.name,
  "lowest daily close " + usd(m.cycleLow) + " on " + m.cycleLowDate + " (price " + pct(m.aboveCycleLow) + " above)" + (m.cycleLowIntraday != null ? ", intraday low " + usd(m.cycleLowIntraday) + " on " + m.cycleLowIntradayDate + " (price " + pct(m.aboveIntradayLow) + " above)" : ""),
  "MVRV " + m.mvrv.toFixed(2) + ", Fear&Greed " + (snap.fng ? snap.fng.value : "n/a"),
];
const priority = events.length ? "urgent" : "routine";
const message = (events.length ? "ALERT: " + events.join("; ") + ". " : "") + bits.join(". ") + ".";

const status = {
  checkedAt: now, ok: true, priority, events, message,
  price: Math.round(snap.spot.price * 100) / 100, score: snap.composite, level: snap.level.name, levelId: snap.level.id,
  cycleLow: Math.round(m.cycleLow), cycleLowDate: m.cycleLowDate, aboveCycleLow: m.aboveCycleLow, cycleLowIntraday: m.cycleLowIntraday != null ? Math.round(m.cycleLowIntraday * 100) / 100 : null, cycleLowIntradayDate: m.cycleLowIntradayDate, aboveIntradayLow: m.aboveIntradayLow,
  drawdown: m.drawdown, mvrv: m.mvrv, mvrvz: m.mvrvz, puell: m.puell, wmaRatio: m.wmaRatio, fng: snap.fng?.value ?? null,
  chg24h: m.chg24h, chg7d: m.chg7d, onchainDataDate: m.onchainDate,
  capitulation: m.capitulation, errors: snap.errors,
};
fs.writeFileSync(out, JSON.stringify(status, null, 2));
console.log(JSON.stringify(status, null, 2));
