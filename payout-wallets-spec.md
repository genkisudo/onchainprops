# Spec: hourly payout data for every tracked firm wallet

Status: draft, 2026-12-01, double-checked against live chain data the same day (see section 12). Builds on the research in `payout-wallets.md`.

## 1. Goal

Every firm on the site that has a known payout wallet shows onchain payout and reserve data on its firm page. The data is at most about 1 hour old. The JSON is designed so a later `/payouts` dashboard page can read it without changes.

Out of scope for the MVP: the dashboard page, a homepage or compare column, full per-transfer ledgers, charts, and new wallet research for the 9 firms that publish nothing.

## 2. Decisions

| Topic | Decision |
|---|---|
| Output | Firm pages only, in a new GEN block. `payouts.json` stays public at the site root as the data feed for a later dashboard. |
| Coverage | Published addresses, plus inferred ones labelled "Inferred". Firms with neither show nothing new. |
| Metrics | Aggregates and balances/reserves. No per-transfer ledger in the published output. |
| Counting rule | Only `role: "payout"` wallets count toward "paid out". Stablecoin outflows to addresses the firm does not own count as payouts. Reserve wallets report balances and flows only. Moves between a firm's own wallets never count. Zero-value and address-poisoning transfers never count (section 5). |
| Schedule | GitHub Actions, hourly. Replaces the daily `payouts.yml`. |
| EVM data | Etherscan V2 (free key, existing `ETHERSCAN_API_KEY`) for Ethereum, Arbitrum and HyperEVM. All three are free tier per Etherscan's `/v2/chainlist`; Base is "Paid Plan required". Base uses keyless public RPC `eth_getLogs` (`base-rpc.publicnode.com`, which accepts 50k-block ranges). Blockscout was dropped: its API served a Cloudflare challenge page (HTTP 403) to scripted requests. |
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
| Hypernova | arbitrum | payout | published, flows confirmed | `0x920973eebffd3bf7da14dd9fb52bd3bea1664c67` (vault) |
| Hypernova | arbitrum | reserve | published, flows confirmed | `0x43c5f0a81d538a527dbf35d27faa583ac7fada07` (tops up the vault) |
| Hypernova | arbitrum | internal | published | `0x429d8f223acb622e5e748f6a7bdf1235b2334fcb` (TradingAccounts) |
| Propr | ethereum | payout | published | `0x0353f53BD55b8011BAD3dE1D939FF4D8335cbB1d` (hot wallet) |
| Propr | ethereum | payout | published | `0x6E810d5c33a4355cE1b4107F5722787bFD7AcF24` (distributor) |
| Propr | hyperliquid | internal | published | `0x3b9e9c9f82eb1C321535FD2Bc48d8DB9E8E8c503` (hedging, exclusion only) |
| Iceberg | arbitrum | payout | published, flows confirmed | `0x8c7b159c64afe387bc9dce19aa75c01ba75520e5` (payout pool) |
| Iceberg | arbitrum | reserve | published | `0xcc3278659a5b221af51752d50b441d02f9da0d9b` (treasury Safe) |
| Iceberg | arbitrum | internal | published | `0x1851…7354`, `0x0249…273C`, `0x3C0f…5140` (depositor, team, infra) |
| Carrot Funding | hyperevm + arbitrum | payout | published, **flows not found** | `0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e` (executor) |
| Carrot Funding | hyperevm | reserve | published | `0xb3dca456864678b906854b3d118369c021b0df66` (vault) |
| Carrot Funding | hyperevm | internal | published | `0xada3…7071`, `0xe081…396d`, `0x9307…f5cc` (multisig, integrations, hedging) |
| HyroTrader | solana | payout | published, active | `Gry8B7fxWo6qce15A1ULPM7bC8YSkWghNDWQgYMNPCsS` |
| Vanta Trading | base | payout | inferred, flows confirmed | `0xDfBE85153CEfE647Fd3dfcC1273d2C6C062C1Ab3` |
| Vanta Trading | bittensor | reserve | published | `5EBz…EmuYn` (shown from `balance.json`, not fetched by `payouts.js`) |
| Bungee Funded Perps | base | payout | inferred, flows confirmed | `0xf0d112cAE1147Ec8AFcD09D83195625D30F172c0` |

Full addresses for the shortened entries are in `payout-wallets.md`.

**Carrot.** The executor has 726 transactions on Arbitrum and 22 on HyperEVM. It sent no USDC on Arbitrum in about 6 days, and its HyperEVM vault holds 0 USDC. The payout token and chain are unknown, so Carrot ships only after Phase 0 lists its token transfers on both chains through Etherscan.

**Propr fix.** Today the hot wallet's 13,776.68 USDC transfer to the distributor counts as Propr's "largest payout", but it is an internal move. Once the distributor is registered as a firm wallet, that transfer is excluded and the distributor's own outflows count instead.

