# Spec: `/payouts` Live Dashboard & Payout Watch Anomaly Alerts

Status: planned. Tracking issue: [#96](https://github.com/genkisudo/onchainprops/issues/96). Builds on `payout-wallets-spec.md` (Phase 4).

**Build only the first version for now, as defined by [`acceptance/payouts-page.mjs`](../acceptance/payouts-page.mjs):** a page in `_web/src/pages/` made from the committed `payouts.json`. The rest of this spec was written for the previous site, so its file names and its use of "verified" are out of date. The recent payouts feed, daily charts, alerts and changes to `payouts.js` come later.

## 1. Goal

Turn OnchainProps's existing on-chain payout indexer (`payouts.js` → `payouts.json`) into a flagship `/payouts.html` leaderboard and monitoring page, plus automated anomaly detection to feed the **Payout Watch** newsletter and status alerts.

### Non-Goals

- **No "Reserve Runway Ratio" or solvency claims:** Most tracked balances today are hot wallets or vaults topped up from off-wallet reserves (e.g. Propr's hot reserve is ~$80K vs ~$991K/30d payouts because its cold reserve isn't indexed; HyroTrader has `showBalance: false`). Label visible balances accurately as **Hot Reserve / Vault Balance**, never solvency.
- **No full raw transfer ledger in `payouts.json`:** Keep `payouts.json` compact; only publish a capped `recentPayouts` list (e.g., last 20 verified trader payouts across firms) for the live feed.
- **No unconfirmed wallets shown as verified:** Respect `show: false` (e.g., Bungee until confirmed).

## 2. Data Changes (`payouts.js` → `payouts.json`)

Extend `payouts.json` (derived from existing `payouts-state.json`, no new RPC/API calls required):

1. **`daily` (last 30 complete UTC days per firm):** Aggregated `{ date, paidOut, count }` array from `payouts-state.json` daily buckets to power inline-SVG trend charts without shipping `payouts-state.json` to the browser.
2. **`recentPayouts` (top 20 across all shown firms):** `{ firm, slug, chain, amount, token, hash, ts, explorerUrl }` — trader payouts only (`kind: "payout"`), sorted newest-first.
3. **`anomalies` array (per firm and top-level):** Computed deterministically on each run:
   - `reconciliation_mismatch`: `Math.abs(diffPct) > 3` on `selfReport` or `defillama` check (already computed as a build warning).
   - `payout_pause`: No verified payout for >72h on a firm that averaged ≥1 payout/day over the prior 30d.
   - `wallet_stale`: `lastSuccessAt` older than 24h or `error !== null`.

## 3. Page Architecture (`/payouts.html` via `build.js`)

Add `payouts.html` with `GEN:BEGIN` / `GEN:END` blocks populated by `build.js`:

1. **Hero & Aggregate KPIs:**
   - Total Verified On-Chain Payouts (24h / 7d / 30d / Lifetime) across all tracked firms.
   - Total Unique Traders Paid (30d) & Last Refresh timestamp.
2. **Verified On-Chain Leaderboard Table (sortable):**
   - Columns: Firm, 24h Paid, 7d Paid, 30d Paid, Lifetime Paid, Unique Traders (30d), Median Payout (30d), Last Payout (relative + UTC date), Checks (`Self-Report` / `DefiLlama` ≤3% badge), Hot Reserve Balance (or `—` if `showBalance: false`).
   - Inline 30-day SVG sparkline per row (reusing `.hn-*` SVG chart helpers in `build.js`).
3. **Recent Verified Payouts Feed:**
   - Last 20 trader payouts with direct block-explorer tx links (`rel="noopener noreferrer"`).
4. **"No Public Payout Wallet Yet" Table:**
   - Lists the remaining visible firms from `firms.json` that do not yet have a shown payout wallet (currently 13 of 17), noting payout method/reason (e.g., off-chain / Rise / unconfirmed) and linking to the firm review page + wallet submission instructions.
   - Turns current 4-firm coverage into transparent public accountability rather than an empty-looking leaderboard.
5. **Payout Watch Signup & Methodology Footer:**
   - Contextual Kit newsletter signup + clear caveat that on-chain figures are a floor for firms that also pay via bank/Rise/Stripe.

## 4. Refresh Cadence & Alerts

- **Optional cadence upgrade:** Split `payouts.js` out of daily `.github/workflows/refresh.yml` into an hourly `.github/workflows/payouts.yml` (per `payout-wallets-spec.md` §8), keeping sitemap `lastmod` decoupled from hourly `generatedAt` bumps.
- **Alert output:** When `anomalies` changes between runs, write a short markdown summary to GitHub Actions step summary (and optionally post to a webhook/Telegram/X channel or draft a Payout Watch digest).

## 5. SEO & Navigation

- Link `/payouts` from top navigation and homepage hero/table subheader.
- Add `payouts.html` to `sitemap.xml`, `llms.txt`, and `llms-full.txt` in `build.js`.
- Add `Dataset` / `WebPage` JSON-LD schema with `dateModified` synced to sitemap `lastmod`.

## 6. Verification & Tests

- **`payouts.test.js`:**
  - `recentPayouts` excludes `affiliate`, `otherOut`, `internal`, `spam`, and `show: false` wallets.
  - `anomalies` triggers accurately on >3% divergence, >72h payout pause, and wallet errors.
- **`build.test.js`:**
  - `payouts.html` GEN markers are paired, JSON-LD parses, all explorer links carry `noopener`, no `show: false` or `hidden: true` firm leaks onto `/payouts.html`.
  - Sitemap `lastmod` does not churn on timestamp-only refreshes.
