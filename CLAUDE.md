# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Onchain Prop Firm Directory** is a static site comparing top onchain prop trading firms. It's built with vanilla JavaScript (ES2022+), HTML5, and CSS without frontend frameworks or runtime build bundlers. The architecture emphasizes build-time static HTML generation from JSON/Markdown sources, progressive enhancement in `script.js`, and shared CSS custom properties in `style.css`.

## Two Versions of the Site

- **`_web/` is what visitors see**: an Astro static site, built and published by `.github/workflows/pages.yml` ("Publish site"). It reads `firms.json`, `faq.json`, `posts/` and the stats snapshots from the repository root (`_web/scripts/sync.mjs` checks them and stops the build if they are bad). Read [`_web/README.md`](_web/README.md) before changing a page.
- **The root pages** (`index.html`, `firms/*.html`, `compare.html`, `script.js`, `style.css` …) are the previous version, kept as a rollback. `build.js` must still run: the new site takes titles, descriptions, JSON-LD, FAQ answers, recent Hypernova payouts, `sitemap.xml`, `feed.xml` and `llms.txt` from its output.
- So design, layout and review text changes go in `_web/src/`. Editing the prose in `firms/<slug>.html` or `compare.html`, or the root CSS and JS, does not change the live site. The rest of this file describes the data scripts and the root version.
- **Never call payouts "verified"** (or "verify", "verifiable", "unverified") in anything a visitor can read: labels, filters, reviews, posts, titles, descriptions, alt or ARIA text. We only see transfers leaving a wallet, as with withdrawals from a centralized exchange, not who receives them. Say "tracked onchain", "seen onchain" or "not tracked", and "check" for what a reader does. The word is fine for other things (KYC, a firm's terms) and in internal names such as `payoutsVerified` in `firms.json`. `build.test.js` checks this.
- The big number on the homepage payout card is the top firm's 30-day payouts (`paidTop` in `_web/src/live.js`), not a sum of firms. HyroTrader is left off that card on purpose (`offCard` in the same file).
- Keep firm reviews (`_web/src/firms/*.js`) short: about 1,100 words or fewer, each fact once. See "Length of a review" in `_web/README.md`.
- Check `_web` changes with `cd _web && npm ci && STRICT=1 npm run build` (Node 22.23.4 or newer). `STRICT=1` fails on broken links, as pull requests do.

## Quick Start

**Local development server:**
```bash
python3 -m http.server 8000
```
Then navigate to `http://localhost:8000`.

The site is entirely static and renders immediately—no build step required to view it.

**Never edit the data files that the scheduled jobs write** (`payouts.json`, `hypernova.json` and the others listed in `feed-guard.js`). `test.yml` fails a PR that changes one. If the owner asked for the change, they add the label `data-change` to the PR; never add it yourself.

**After changing firm data, FAQ content, or blog posts** (`firms.json` / `faq.json` / `posts/*.md`), regenerate the derived files:
```bash
node build.js   # or: npm run build
```
CI (`.github/workflows/build.yml`) also runs this on every push to `main` and commits the result, so generated files can never drift from the data.

**Before opening a PR, run the tests** (also run on every PR by `.github/workflows/test.yml`):
```bash
node --test
```
`build.test.js` builds a temporary copy of the site and fails if committed generated files are stale (run `node build.js` and commit), the build isn't idempotent, GEN markers are unpaired, a JSON-LD block doesn't parse, an internal link or sitemap URL points to a missing file, an affiliate firm link lacks `rel="sponsored"`, a `target="_blank"` link lacks `noopener`, or a firm in `firms.json` is missing from `script.js` / `llms.txt` / `index.html` / `sitemap.xml` / `firms/`.

## Key Architectural Patterns

### 0. **Single Source of Truth: firms.json (Build-Time Generation)**
- **`firms.json`** holds all firm data (splits, account sizes, chains, URLs); **`faq.json`** holds FAQ content
- **`build.js`** (zero-dependency Node orchestrator backed by `_lib/`) regenerates every derived copy of those facts:
  - `_lib/config.js` — brand constants, payout labels/tiers, and hand-maintained `lastmod` dates
  - `_lib/helpers.js` — parsing, formatting, validation, GEN marker injection, CTAs, newsletter and footer disclaimer blocks
  - `_lib/blog.js` — Markdown parser, post loader, `blog/<slug>.html` renderer, BlogPosting/HowTo/ItemList schemas, and `feed.xml`
  - `_lib/home.js` — derived facts, dynamic FAQs, homepage firm table, `script.js` host map, homepage JSON-LD, discount codes, and `compare.html` CTAs
  - `_lib/panels.js` — firm review page blocks (`firm-stats`, payout tables, cross-checks, Vanta/Propr/Hypernova panels, meta descriptions, title-drift checks, alternatives, WebPage JSON-LD)
  - `_lib/feeds.js` — `llms.txt`, `llms-full.txt`, `sitemap.xml`, and panel-date hashing
  - `index.html` — meta description/keywords, og/twitter descriptions, Organization/WebSite/CollectionPage/ItemList/FAQPage JSON-LD, "updated in …" badge, static firm comparison table and controls, `<details>` FAQ accordions, newsletter block, and footer disclaimer
  - `script.js` — `FIRM_HOSTS` and `FIRM_SLUGS` maps for outbound click attribution
  - `llms.txt` / `llms-full.txt` — fully regenerated
  - `feed.xml` — RSS 2.0 feed of blog posts (full content, categories, dates), fully regenerated; linked via `rel="alternate"` from `index.html`, `blog.html` and every post
- `_lib/` uses a leading underscore so GitHub Pages (Jekyll) does not publish internal build modules
- Generated regions are wrapped in marker comments: `<!-- GEN:BEGIN key --> … <!-- GEN:END key -->` (HTML) and `// GEN:BEGIN key … // GEN:END key` (JS)
- **Key rule**: NEVER hand-edit content inside GEN markers or any of `llms.txt` / `llms-full.txt` — edit `firms.json`/`faq.json` and run `node build.js`
- **Blog**: write `posts/<slug>.md` (copy `posts/_template.md`), run `node build.js`. It generates `blog/<slug>.html` (BlogPosting + Breadcrumb + optional FAQPage/HowTo/ItemList JSON-LD), the cards and Blog/BlogPosting schema in `blog.html` (`blog-cards`, `blog-schema` GEN blocks), and the sitemap/`llms.txt` entries. Never hand-edit `blog/*.html`.
- **Firm pages** (`firms/<slug>.html`): core GEN blocks are generated from the firm's `firms.json` entry:
  - `firm-stats`: the stats pills (trust signals first: onchain analytics, rules onchain, payout speed, payout frequency, then split, account, chain, leverage, token, country) plus, for firms with payout data in `payouts.json`, a "Data from Etherscan" (or chain explorer) line and compact payout stats table. `lastVerified` is kept in `firms.json` but no longer shown
  - `firm-breadcrumb`: BreadcrumbList JSON-LD (Home › Compare › Firm)
  - `firm-stats` also ends with a CTA row: a "Visit <Firm> ↗" button (affiliate `website` URL) on pages without a `.firm-aside` Key Facts card (those already have their own CTA), plus a discount pill when the firm has `discount` set
  - `firm-description` / `firm-og-description` / `firm-twitter`: `"<Name> review: <split>, max account <size>. <onchain analytics>. <PageHook> <market, speed>"`, built from whole sentences up to 160 chars: a hook that does not fit is cut before its last ", with …" clause or dropped, never cut mid-phrase. Keep `pageHook` free of splits and account sizes; the facts sentence adds those
  - `firm-footer-extras` and `footer-disclaimer`: 3 alternative firm cards, contextual Payout Watch signup, and standard footer disclaimer
  - Everything else on the page (`<title>`, review prose, FAQ JSON-LD) is hand-written. `node build.js` warns when a % or $ figure in a `<title>` no longer matches the data
  - **When you re-check a firm's terms, update its `lastVerified` (YYYY-MM-DD) in `firms.json`.** (internal record; not displayed)
  - A new firm page must contain the required marker pairs (copy them from `firms/hypernova.html`), or the build fails
- **Hypernova live stats** (`firms/hypernova.html`, GEN block `firm-hypernova-lifetime` and inline `hypernova-lifetime` in `compare.html`): `hypernova.js` fetches Hypernova's public stats history into `hypernova.json` (last 30 complete UTC days + lifetime totals; keeps the last good file if the API fails). `.github/workflows/refresh.yml` refreshes it daily at 06:30 UTC. Never hand-edit those generated figures. Hypernova only
- **Hypernova Dune check** (`firms/hypernova.html`, GEN block `firm-hypernova-dune`): `dune.js` executes six saved queries on the `blockchain_explorators` Dune team (IDs in `QUERIES`; reserves, eval pass rate, unique traders, total revenue, and for the funnel: funded accounts paid, wallets payouts vs fees). The funnel's `upAfterFees` uses USDC actually paid; `upAfterListFees` uses list price (`assessmentFee`, free promo accounts included), which is Payout Junction's basis, and writes `dune.json` (keeps the last good file on failure). Needs `DUNE_API_KEY` (team key; repo secret, never commit it). It runs in `refresh.yml`. The same block also renders the Hypernova USDC reserves and latest 10 payouts ticker (enhanced live in the browser by `loadLiveReserves()` and `loadLivePayouts()` in `script.js`). The same queries back the public dashboard https://dune.com/blockchain_explorators/hypernova-on-chain. Since 2026-10-15 Hypernova emits a new, undecoded `EvalAccountCreated` (topic0 `0x87a54c8c…`, adds profit-split bps); base query 9266599 unions it with the decoded v1 table, and every eval query must read `query_9266599`, never `hypernova_arbitrum.tradingaccounts_evt_evalaccountcreated` alone (that froze the pass rate at ~48%). The SQL of all 18 team queries lives in `dune/queries/<id>-<name>.sql`, and the repo is the source of truth: edit the SQL there, never in Dune's web editor. `dune-sync.js` (run by `.github/workflows/dune-sync.yml` on pushes to `main` that touch `dune/queries/`) pushes changed files to Dune; `node dune-sync.js --check` reports drift without writing. A new query: create it on Dune, then add its file. `dune.test.js` covers it. Hypernova only
- **Propr live stats** (`firms/propr.html`, GEN block `firm-propr-stats`): `propr.js` fetches Propr's public stats API (payouts, revenue history, funded-traders history) into `propr.json` (last 30 complete UTC days, unique traders paid, lifetime totals; keeps the last good file if any call fails), and `_lib/panels.js` renders two tiles (paid to traders with average per unique trader, funded traders) plus a revenue footer using the shared `statsKit` helpers and `.hn-*` styles. The page's lifetime-payouts sentence (`firm-propr-lifetime`, inline) comes from the same file, so never hand-write live figures (payout totals, payout times) in the Propr prose. "Paid to traders" is the 80% trader share of processed payouts, which differs from the single-wallet Etherscan figure in `firm-stats`. `.github/workflows/refresh.yml` refreshes it daily at 06:30 UTC. Propr only
- **Foxify activity** (`firms/funded-by-foxify.html`, GEN block `firm-foxify-activity`): `foxify.js` fetches Foxify's public stats API into `foxify.json` (volume, trading fees, trades and funded journeys, past month and all time). Self-reported and unchecked, so always labelled that way and never presented as payout data. `refresh.yml` refreshes it daily. `foxify.test.js` covers it. Foxify only
- **Payout wallets** (`payoutWallets` in `firms.json`, spec in `payout-wallets-spec.md`): `payouts.js` is an incremental indexer. Each wallet has a `chain` (key in `chains.json`), a `role` (`payout` counts toward paid out, `reserve` shows balance and in/out, `internal` is never fetched and only marks a firm-owned address) and a `source` (`published` with `sourceUrl`, or `inferred` with `evidence`). Providers: Etherscan V2 (Ethereum, Arbitrum; `ETHERSCAN_API_KEY`), public RPC `eth_getLogs` (Base, history limited to what the node keeps, ~85 days; HyperEVM, where a wider discovery node is receipt-checked on the canonical RPCs) and Helius (Solana; `HELIUS_API_KEY`). State (cursor, last 31 days of transfers, daily buckets, lifetime recipients) lives in `payouts-state.json`, and `payouts.json` is derived from it. Zero-value transfers, lookalikes of firm addresses and inbound dust are dropped as spam. Optional per-wallet `rules` (`{ selector, txFrom, txTo, kind }`) say which transactions are trader payouts: with rules, only outflows whose tx matches a `payout` rule count, `affiliate` rules (e.g. Iceberg's referral `deliver()`) are reported as `affiliatePaid`, and everything else is `otherOut` (e.g. Propr's plain transfers from its hot wallet). A wallet can instead index its contract's own payout event (`event`, decoders in `EVENTS`, e.g. Propr's `PayoutEvent` with reason 1 trader / 2 affiliate, as DefiLlama's adapter does), or mark all outside outflows as one kind (`outflowKind: "affiliate"` for Hypernova's referral wallet). `show: false` keeps a wallet indexed but off the site (Bungee, until confirmed). The headline is trader payouts only. `payoutChecks` on a firm (`selfReport`: `hypernova.json` / `propr.json` / `carrot.json`, `defillama`: protocol slug) makes `payouts.js` compare the same complete UTC days: trader payouts vs the firm's own stats, traders + affiliates + other vs DefiLlama's supply-side revenue. Over 3% off is a build warning, and the firm page states which checks pass. Firms with no checks say "Not independently checked". Changing a wallet's config resets its state and the next run backfills it. Never hand-edit either JSON file. Indexing runs in `.github/workflows/onchain-refresh.yml` every 6 hours: it runs `node --test` and commits to `main`, which publishes. `payout-guard.js` holds back data that looks wrong (totals that fall or jump, a firm that appears or disappears, so also most wallet config changes) in one PR (`bot/onchain-refresh`) until a person merges or closes it; `refresh.yml` does not index payouts. How to run it is in `onchain-fetcher.md`. `payouts.test.js` covers it
- **Payout Watch (internal)**: `watch.js` reads the committed `payouts.json` and flags `payout_pause`, `payout_drop`, `hot_balance_low` (hot wallets only, never a solvency claim), `reconciliation_mismatch` and `wallet_stale`, plus `feed_stale` when a daily stats snapshot (`FEEDS`) is over 48h old, because failed fetchers keep the last good file and the job stays green. It runs in `refresh.yml`: the report goes to the job summary and to one open issue labelled `payout-watch`, closed when all clear. Never shown on the site. Thresholds are constants at the top of `watch.js`; `watch.test.js` covers it
- **Vanta payouts and balances** (`_web/src/live.js`): `vanta.js` totals Vanta's own ledger (`verify.json`) into `vanta.json`: onchain payouts for 7 days, 30 days and lifetime, plus Vanta's lifetime total with bank payouts (no 7 or 30-day figure exists for those). Totals only, never rows, transactions or subaccounts. Subaccount `2753` is left out (its payouts went back to Vanta's buyback wallet). The last good file stays if the fetch fails or a lifetime total falls. The homepage card lists Vanta's 30-day onchain figure without a mark (the owner's choice), never uses it as the big number because it is from the ledger, not a wallet we index, and drops it when it is 3 days older than `payouts.json`. `balance.js` writes the reserve wallet and, under `treasury`, the SN8 owner wallet: never add them together or present the treasury as payout cover, since most of it is Vanta's own alpha token. `refresh.yml` runs both daily; `vanta.test.js` covers them. Vanta only
- **Vanta Hyperliquid vault** (`firms/vanta-trading.html`, GEN block `firm-hl-vault`): `vault.js` (JS port of `fetch_hl_vault()` from the vanta_grok_dune Dune sync) posts `vaultDetails` for the Vanta Net Exposure Vault `0x5580…57b1` to `api.hyperliquid.xyz/info` and writes `vault.json` (value, PnL all-time/30d/7d/24h, volume, leader commission, APR; keeps the last good file on failure). The Hyperliquid follower count is not stored or shown: it includes the leader and fully withdrawn followers. `_lib/panels.js` renders it into the Vanta figures table. `.github/workflows/refresh.yml` refreshes it daily at 06:30 UTC. Vanta only
- **Homepage firm table**: one table (`firm-table`, GEN blocks `table-controls-firms` / `table-firms`) lists every visible firm from all three `firms.json` lists, with category tabs All / Crypto (onchain) = `propFirms` / Crypto (offchain) = `cryptoPropFirms` / Prediction markets = `predictionMarketFirms` (rows carry `data-category`; old `#crypto-firms` / `#prediction-firms` links open the matching tab). Columns: Firm (name, optional discount pill, one Best for line, chain), Split, $100k Price, Payout Speed, Profit Target, Max Drawdown, then Review / Visit. One line per cell, one format per column: Split is the max (`Up to 90%` when variable), Profit Target is the lowest target across plans (`None` for instant funding), and missing data is `—`; the full `firms.json` text stays in a tooltip. Max account and daily drawdown are not in the table. Feature badges (Rules onchain, scaled capital, AI agents) are not shown; use the filter pills
- **$100k price column**: `price100k` on each firm in `firms.json` (cheapest $100k plan at list price, no promos/discounts; "Coming soon" / "No $100k" otherwise, shown as `—`). `priceCheckedAt` (YYYY-MM-DD) is the internal record of the last check (not displayed); `node build.js` warns when it is over 31 days old. **When you re-check prices, update `priceCheckedAt`.**
- **Payout speed column**: the main table shows one Payout Speed column (no frequency column). `payoutTier()` in `_lib/helpers.js` derives the category from `payoutSpeed`: Instant (sub-minute), Within 24h, or Scheduled (slower than a day), shown as a `.payout-tier` badge with a meter and nothing under it (`payoutNote` is not shown in the table). The Instant / Within 24h filter pills use the same categories. Never show "On demand" in the table
- **Payout frequency**: `payoutFrequency`, `payoutNote` (40 characters max) and `payoutSource` on each visible firm come from that firm's own docs only, never X or review sites. `Instant` requires the docs to state automatic settlement with no manual approval. Re-check them monthly, together with `priceCheckedAt`, and update them when a firm changes its rules.
- **Discount codes**: set `discount` (e.g. `"20% off"`) and optionally `discountCode` on a firm in `firms.json` (no `discountCode` = applied through the link). The build shows it as the one discount pill next to the firm name in the homepage table, a pill on the firm page, in `llms.txt`, and in the `discount-codes` GEN block of `discount-codes.html` (hidden firms excluded). Only add codes you have confirmed with the firm
- **"Best for" labels**: exactly one `bestFor: { label, check }` on every visible firm in `firms.json` (the build fails otherwise), one line under the firm name. Labels are hand-set; the optional `check` (`fastest`, `cheapest`, `split`, `account`) makes `node build.js` warn when another visible firm now beats the claim. It never changes the label, so update it yourself. Labels without a check have no data to compare
- **compare.html firm cards**: each card has a `compare-cta-<slug>` GEN block with the Review / Visit links (and offer). A new firm card needs that marker pair; the build warns when a visible firm has none
- **Outbound click tracking**: `trackFirmLink()` in `script.js` sends `Firm Link Opened` (firm, affiliate link, placement, page path) for any click to a listed firm's domain or any `rel="sponsored"` link. Generated CTAs set `data-firm` / `data-placement`; hand-written links get a placement inferred from their container. `compare.html` loads `script.js` for this
- Not generated (hand-maintained): `compare.html` article prose, the review prose in `firms/` pages, `README.md` — keep these consistent with `firms.json` when data changes

### 1. **Progressive Enhancement (`script.js`)**
- Tables, FAQs, and firm panels are rendered statically at build time so pages work without JavaScript
- `script.js` attaches lightweight enhancements on `DOMContentLoaded`:
  - **`setupFirmTables()`** — category tabs, filter pills, column sorting, and mobile sort select using `DocumentFragment` row reordering
  - **`setupFaq()`** — native `<details class="faq-item" name="faq">` exclusivity fallback and Amplitude tracking
  - **`setupEventDelegation()`** — delegated click handling for copy-code buttons (`handleCopyCode()`), clickable firm table rows, smooth hash scrolling, resource links, and outbound firm links (`trackFirmLink()`)
  - **`setupObservers()`** — `IntersectionObserver` view tracking for key sections and firm table rows
  - **`setupMobileNav()` / `setupCompareExtras()` / `setupBlogFilters()`** — mobile drawer toggle, `compare.html` reading progress bar & ToC highlight, and blog category filter pills
  - **Live client-side data refresh** — `loadVantaReserve()` (`/balance.json`), `loadLiveReserves()` and `loadLivePayouts()` (public Arbitrum RPC calls on `firms/hypernova.html`, keeping build-time snapshots on failure)
- **Lazy analytics**: `analytics` queues up to 50 events until `amplitude.min.js` finishes loading asynchronously after `DOMContentLoaded`

### 2. **Custom Elements**
- `<newsletter-signup>` (`NewsletterSignup` extending `HTMLElement`) handles Payout Watch form submissions to Kit (`app.kit.com`), honeypot spam filtering, inline status messaging, and Amplitude tracking

### 3. **CSS Custom Properties (Theming)**
- Theme colors, radii, layout widths, and shared components (navbar, mobile nav, buttons, copy-code pills, newsletter card, footer) live in `style.css` at `:root`
- Examples: `--accent`, `--bg-primary`, `--bg-elev`, `--text-primary`, `--border-color`, `--radius-md`
- Every page—including `compare.html` and `ev-calculator.html`—links `style.css` and keeps only page-specific rules inline

### 4. **SEO & Accessibility**
- JSON-LD schema markup embedded in `<head>` (Organization, WebSite, CollectionPage, ItemList, FAQPage, BlogPosting, BreadcrumbList, HowTo, WebPage)
- Semantic HTML5 tags (`<header>`, `<main>`, `<section>`, `<article>`, `<table>`, `<details>`, etc.)
- ARIA attributes (`aria-expanded`, `aria-controls`, `aria-pressed`, `aria-sort`, `aria-live`) kept in sync by `script.js`
- All interactive elements are keyboard navigable with visible `:focus-visible` outlines

## File Structure

- **`firms.json`** – ⭐ Single source of truth for all firm data (edit this, then run `node build.js`)
- **`faq.json`** – FAQ questions and answers (two entries are `dynamic` and computed from `firms.json`)
- **`build.js`** + **`_lib/`** (`config.js`, `helpers.js`, `blog.js`, `home.js`, `panels.js`, `feeds.js`) – Zero-dependency Node build that regenerates all derived HTML, `script.js` host maps, `llms.txt`, `llms-full.txt`, `sitemap.xml`, and `feed.xml`
- **`index.html`** – Homepage shell with navigation, hero, table container, FAQ container, and JSON-LD (contains GEN marker blocks)
- **`style.css`** – Shared design tokens ("Slate Calm" dark theme) and global component styles
- **`script.js`** – Progressive-enhancement interactions (`NewsletterSignup`, table sorting/filtering, event delegation, live RPC widgets, lazy Amplitude analytics; `FIRM_HOSTS`/`FIRM_SLUGS` are generated)
- **`llms.txt`** / **`llms-full.txt`** – AI-crawler summaries, fully generated by `build.js`
- **Data fetchers** – `balance.js`, `buyback.js`, `carrot.js`, `dune.js`, `dune-sync.js`, `foxify.js`, `hypernova.js`, `payouts.js`, `propr.js`, `vanta.js`, `vault.js`, `watch.js`, `fetch-util.js`, `indexnow.js`
- **`_web/`** – The live site (Astro); see `_web/README.md`
- **`.github/workflows/`** – `build.yml` (regenerate on push), `pages.yml` (build and publish `_web/`), `test.yml` (run `node --test` on PRs), `refresh.yml` (daily external stats + Payout Watch), `onchain-refresh.yml` (6h payout wallet indexing), `dune-sync.yml` (sync SQL to Dune), `indexnow.yml` (ping IndexNow after Pages deploy)
- **Tests** – `build.test.js`, `carrot.test.js`, `dune.test.js`, `foxify.test.js`, `indexnow.test.js`, `feed-guard.test.js`, `payout-guard.test.js`, `payouts.test.js`, `vanta.test.js`, `vault.test.js`, `watch.test.js`
- **`README.md`** – User-facing overview of the project and its design principles

## Development Guidelines

### Making Changes

1. **Adding or updating firm data**: Edit `firms.json`, then run `node build.js`. This regenerates `script.js` host maps, all `index.html` meta/schema/table/FAQ blocks, firm pages, `sitemap.xml`, and `llms.txt`/`llms-full.txt` in one shot. Never edit generated regions directly.
2. **Styling changes**: Update `style.css` or CSS custom properties at `:root`. Keep page-specific overrides minimal.
3. **New interactive features**: Render baseline HTML at build time in `_lib/` and enhance progressively in `script.js` (using custom elements like `NewsletterSignup` when encapsulating self-contained form/widget behavior).

### Testing Checklist

- **Automated**: `node --test` passes (see Quick Start)
- **Keyboard navigation**: Tab through the page; ensure all buttons and links are accessible
- **Screen reader**: Test with VoiceOver (macOS) or NVDA to verify ARIA attributes and semantic structure
- **Responsive design**: Check mobile (320px), tablet (768px), and desktop (1440px) breakpoints
- **Dark mode**: Verify CSS custom properties render correctly and no hardcoded colors override theming
- **FAQ accordion**: Ensure opening one `<details class="faq-item">` closes any other open item
- **SEO/Schema**: Inspect JSON-LD in browser dev tools; validate at schema.org/validator

### Code Style & Conventions

- **JSDoc comments** are used to document complex functions with parameter and return types.
- **Optional chaining (`?.`) and nullish coalescing (`??`)** prevent null reference errors.
- **Error handling**: Wrap async calls and analytics hooks in `try/catch`; live client fetches always fall back cleanly to build-time snapshots.
- **No external runtime dependencies**: Stick to native Web APIs (Fetch, DOM, Custom Elements, IntersectionObserver) and Node built-ins.
- **Readable, minimal code**: Avoid over-abstraction.

## Key Modules & Functions

| Name | Location | Purpose |
|------|----------|---------|
| `_lib/config.js` | `_lib/` | Brand constants, payout labels/tiers, static `lastmod` dates |
| `_lib/helpers.js` | `_lib/` | Parsers, formatters, validators, GEN injection, CTA/newsletter/footer blocks |
| `_lib/blog.js` | `_lib/` | Markdown renderer, post loader, blog pages, RSS `feed.xml` |
| `_lib/home.js` | `_lib/` | Derived facts, dynamic FAQs, firm table, host map, schemas, discounts |
| `_lib/panels.js` | `_lib/` | Firm detail blocks, payout tables, Vanta/Propr/Hypernova panels |
| `_lib/feeds.js` | `_lib/` | `llms.txt`, `llms-full.txt`, `sitemap.xml`, panel-date hashing |
| `NewsletterSignup` | `script.js` | `<newsletter-signup>` custom element for Payout Watch Kit subscriptions |
| `setupFirmTables()` | `script.js` | Category tabs, filter pills, and multi-column sorting via `DocumentFragment` |
| `trackFirmLink()` | `script.js` | Outbound affiliate & firm link attribution in Amplitude |
| `loadLiveReserves()` / `loadLivePayouts()` | `script.js` | Live Arbitrum RPC refresh for Hypernova reserves and recent payouts |

## Common Tasks

**Modify firm data:**
```bash
# 1. Edit firms.json (add/change a firm entry)
# 2. Regenerate all derived content:
node build.js
```
Derived facts (highest split, largest account, chain counts) in the FAQ, JSON-LD, and `llms.txt` are recomputed automatically. Also create a matching detail page in `firms/` for new firms (with the required firm GEN marker pairs, plus `lastVerified` and `pageHook` in its `firms.json` entry) and keep `compare.html` prose in sync. The review prose and `compare.html` are not generated.

**Change theme colors:**
Update CSS custom properties in `:root` in `style.css`:
```css
--accent: #67d2b4;
--bg-elev: #191c22;
```

---

**See also:** `README.md` for an overview of the project and its capabilities.