## 4. Chain registry (new `chains.json`)

```json
{
  "ethereum":  { "provider": "etherscan", "chainId": 1,     "explorer": "https://etherscan.io",      "tokens": { "USDC": { "address": "0xA0b8…eB48", "decimals": 6 }, "USDT": { … } } },
  "arbitrum":  { "provider": "etherscan", "chainId": 42161, "explorer": "https://arbiscan.io",       "tokens": { "USDC": { "address": "0xaf88…5831", "decimals": 6 } } },
  "hyperevm":  { "provider": "etherscan", "chainId": 999,   "explorer": "https://hyperevmscan.io",  "tokens": { … } },
  "base":      { "provider": "rpc", "rpcUrls": ["https://base-rpc.publicnode.com"], "maxRange": 50000, "explorer": "https://basescan.org", "tokens": { "USDC": { "address": "0x8335…2913", "decimals": 6 } } },
  "solana":    { "provider": "helius", "explorer": "https://solscan.io", "tokens": { "USDC": { "mint": "EPjF…Dt1v", "decimals": 6 }, "USDT": { "mint": "Es9v…nwNYB", "decimals": 6 } } }
}
```

Confirmed by an onchain `symbol()` call, all returning USDC: Ethereum `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`, Arbitrum `0xaf88d065e77c8cC2239327C5EDb3A432268e5831`, Base `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, HyperEVM `0xb88339CB7199b77E23DB6E890353E22632Ba630f`. Carrot's payout token is still open (see section 3).

## 5. Indexer (`payouts.js` rewrite)

- **Adapters.** One adapter per provider (`etherscan`, `rpc`, `helius`), each exposing `transfers(wallet, token, sinceCursor)` and `balance(wallet, token)`. Adapters return normalised transfers: `{ id, hash, ts, from, to, amount, token }`. `id` is the hash plus log index where the provider gives one, otherwise the hash plus from, to and value.
- **`rpc` adapter (Base).** Run two `eth_getLogs` Transfer queries per window: one with the wallet as `from` (topic 1) and one with it as `to` (topic 2), in chunks no larger than `maxRange`. Timestamps come from the block number (Base blocks are exactly 2 s apart from genesis 1686789347), so no block lookups are needed. Balance comes from `balanceOf` through `eth_call`. Log index gives an exact dedupe `id`. A wallet's first run backfills from a `startBlock` set in firms.json.
- **Helius adapter (Solana).** SPL payouts move from the wallet's token accounts, not from the owner address. Resolve the token accounts with `getTokenAccountsByOwner` and use Helius parsed transactions to read transfers.
- **Spam filter.** Address poisoning is live on these wallets. The Hypernova reserve showed 9 zero-value USDC "transfers" in 6 days to lookalikes of the vault address (`0x9209ddeb…4c67` mimicking `0x920973ee…4c67`), and Vanta's Base sender showed 1. Anyone can emit a zero-value `transferFrom` from any address. Drop every transfer with value 0. Also flag (do not count) transfers to an address whose first 4 and last 4 hex characters match a firm-owned address but which is not one. Log the dropped count per wallet as `spamDropped`.
- **Incremental state** goes in `payouts-state.json` (committed), one entry per wallet and token:
  - `cursor`: last block, or last signature for Solana.
  - `recent`: raw transfers from the last 31 days, pruned each run.
  - `daily`: per-UTC-day `{ out, outCount, in }` buckets covering the wallet's whole history (feeds lifetime totals and later dashboard charts).
  - `recipients`: the set of addresses ever paid, for lifetime unique recipients.
- **Each run** fetches from `cursor − safety margin` (about 1 hour of blocks, to cover reorgs and late indexing), dedupes by `id`, updates the state, then derives `payouts.json`.
- **First run per wallet** backfills the full history, paginating within the provider's caps (reuse the existing 10k-window logic).
- **Failure isolation.** If one wallet fails, it keeps its last good state and records `error` and `lastSuccessAt`. The run exits 0 unless every wallet failed.
- **Rate limits.** Etherscan free allows 3 calls/sec and 100k/day, and the expected load is well under 1k calls/hour. The public RPC and Helius get backoff, and the RPC adapter rotates through `rpcUrls` on 429 responses.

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
  - A footer: "Updated hourly. As of HH:MM UTC, DD Mon YYYY. Sources: Etherscan / Base RPC / Helius." Plus the caveat that some firms also pay through Rise, bank or Stripe, so onchain figures are a floor, not a firm's full payout total.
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

- **Adapters:** each one normalises recorded fixture responses (Etherscan, RPC logs, Helius) correctly.
- **Aggregation:** internal moves are excluded (including the Propr hot wallet to distributor case), dedupe by `id` works, the window boundaries for 24h/7d/30d are correct, and lifetime figures come from `daily`.
- **Incremental runs:** two runs over overlapping data give the same output as one run over the union.
- **Partial failure:** a failed wallet keeps its previous figures and gets `error` set.
- **Spam:** zero-value and lookalike transfers are dropped and never counted as payouts or recipients.
- **Build:** every firm with shown wallets has the `firm-payout-wallets` markers, every explorer link has `noopener`, and the sitemap lastmod does not change between two builds that differ only in `generatedAt`.

## 10. Phases

0. **Verify.** Mostly done (section 12). What remains needs an Etherscan key:
   - Carrot: list all token transfers from the executor on Arbitrum and HyperEVM to find its payout token and chain.
   - Propr: count zero-value transfers in the current 30-day data and correct the figures.
   - Iceberg treasury: holds 0 USDC on Arbitrum. Find what it holds, or drop it to `internal`.
1. **Registry and indexer:** `chains.json`, the new wallet shape in `firms.json`, the three adapters, the state file, `payouts.json`, and tests.
2. **Rendering:** the `firm-payout-wallets` GEN block, CSS, the marker on each affected firm page, the sitemap lastmod change, and tests.
3. **Schedule:** switch `payouts.yml` to hourly and add the `HELIUS_API_KEY` secret (you do this in repo settings).
4. **Later:** a `/payouts` dashboard page built from `payouts.json` (daily charts from `daily`), and follow-up research for firms without addresses.

## 11. Open items (defaults apply if no answer)

- **Carrot.** No USDC outflows were found (see section 3). Default: leave Carrot out until Phase 0 finds its payout token.
- **Propr cold reserve and Hyperliquid margin wallet.** Listed on Propr's transparency dashboard but not captured yet. Default: add them as `reserve` if Phase 0 can read them.
- **Showing internal wallets.** Default: hidden. They could be listed under a collapsed "Other firm wallets" for transparency.
- **Bungee.** Resolved: 17 USDC payouts to 10 wallets in about 14 days, which clears the 3-payout bar. Show it with the "Inferred" badge.

## 12. Verification log (2026-12-01)

Done without an Etherscan key, using public RPCs. Windows are approximate: about 2M Arbitrum blocks is 5.8 days, and 600k Base blocks is 14 days.

| Check | Result |
|---|---|
| Etherscan V2 free tier | Ethereum (1), Arbitrum One (42161) and HyperEVM (999) are "Free-tier available". Base (8453) is "Paid Plan required". |
| Blockscout Base/Arbitrum | Blocked: a Cloudflare challenge on `/api`, HTTP 403 on `/api/v2`. Replaced with public RPC. |
| Base public RPC | `base-rpc.publicnode.com` served 50k-block `eth_getLogs` without a key. `mainnet.base.org` hit its rate limit. |
| USDC addresses | All four confirmed by `symbol()`. |
| Hypernova vault (`0x9209…4c67`) | 350 USDC payouts, 96 recipients, about $356K in 5.8 days. 0 zero-value transfers. Balance about $33.8K. Role confirmed. |
| Hypernova reserve (`0x43c5…da07`) | 9 real transfers (to the vault and one other) and 9 zero-value poisoning transfers. 81 inflows. Balance about $260K. Reserve role confirmed. |
| Iceberg pool (`0x8c7b…20e5`) | 33 USDC payouts, 9 recipients, about $11.8K in 5.8 days. Balance about $57.4K. Role confirmed. |
| Iceberg treasury (`0xcc32…0d9b`) | 0 USDC on Arbitrum. |
| Carrot executor (`0x77f2…c85e`) | An EOA with nonce 726 on Arbitrum and 22 on HyperEVM. 0 USDC outflows on Arbitrum in 5.8 days. The HyperEVM USDC log query was rate-limited. Multisig and vault are contracts on HyperEVM only, and the vault holds 0 USDC. Unresolved. |
| Vanta Base sender | 35 USDC payouts to 30 wallets in about 14 days, plus 1 zero-value poisoning transfer. |
| Bungee Base contract | 17 USDC payouts to 10 wallets in about 14 days. |
| HyroTrader (Solana) | 1,000 signatures between 2026-10-19 and 2026-11-30. Balances: 93 USDC and 884 USDT. Payouts are paid in both tokens, so track both mints. |
| Propr (Ethereum) | Not rechecked: the public Ethereum RPCs refused historical log queries. The current `payouts.js` has no zero-value filter, so its figures may include poisoning transfers. Fix in Phase 0 or 1. |
| Sitemap coupling | Confirmed: `build.js:710` feeds `payouts?.generatedAt` into the sitemap lastmod, so the section 7 change is required. |
