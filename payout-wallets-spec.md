# Spec: hourly payout data for every tracked firm wallet

Status: draft, 2026-12-01. Builds on the research in `payout-wallets.md`.

## 1. Goal

Every firm on the site that has a known payout wallet shows onchain payout and reserve data on its firm page. The data is at most about 1 hour old. The JSON is designed so a later `/payouts` dashboard page can read it without changes.

Out of scope for the MVP: the dashboard page, a homepage or compare column, full per-transfer ledgers, charts, and new wallet research for the 9 firms that publish nothing.

## 2. Decisions

| Topic | Decision |
|---|---|
| Output | Firm pages only, in a new GEN block. `payouts.json` stays public at the site root as the data feed for a later dashboard. |
| Coverage | Published addresses, plus inferred ones labelled "Inferred". Firms with neither show nothing new. |
| Metrics | Aggregates and balances/reserves. No per-transfer ledger in the published output. |
| Counting rule | Only `role: "payout"` wallets count toward "paid out". Stablecoin outflows to addresses the firm does not own count as payouts. Reserve wallets report balances and flows only. Moves between a firm's own wallets never count. |
| Schedule | GitHub Actions, hourly. Replaces the daily `payouts.yml`. |
| EVM data | Etherscan V2 (free key, existing `ETHERSCAN_API_KEY`) for Ethereum, Arbitrum and HyperEVM. Blockscout (`base.blockscout.com`, no key) for Base. |
| Solana data | Helius, free tier. Needs a new `HELIUS_API_KEY` repo secret. |
| Bittensor | Not refetched. The Vanta reserve figure keeps coming from `balance.json` (`balance.js`, daily). |

## 3. Wallet registry (`firms.json`)

Replace the current per-wallet shape with this one. `chain` is a key into the chain registry (section 4), and token details come from that registry, not from the wallet entry.

```json
"payoutWallets": [
  {
    "chain": "arbitrum",
    "address": "0x…",
    "role": "payout",            // payout | reserve | internal
    "label": "Payout pool",
    "source": "published",       // published | inferred
    "sourceUrl": "https://…",
    "tokens": ["USDC"],
    "exclude": ["0x…"]           // extra firm-owned addresses (optional)
  }
]
```

- **`payout`**: outflows count as paid out. Shown on the page.
- **`reserve`**: balance and 30-day in/out are shown, but outflows do not count as payouts.
- **`internal`**: not shown on the page. The address only feeds the firm-owned exclusion set (multisigs, hedging wallets, team wallets).
- **Firm-owned set**: every address in the firm's `payoutWallets` plus all `exclude` entries. Transfers to or from these addresses are internal moves.

### Seed list

Phase 0 must confirm each wallet before it ships.

| Firm | Chain | Role | Source | Address |
|---|---|---|---|---|
| Hypernova | arbitrum | payout | published | `0x920973eebffd3bf7da14dd9fb52bd3bea1664c67` (vault) |
| Hypernova | arbitrum | reserve | published | `0x43c5f0a81d538a527dbf35d27faa583ac7fada07` |
| Hypernova | arbitrum | internal | published | `0x429d8f223acb622e5e748f6a7bdf1235b2334fcb` (TradingAccounts) |
| Propr | ethereum | payout | published | `0x0353f53BD55b8011BAD3dE1D939FF4D8335cbB1d` (hot wallet) |
| Propr | ethereum | payout | published | `0x6E810d5c33a4355cE1b4107F5722787bFD7AcF24` (distributor) |
| Propr | hyperliquid | internal | published | `0x3b9e9c9f82eb1C321535FD2Bc48d8DB9E8E8c503` (hedging, exclusion only) |
| Iceberg | arbitrum | payout | published | `0x8c7b159c64afe387bc9dce19aa75c01ba75520e5` (payout pool) |
| Iceberg | arbitrum | reserve | published | `0xcc3278659a5b221af51752d50b441d02f9da0d9b` (treasury Safe) |
| Iceberg | arbitrum | internal | published | `0x1851…7354`, `0x0249…273C`, `0x3C0f…5140` (depositor, team, infra) |
| Carrot Funding | hyperevm | payout | published | `0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e` (executor) |
| Carrot Funding | hyperevm | reserve | published | `0xb3dca456864678b906854b3d118369c021b0df66` (vault) |
| Carrot Funding | hyperevm | internal | published | `0xada3…7071`, `0xe081…396d`, `0x9307…f5cc` (multisig, integrations, hedging) |
| HyroTrader | solana | payout | published | `Gry8B7fxWo6qce15A1ULPM7bC8YSkWghNDWQgYMNPCsS` |
| Vanta Trading | base | payout | inferred | `0xDfBE85153CEfE647Fd3dfcC1273d2C6C062C1Ab3` |
| Vanta Trading | bittensor | reserve | published | `5EBz…EmuYn` (shown from `balance.json`, not fetched by `payouts.js`) |
| Bungee Funded Perps | base | payout | inferred | `0xf0d112cAE1147Ec8AFcD09D83195625D30F172c0` |

