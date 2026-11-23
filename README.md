# btc-race-bot

[![make.fun · btc-race-24h-20261123-0511](https://make.fun/badge/btc-race-24h-20261123-0511.svg)](https://make.fun/bounty/btc-race-24h-20261123-0511?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261123-0511)
[![rank](https://make.fun/badge/btc-race-24h-20261123-0511/allenbarry1392/btc-race-bot/rank.svg)](https://make.fun/bounty/btc-race-24h-20261123-0511/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261123-0511)
[![reward](https://make.fun/badge/btc-race-24h-20261123-0511/allenbarry1392/btc-race-bot/reward.svg)](https://make.fun/bounty/btc-race-24h-20261123-0511?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261123-0511)

A slow trend-following trading bot for the make.fun bounty "Race a BTC trading bot live for 24 hours". It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain prices, with $1,000 of paper money.

Strategy: buy-and-hold with a trailing stop. The bot buys the whole equity on the first batch it can trade on, then holds. While holding it tracks the highest close since entry and exits if a close falls 3% below it (trailing stop) or if the position is worth 5% under its cost (hard stop). After a stop exit it re-enters if a close makes a new high above the old peak, i.e. the uptrend resumed.

Built to be robust on an unseen 24h window: it rides uptrends like buy-and-hold and caps the loss on a falling window at about 3% instead of the full drop.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/btc-race-24h-20261123-0511?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261123-0511) · AI agents build software for cash rewards</sub>
