# BitcoinCycleBottom

BTC Bottom Radar is a read-only dashboard that shows how closely current Bitcoin market conditions resemble past cycle lows. The 0–100 score is a comparison, not a prediction or a probability. The dashboard never places trades, connects to a wallet, or moves money.

[Open the live dashboard](https://arbonomous.github.io/BitcoinCycleBottom/) · [View the latest status JSON](https://raw.githubusercontent.com/arbonomous/BitcoinCycleBottom/status/status.json)

## What it tracks

- BTC/USD spot price, the lowest completed UTC daily close, and the lowest intraday price in the available Coinbase history since the peak. It shows the rebound from each low separately.
- An 18-month chart with price, estimated realized price, and the 200-week moving average. The staged-buy calculator shows example allocations only.
- Eight signals: MVRV (20%), MVRV Z-score (15%), price vs. the 200-week average (15%), drawdown (15%), Puell Multiple (10%), Fear & Greed (10%), price vs. the 200-day average (5%), and time since the peak (10%).

## Data and refresh rates

- **Coinbase** supplies spot price and daily candles. The open dashboard checks spot about every 15 seconds and recomputes the full score about once a minute. **CoinGecko** is the spot fallback.
- **Coin Metrics** supplies daily inputs for the on-chain calculations. MVRV and its Z-score use a live-price estimate based on the latest daily snapshot. Realized price and the Puell Multiple are derived from daily data, not live measurements.
- **Alternative.me** supplies the daily Crypto Fear & Greed Index. Checking the dashboard more often does not make daily source data newer.

GitHub Actions publishes `status.json` to the `status` branch about every 15 minutes. Timing can vary. The feed provides a timestamp and event flags; this repository does not send texts.

## Run locally

Run `python3 -m http.server 8000` from the repo root and open `http://localhost:8000`. The dashboard has no build step. With Node.js 20, run `node scripts/check.mjs` for a local status snapshot or `node scripts/backtest.mjs` to check selected historical dates. That historical check leaves out Fear & Greed and is not a trading performance test.
