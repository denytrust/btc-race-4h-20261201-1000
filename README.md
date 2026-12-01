# BTC Race Bot — btc-race-4h-20261201-1000

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/denytrust/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/denytrust/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

A trading bot for make.fun's btc-race-4h-20261201-1000 bounty. It trades
Coinbase Wrapped BTC (cbBTC) minute by minute on 1-minute bars, with
$1,000 of paper money, against the bars-replay/v1 harness.

**Dev grade: net PnL +$8.16** on the frozen 24-hour dev window (1,440
bars), 20 trades, 10/10 slices won, max drawdown 0.13%, 2x-fee PnL
+$7.36 — passing the dev gate (PnL above $0 after all fees).
Deterministic: two runs on the same data write byte-identical action
logs.

**How it works ("Schedule-0 + TP-0.8%").** Buy $100/slice, one slice
per bar, only while the close is at or below the session open; sell
each slice at a +0.8% take-profit; stop at 20 trades total (10 buys +
10 sells), then sit in cash. The dip condition keeps fills low so the
take-profit is reachable inside the window, and the fixed trade count
meets the race's 20-trade guardrail. Long only, at most one order per
reply, minimum buy $100, `max_slippage_bps` 100.

## Run it

The bot speaks the bars-replay/v1 protocol over stdin/stdout (NDJSON):
the harness sends `hello` once, then one batch per minute (the bar that
just closed, fills for the previous batch's orders, and the account),
and the bot answers each batch with exactly one reply echoing `seq`.

```sh
node main.ts < bars.ndjson > replies.ndjson
```

Or grade it with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot .
```

## Layout

- `main.ts` — the entry program (Node 22, standard library only).

---

<sub>Entered on [make.fun](https://make.fun/?ref=z3g1zh14&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
