# On-chain payout data (HyperEVM + the existing chains)

No new runtime, no new dependencies. HyperEVM is one more entry in the existing payout indexer:

```
firms.json (payoutWallets) ─┐
chains.json (hyperevm)      ├─► node payouts.js ─► payouts.json (published feed)
payouts-state.json (cursors)┘                      payouts-state.json (incremental state)
                                                   └─► node build.js ─► firms/*.html, llms-full.txt, …
```

Carrot Funding is the first HyperEVM firm. Everything else is data.

## Run it locally

```bash
node payouts.js                                   # all firms (needs ETHERSCAN_API_KEY / HELIUS_API_KEY for those chains)

# Only one firm, written somewhere that is NOT the repo (safe to try):
PAYOUTS_ONLY="Carrot Funding" PAYOUTS_OUT_DIR=/tmp/onchain node payouts.js
node --test                                       # unit tests, including the HyperEVM receipt-check test
```

HyperEVM needs no API key. Arbitrum and Ethereum need `ETHERSCAN_API_KEY` (free tier; already used for every
other Arbitrum wallet). The first HyperEVM run backfills from the wallet's `startBlock` (about 3-7 minutes for
Carrot), later runs are incremental (about 5 seconds, they re-read `marginBlocks` of overlap).

## Add a firm (or a wallet)

1. Add `payoutWallets` to the firm in `firms.json`:

   ```json
   { "chain": "hyperevm", "address": "0x…", "role": "payout", "label": "Payout wallet",
     "source": "published", "sourceUrl": "https://firm.example/docs/transparency",
     "tokens": ["USDC"], "startBlock": 42000000 }
   ```

   - `role`: `payout` (outflows to non-firm addresses count as paid out), `reserve` (balance and flows only),
     `internal` (exclusion only: multisigs, hedging wallets, yield venues the firm owns).
   - `source`: `published` (the firm lists it) or `inferred` (we saw it send payouts; put the proof in `evidence`).
   - `startBlock`: where lifetime totals start. Pick a block just before the wallet's first activity.
     Block timestamps: HyperEVM makes about 1 block per second (block 42,000,000 = 2026-08-01).
2. `chain` must exist in `chains.json` (`hyperevm`, `arbitrum`, `base`, `ethereum`, `solana`). A new EVM chain needs
   `rpcUrls`, `maxRange`, `marginBlocks`, explorer URL templates and **verified** token contracts (check them in
   the issuer's docs, e.g. Circle's USDC address list, and with `symbol()`/`decimals()` on-chain).
3. Optional cross-checks: `payoutChecks` (see Hypernova) against a firm's own public stats or DefiLlama.
4. `node payouts.js`, `node build.js`, `node --test`, commit. The firm page, `payouts.json` and
   `llms-full.txt` pick it up.

## What is fetched and how it is verified

- ERC-20 `Transfer` logs to and from each wallet for the tokens in `tokens` (USDC `0xb883…630f` is Circle's official
  HyperEVM address, USDT0 `0xB8CE…5ebb` matches Hyperliquid's own USDT0 token record). Lookalike tokens (for
  example a fake "UṢDC") are ignored because only the configured contract addresses are read.
- Token balance via `eth_call balanceOf`.
- `chains.json` → `hyperevm.rpcUrls` are the canonical public nodes (1000-block `eth_getLogs` cap, aggressive
  rate limits, rotated on failure). `bulkLogRpc` is a third-party node that allows 100,000-block windows, which
  makes backfills about 100x cheaper. It is **discovery only**: each transfer is re-checked on the canonical nodes
  with `eth_getTransactionReceipt` (status 1 and an identical log). A bad bulk node can hide transfers but cannot
  invent them. The result is recorded per wallet in `payouts.json` as
  `verification: { method, transactions, verified, rejected, unverifiable, status, checkedAt }` with
  `status` one of `verified`, `partial` (some transfers have no receipt on any canonical node, for example
  system-level mints, or more than `maxVerifyTxs` transactions), `rejected-some`.
  Unverified transfers are dropped, never counted.
- Explorer links come from `chains.json` (`addressUrl`, `txUrl` → hyperevmscan.io). Etherscan V2's free tier does
  not cover chain 999 ("Free API access is not supported for this chain"), which is why this uses RPC.

## Data flow into the site

`payouts.js` writes `payouts.json` (public feed, compact) and `payouts-state.json` (cursors, daily buckets,
31-day transfer window). `build.js` reads `payouts.json` and renders the "Paid to traders onchain" lines on each
firm page, the cross-check warnings and `llms-full.txt`. Nothing is fetched in the browser.

## GitHub Actions

`.github/workflows/onchain-refresh.yml` runs every 6 hours and on demand. It fetches `carrot.json`, then
indexes payout wallets. It then rebuilds, runs the tests and commits
to `main`, which publishes the site. `payout-guard.js` holds back data that looks wrong (totals that fall or jump, a
firm that appears or disappears): it waits in one PR (`bot/onchain-refresh`) until a person merges or closes it.
Expect that PR after changing a wallet's config. Runs that only move timestamps are skipped. `refresh.yml` does not index payouts.

## Carrot Funding (HyperEVM and Arbitrum)

The inferred sender `0x4aab…2571` and the published executor `0x77f2…c85e` are `payout` wallets on both
`hyperevm` and `arbitrum`. The vault custody contract is a reserve. The multisig, integrations, hedging EOA,
Felix USDC vault (`0x8a86…ea27`), HyperLend USDC pool (`0x00a8…1a8b`) and its aToken (`0x744e…885b`) are
`internal`, as are the Across Spoke Pool (`0x35e6…0e04`), Circle's HyperEVM deposit wallet (`0x6b9e…0a24`),
Carrot's vCFT token (`0x7890…485b`), and the treasury-style EOA `0xd474…4dc3` (the 2026-09-23 USDC to that
address is not a trader payout). 

`carrot.js` reads `https://api.carrotfunding.io/transparency/payouts` (no key) into `carrot.json`. `payoutChecks`
compares those daily totals with the on-chain payouts. The on-chain total also includes USDC that left the
payout wallets and is not on Carrot's list.

Arbitrum uses the existing Etherscan V2 provider (`ETHERSCAN_API_KEY`). USDC is `0xaf88…5831` from `chains.json`.
A transfer is one payout on one chain. The same trader address paid on both chains counts once as a recipient
and twice as an amount. Moves between Carrot's own addresses are internal on either chain.

## Known limits

- Public RPC rate limits: the indexer retries and rotates nodes, but a very large first backfill can take a while.
- On-chain transfers out of a payout wallet count as payouts. Carrot's own list is a subset of that, so the
  indexed lifetime is higher than the figure on Carrot's dashboard. The firm page says so.
- Capital held on HyperCore (Hyperliquid's L1) is not read by this fetcher. Carrot's stated vault size is not
  the USDC balance of the published custody contract.
- `refresh.yml` runs `dune.js` and `watch.js` (Payout Watch) daily. The 6-hourly workflow shares its
  `daily-refresh` concurrency group, so they do not overlap. Payout Watch still runs only daily, on the
  payouts.json that is already on `main`.
