# BTC Bottom Radar

Live dashboard that scores how close Bitcoin is to a cycle bottom (0-100). Read-only: it never trades or moves funds.

- `index.html` + `signals.mjs`: the dashboard (static, no build). Price refreshes every 15 s, everything else every 60 s.
- `scripts/check.mjs`: the 15-minute status check. Writes `status.json` with a ready-to-send `message`, `priority` (`urgent` on level changes, new lowest daily closes, capitulation drops, Fear & Greed <= 10) and the key numbers.
- `.github/workflows/status.yml`: runs the check every 15 minutes and publishes `status.json` to the `status` branch (raw URL: `https://raw.githubusercontent.com/arbonomous/BitcoinCycleBottom/status/status.json`). GitHub cron can run a few minutes late.
- `scripts/backtest.mjs`: scores past cycle tops and bottoms with the same formula.

Data (all free, no keys): Coinbase (price, daily candles), CoinMetrics community API (MVRV, market cap, miner issuance; daily, about one day behind), alternative.me (Fear & Greed). Not included because no free source exists: % supply in profit, exchange flows.
