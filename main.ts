// Concept C v2 — "Schedule-0 + TP-0,8%" (btc-race-4h-20261201-1000)
// Buy $100/slice, 1 slice per bar, ONLY while close <= session open
// (X=0 exactly as the probe engine `run_window` in research/backtest_grid.py:
// close_k * 10000 <= session_open * 10000). Max 10 buys total.
// Sell each slice when close >= fill price x 1.008 (TP +0.8% per slice).
// Stop at 20 trades total (10 buys + 10 sells), then sit in cash.
// v1 bought unconditionally from bar 0 and filled b7-b9 at $59.370-$59.461,
// whose TP thresholds sat above H1's highest close ($59.809) -> only 17
// trades in H1 and in the first 240 bars. This gate is the one-line fix.
// Validated 2 Des 2026 ~03:55 WITA: grade-local FULL +$8.164518 / 20 trades
// / 10/10 slices / DD 0.1280% / 2x-fee +$7.357005 — probe (+$8.16) reproduced
// to the cent; split-half H1 +$8.164518/20, H2 +$7.222792/20, first-240
// +$8.164518/20 (see v2/TEST-REPORT.md).
// Deterministic: no wall clock, no randomness. Long only, $1,000 paper.
// Protocol: agent-fun/bars-replay/v1, NDJSON stdin/stdout.
import * as readline from "node:readline";

const SLICE_USD = 100n; // $100 per slice
const MAX_BUYS = 10; // at most 10 buy lots, ever
const TP_NUM = 1008n; // TP +0.8%: close * 1000 >= fillPrice * 1008
const TP_DEN = 1000n;
const MAX_SLIPPAGE_BPS = 100; // max observed open-vs-close gap is 24.9 bps

type Lot = {
  idx: number;
  state: "pending" | "open" | "sold";
  fillPrice: bigint; // price_scale units, from the fill
  qty: bigint; // qty_scale units, from the fill
  sellSent: boolean;
};

let symbol = "CBBTC";
let quoteScale = 6;
let priceScale = 5;
let qtyScale = 8;
let notional = 100000000n; // $100 in quote units, set from hello
let lastClose: bigint | null = null;
let sessionOpen: bigint | null = null; // open of the window's first bar
let cash = 0n;
const lots: Lot[] = [];

function valueQuoteUnits(qty: bigint, price: bigint): bigint {
  // qty (10^-qtyScale) * price (10^-priceScale) -> quote units (10^-quoteScale)
  return (qty * price) / 10n ** BigInt(qtyScale + priceScale - quoteScale);
}

function processFills(fills: any[]): void {
  for (const f of fills || []) {
    if (f.status !== "filled") {
      // Rejected order: free the slot so it can be retried next bar.
      if (typeof f.client_id === "string" && f.client_id.startsWith("b")) {
        const idx = Number(f.client_id.slice(1));
        const i = lots.findIndex((l) => l.idx === idx && l.state === "pending");
        if (i >= 0) lots.splice(i, 1);
      }
      if (typeof f.client_id === "string" && f.client_id.startsWith("s")) {
        const idx = Number(f.client_id.slice(1));
        const lot = lots.find((l) => l.idx === idx && l.state === "open");
        if (lot) lot.sellSent = false;
      }
      continue;
    }
    if (typeof f.client_id !== "string") continue;
    if (f.client_id.startsWith("b")) {
      const idx = Number(f.client_id.slice(1));
      const lot = lots.find((l) => l.idx === idx && l.state === "pending");
      if (lot) {
        lot.state = "open";
        lot.fillPrice = BigInt(f.price);
        lot.qty = BigInt(f.qty);
      }
    } else if (f.client_id.startsWith("s")) {
      const idx = Number(f.client_id.slice(1));
      const lot = lots.find((l) => l.idx === idx && l.state === "open");
      if (lot) {
        lot.state = "sold";
        lot.sellSent = false;
      }
    }
  }
}

function decide(): any[] {
  const orders: any[] = [];
  if (lastClose === null) return orders;

  // --- sells first: TP +0.8% per open lot -------------------------------
  // Harness rule: a sell must be worth >= $100 at the latest close unless
  // it empties the position (below_min_notional). At TP the lot is worth
  // ~$100.63, so this guard almost never binds — but it mirrors the rule
  // exactly and keeps a rejected sell from looping.
  const openLots = lots.filter((l) => l.state === "open" && !l.sellSent);
  const openCount = lots.filter((l) => l.state === "open").length;
  for (const lot of openLots) {
    if (lastClose * TP_DEN < lot.fillPrice * TP_NUM) continue;
    const worth = valueQuoteUnits(lot.qty, lastClose);
    const emptiesPosition = openCount === 1;
    if (worth < notional && !emptiesPosition) continue;
    orders.push({
      side: "sell",
      client_id: "s" + lot.idx,
      symbol,
      qty: lot.qty.toString(),
      max_slippage_bps: MAX_SLIPPAGE_BPS,
    });
    lot.sellSent = true;
  }

  // --- buys: 1 slice per bar, ONLY while close <= session open (X=0) ----
  // The probe engine buys only when close_k <= open of the window's first
  // bar. Without this gate v1 filled b7-b9 above the session open and their
  // TP thresholds cleared H1's highest close, stranding 3 lots.
  if (
    sessionOpen !== null &&
    lastClose <= sessionOpen &&
    lots.length < MAX_BUYS &&
    cash >= notional
  ) {
    const idx = lots.length;
    orders.push({
      side: "buy",
      client_id: "b" + idx,
      symbol,
      notional_quote_units: notional.toString(),
      max_slippage_bps: MAX_SLIPPAGE_BPS,
    });
    lots.push({ idx, state: "pending", fillPrice: 0n, qty: 0n, sellSent: false });
  }
  return orders;
}

async function main(): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  for await (const line of rl) {
    if (!line.trim()) continue;
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    if (msg.type === "hello") {
      symbol = msg.symbols?.[0]?.symbol ?? symbol;
      priceScale = msg.symbols?.[0]?.price_scale ?? priceScale;
      qtyScale = msg.symbols?.[0]?.qty_scale ?? qtyScale;
      quoteScale = msg.capital?.quote_scale ?? quoteScale;
      notional = SLICE_USD * 10n ** BigInt(quoteScale);
      cash = BigInt(msg.capital?.quote_units ?? "0");
    } else if (msg.type === "batch") {
      const bars = msg.bars || [];
      if (bars.length > 0) {
        // Anchor the buy gate on the window's first bar open, once.
        if (sessionOpen === null) sessionOpen = BigInt(bars[0].o);
        lastClose = BigInt(bars[bars.length - 1].c);
      }
      if (msg.account) cash = BigInt(msg.account.cash_quote_units ?? "0");
      processFills(msg.fills || []);
      const orders = decide();
      process.stdout.write(
        JSON.stringify({ type: "reply", seq: msg.seq, orders }) + "\n",
      );
    } else if (msg.type === "done") {
      break;
    }
  }
}

main().catch(() => process.exit(1));
