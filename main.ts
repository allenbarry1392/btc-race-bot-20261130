// Buy-and-hold with a trailing stop, long only, one symbol (CBBTC).
//
// Why this shape: the dev window is a choppy uptrend (+3.6% over 24h, per-minute
// noise ~0.08%). Active trading loses to fees and whipsaw on it: the kit's EMA(8)/
// EMA(21) baseline loses 11% (76 trades), and a slower EMA(60)/EMA(240) version
// still loses (its trend exits fire on noise). The only baseline that makes money
// is buy-and-hold (+$32). So this bot buys once, early, and holds -- but unlike
// plain buy-and-hold it protects the downside, which is what the unseen race
// window punishes: a 3% trailing stop exits on a real drop, and a re-entry on a
// new high gets back in if the uptrend resumes.
//
//   - Entry: the whole equity on the first batch it can trade on (after warm-up).
//   - Trailing stop: while holding, track the highest close since entry; exit if
//     a close falls 3% below it.
//   - Hard stop: exit if the position is worth 5% under its cost.
//   - Re-entry: after a stop exit, re-enter if a close makes a new high above the
//     peak the stop was measured from (the uptrend resumed). No re-entry after a
//     plain hold; the bot holds to the end otherwise.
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

/** Highest close seen while holding; after a stop exit, the peak the stop was measured from. */
let peak: number | null = null;
/** True once the bot has bought (so it does not buy twice without an exit between). */
let bought = false;

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    const { caps, fees } = state.hello;
    const symbol = state.hello.symbols[0].symbol;
    const bar = batch.bars.find((b) => b.symbol === symbol);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    const held = state.positions.get(symbol);

    // Re-entry: after a stop exit, a new high above the old peak means the uptrend resumed.
    if (held === undefined && bought && peak !== null && close > peak) {
      peak = close;
      bought = true;
      return buyOrder(state, symbol);
    }
    // First entry: buy on the first batch it can trade on.
    if (held === undefined && !bought) {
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