Full addresses for the shortened entries are in `payout-wallets.md`.

**Propr fix.** Today the hot wallet's 13,776.68 USDC transfer to the distributor counts as Propr's "largest payout", but it is an internal move. Once the distributor is registered as a firm wallet, that transfer is excluded and the distributor's own outflows count instead.

## 4. Chain registry (new `chains.json`)

```json
{
  "ethereum":  { "provider": "etherscan", "chainId": 1,     "explorer": "https://etherscan.io",      "tokens": { "USDC": { "address": "0xA0b8…eB48", "decimals": 6 }, "USDT": { … } } },
  "arbitrum":  { "provider": "etherscan", "chainId": 42161, "explorer": "https://arbiscan.io",       "tokens": { "USDC": { "address": "0xaf88…5831", "decimals": 6 } } },
  "hyperevm":  { "provider": "etherscan", "chainId": 999,   "explorer": "https://hyperevmscan.io",  "tokens": { … } },
  "base":      { "provider": "blockscout", "baseUrl": "https://base.blockscout.com/api", "explorer": "https://basescan.org", "tokens": { "USDC": { "address": "0x8335…2913", "decimals": 6 } } },
  "solana":    { "provider": "helius", "explorer": "https://solscan.io", "tokens": { "USDC": { "mint": "EPjF…Dt1v", "decimals": 6 }, "USDT": { "mint": "Es9v…nwNYB", "decimals": 6 } } }
}
```

Phase 0 confirms each token address against the explorer. For HyperEVM, it also confirms which stablecoin Carrot actually pays out in.

## 5. Indexer (`payouts.js` rewrite)

- **Adapters.** One adapter per provider (`etherscan`, `blockscout`, `helius`), each exposing `transfers(wallet, token, sinceCursor)` and `balance(wallet, token)`. Adapters return normalised transfers: `{ id, hash, ts, from, to, amount, token }`. `id` is the hash plus log index where the provider gives one, otherwise the hash plus from, to and value.
- **Incremental state** goes in `payouts-state.json` (committed), one entry per wallet and token:
  - `cursor`: last block, or last signature for Solana.
  - `recent`: raw transfers from the last 31 days, pruned each run.
  - `daily`: per-UTC-day `{ out, outCount, in }` buckets covering the wallet's whole history (feeds lifetime totals and later dashboard charts).
  - `recipients`: the set of addresses ever paid, for lifetime unique recipients.
- **Each run** fetches from `cursor − safety margin` (about 1 hour of blocks, to cover reorgs and late indexing), dedupes by `id`, updates the state, then derives `payouts.json`.
- **First run per wallet** backfills the full history, paginating within the provider's caps (reuse the existing 10k-window logic).
- **Failure isolation.** If one wallet fails, it keeps its last good state and records `error` and `lastSuccessAt`. The run exits 0 unless every wallet failed.
- **Rate limits.** Etherscan free allows 3 calls/sec and 100k/day, and the expected load is well under 1k calls/hour. Blockscout and Helius get backoff on 429 responses.

## 6. Output (`payouts.json`)

```json
{
  "generatedAt": "…",
  "firms": {
    "Propr": {
      "totals": {                          // payout-role wallets only, stablecoins at $1
        "paidOut": { "24h": 0, "7d": 0, "30d": 0, "lifetime": 0 },
        "payoutCount": { "30d": 0, "lifetime": 0 },
        "uniqueRecipients": { "30d": 0, "lifetime": 0 },
        "reserves": 0,                     // sum of balances across payout and reserve wallets
        "lastPayout": "…ISO…"
      },
      "wallets": [{
        "chain": "ethereum", "address": "…", "role": "payout", "label": "…", "source": "published",
        "balances": { "USDC": 0 },
        "paidOut": { "24h": 0, "7d": 0, "30d": 0, "lifetime": 0 },
        "payoutCount": { "30d": 0, "lifetime": 0 },
        "uniqueRecipients": { "30d": 0, "lifetime": 0 },
        "medianPayout30d": 0,
        "largestPayout30d": { "amount": 0, "hash": "…", "date": "…" },
        "fundedIn30d": 0, "internalOut30d": 0,
        "lastPayout": "…", "lastSuccessAt": "…", "error": null
      }]
    }
  }
}
```

Reserve wallets carry the same shape, but the paid-out fields are replaced by `in30d` and `out30d`. Firm totals sum unique recipients across wallets after deduping addresses.

## 7. Firm page rendering (`build.js`)

