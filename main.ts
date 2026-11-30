// Buy-and-hold with a trailing stop, long only, one symbol (CBBTC).
//
// Why this shape: the dev window is choppy and range-bound (ends +0.17%, swings
// -1.55% to +2.81%). Buying unconditionally on the first tradeable batch loses
// here (-$2.77): warm-up ends at a local high and the window ends lower. So the
// entry waits for a dip: it buys only when the close is 0.5% below its 240-bar
// SMA, then holds with the same downside protection as v2 -- a 3% trailing stop
// exits on a real drop, a 5% hard stop caps the loss, and a re-entry on a new
// high above the peak gets back in if the uptrend resumes. On this dev window
// the dip entry makes +$6.24 (grade-local, process driver).
//
//   - Entry: the whole equity on the first batch (after warm-up) whose close is
//     0.5% below the 240-bar SMA (a dip, not a local high). Fallback: if no dip
//     has come after 1,200 tradeable batches, buy anyway, so the entry always
//     makes at least one trade even in a strong uptrend that never dips.
//   - Trailing stop: while holding, track the highest close since entry; exit if
//     a close falls 3% below it.
//   - Hard stop: exit if the position is worth 5% under its cost.
//   - Re-entry: after a stop exit, re-enter if a close makes a new high above the
//     peak the stop was measured from (the uptrend resumed), and is on a dip.
//   - Position: the whole equity (one symbol), capped by caps.max_weight_bps.
//   - Slippage cap 100 bps per order.
//
// Laid out like an entrant's repository: the grader runs `node /bot/main.ts` with this
// directory mounted at /bot; vendor/makefun-bars.ts is a byte-identical copy of
// bars/sdk/makefun-bars.ts.

import { BPS, runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

/** Trailing stop: exit when the close is this far below the highest close since entry. */
const TRAIL_BPS = 300;
/** Hard stop: exit when the position is worth this far under its cost. */
const STOP_BPS = 500;
const MAX_SLIPPAGE_BPS = 100;
/** Long SMA window for the dip-entry filter. */
const SMA_BARS = 240;
/** Buy only when close is this far below the SMA (a dip). */
const DIP_BPS = 50;
/** Fallback: buy anyway after this many tradeable batches with no dip. */
const FALLBACK_BATCHES = 1200;
/** Recent closes, oldest first, for the SMA. */
const closes: number[] = [];

/** Highest close seen while holding; after a stop exit, the peak the stop was measured from. */
let peak: number | null = null;
/** True once the bot has bought (so it does not buy twice without an exit between). */
let bought = false;
/** Tradeable batches seen since warm-up ended. */
let batches = 0;

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    batches++;
    const { caps, fees } = state.hello;
    const symbol = state.hello.symbols[0].symbol;
    const bar = batch.bars.find((b) => b.symbol === symbol);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    closes.push(close);
    if (closes.length > SMA_BARS) closes.shift();
    const sma = closes.length >= SMA_BARS ? closes.reduce((a, b) => a + b, 0) / closes.length : null;
    const dip = sma !== null && close * 10000 <= sma * (10000 - DIP_BPS);
    const held = state.positions.get(symbol);

    // Re-entry: after a stop exit, a new high above the old peak means the uptrend resumed.
    if (held === undefined && bought && peak !== null && close > peak && dip) {
      peak = close;
      bought = true;
      return buyOrder(state, symbol);
    }
    // First entry: buy on a dip below the 240-bar SMA; if no dip has come after
    // 1,200 tradeable batches, buy anyway so the entry makes at least one trade.
    if (held === undefined && !bought && (dip || batches >= FALLBACK_BATCHES)) {
      peak = close;
      bought = true;
      return buyOrder(state, symbol);
    }
    if (held === undefined) return [];

    // Holding: update the peak, then check the stops.
    if (peak === null || close > peak) peak = close;
    const value = state.value(symbol, held.qty);
    const trailHit = close * 10000 <= peak * (10000 - TRAIL_BPS);
    const stopHit = value * 10000n <= BigInt(held.cost) * BigInt(10000 - STOP_BPS);
    if (trailHit || stopHit) {
      // Keep peak as the re-entry threshold (a new high above it re-enters).
      return [{ side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];

    function buyOrder(st: BarsState, sym: string): (SellInput | BuyInput)[] {
      const stake = st.equity;
      const byWeight = (BigInt(caps.max_weight_bps) * st.equity) / BPS;
      let slice = stake < byWeight ? stake : byWeight;
      if (st.cash < slice) slice = st.cash;
      if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) return [];
      return [{ side: 'buy', symbol: sym, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
  },
});