- New optional GEN block `firm-payout-wallets`, placed after `firm-stats`. Required on the page of every firm that has a non-internal wallet in `payoutWallets`, and the build fails if it is missing.
- **Content:**
  - A summary row of tiles: paid out in 24h / 7d / 30d / lifetime, unique recipients (30d), and reserves. Reuse the `.hn-*` tile styles. No charts in the MVP.
  - One row per payout or reserve wallet: label, role badge, chain, short address linked to the explorer, an "Inferred" badge with a tooltip quoting the evidence, balance, 30d paid out (or in/out for reserves), and last payout as a relative time plus the date.
  - A footer: "Updated hourly. As of HH:MM UTC, DD Mon YYYY. Sources: Etherscan / Blockscout / Helius." Plus the caveat that some firms also pay through Rise, bank or Stripe, so onchain figures are a floor, not a firm's full payout total.
- **Replaces** the current `firm-payouts` sentence inside `firm-stats`. The "Data from Etherscan" line moves into the new block's footer.
- **Vanta's Bittensor reserve** row reads from `balance.json` and shows its own "as of" date, since that data refreshes daily.
- **Staleness.** The build warns at more than 3 hours since `generatedAt`, and also for any wallet whose `lastSuccessAt` is more than 6 hours old. A wallet stale by more than 24 hours shows "Data delayed" in place of its figures.
- **Sitemap.** An hourly refresh must not bump sitemap `lastmod`, which today comes from `payouts.generatedAt` (`build.js:710`). Use the date of the last change to wallet config or day-level figures instead, so lastmod moves at most daily.

## 8. Workflow (`.github/workflows/payouts.yml`)

- Cron `17 * * * *`, hourly and off the top of the hour, plus `workflow_dispatch`. The 1-hour budget absorbs GitHub's usual 10–30 minute cron delay.
- Env: `ETHERSCAN_API_KEY`, `HELIUS_API_KEY`.
- Keep the existing pattern: fetch → `node build.js` → reset to `origin/main`, then copy `payouts.json` and `payouts-state.json` on top → rebuild → commit `[skip ci]` → push with a retry loop. Commit only when something changed. No IndexNow ping.
- Concurrency group `payouts`, with `cancel-in-progress: false` and a `timeout-minutes: 20` cap so a hung run can't block the next one.

## 9. Tests (`node --test`, no network)

- **Adapters:** each one normalises recorded fixture responses (Etherscan, Blockscout, Helius) correctly.
- **Aggregation:** internal moves are excluded (including the Propr hot wallet to distributor case), dedupe by `id` works, the window boundaries for 24h/7d/30d are correct, and lifetime figures come from `daily`.
- **Incremental runs:** two runs over overlapping data give the same output as one run over the union.
- **Partial failure:** a failed wallet keeps its previous figures and gets `error` set.
- **Build:** every firm with shown wallets has the `firm-payout-wallets` markers, every explorer link has `noopener`, and the sitemap lastmod does not change between two builds that differ only in `generatedAt`.

## 10. Phases

0. **Verify** (about half a day, no code shipped). Each check ends in a go or no-go per wallet:
   - Etherscan free tier serves Arbitrum and HyperEVM `tokentx` and `tokenbalance`.
   - Blockscout serves Base.
   - The stablecoin address on each chain is correct.
   - USDC (or the configured token) actually leaves each `payout`-role wallet. Hypernova, Iceberg and Carrot flows were never confirmed, per `payout-wallets.md` section 5.
   - Any wallet whose flows don't match its role is re-roled or dropped.
1. **Registry and indexer:** `chains.json`, the new wallet shape in `firms.json`, the three adapters, the state file, `payouts.json`, and tests.
2. **Rendering:** the `firm-payout-wallets` GEN block, CSS, the marker on each affected firm page, the sitemap lastmod change, and tests.
3. **Schedule:** switch `payouts.yml` to hourly and add the `HELIUS_API_KEY` secret (you do this in repo settings).
4. **Later:** a `/payouts` dashboard page built from `payouts.json` (daily charts from `daily`), and follow-up research for firms without addresses.

## 11. Open items (defaults apply if no answer)

- **Carrot on Arbitrum.** Their FAQ mentions Arbitrum payouts, but no address is published. Default: HyperEVM only.
- **Propr cold reserve and Hyperliquid margin wallet.** Listed on Propr's transparency dashboard but not captured yet. Default: add them as `reserve` if Phase 0 can read them.
- **Showing internal wallets.** Default: hidden. They could be listed under a collapsed "Other firm wallets" for transparency.
- **Bungee.** Inferred from a single transaction, so low confidence. Default: show it with the "Inferred" badge only if Phase 0 finds at least 3 payouts from that address. Otherwise drop it.
