# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Onchain Prop Firm Directory** is a static site comparing top onchain prop trading firms. It's built with vanilla JavaScript (ES2022+), HTML5, and CSS without external dependencies or frameworks. The architecture emphasizes reactive state management, encapsulation via Web Components, and performant DOM operations.

## Quick Start

**Local development server:**
```bash
python3 -m http.server 8000
```
Then navigate to `http://localhost:8000`.

The site is entirely static and renders immediately—no build step required to view it.

**After changing firm data or FAQ content** (`firms.json` / `faq.json`), regenerate the derived files:
```bash
node build.js   # or: npm run build
```
CI (`.github/workflows/build.yml`) also runs this on every push to `main` and commits the result, so generated files can never drift from the data.

**Before opening a PR, run the tests** (also run on every PR by `.github/workflows/test.yml`):
```bash
node --test
```
`build.test.js` builds a temporary copy of the site and fails if committed generated files are stale (run `node build.js` and commit), the build isn't idempotent, GEN markers are unpaired, a JSON-LD block doesn't parse, an internal link or sitemap URL points to a missing file, an affiliate firm link lacks `rel="sponsored"`, a `target="_blank"` link lacks `noopener`, or a firm in firms.json is missing from script.js / llms.txt / index.html / sitemap.xml / `firms/`.

## Key Architectural Patterns

### 0. **Single Source of Truth: firms.json (Build-Time Generation)**
- **`firms.json`** holds all firm data (splits, account sizes, chains, URLs); **`faq.json`** holds FAQ content
- **`build.js`** (zero-dependency Node script) regenerates every derived copy of those facts:
  - `index.html` — meta description/keywords, og/twitter descriptions, CollectionPage/ItemList/FAQPage JSON-LD, "updated in …" badge, noscript fallback tables, visible FAQ accordions
  - `script.js` — `AppState.propFirms` / `predictionMarketFirms` arrays
  - `llms.txt` — fully regenerated
  - `feed.xml` — RSS 2.0 feed of blog posts (full content, categories, dates), fully regenerated; linked via `rel="alternate"` from index.html, blog.html and every post
- Generated regions are wrapped in marker comments: `<!-- GEN:BEGIN key --> … <!-- GEN:END key -->` (HTML) and `// GEN:BEGIN key … // GEN:END key` (JS)
- **Key rule**: NEVER hand-edit content inside GEN markers or any of llms.txt — edit `firms.json`/`faq.json` and run `node build.js`
- **Blog**: write `posts/<slug>.md` (copy `posts/_template.md`), run `node build.js`. It generates `blog/<slug>.html` (BlogPosting + Breadcrumb + FAQPage JSON-LD), the cards and Blog/BlogPosting schema in `blog.html` (`blog-cards`, `blog-schema` GEN blocks), and the sitemap/llms.txt entries. Never hand-edit `blog/*.html`.
- **Firm pages** (`firms/<slug>.html`): four GEN blocks are generated from the firm's `firms.json` entry:
  - `firm-stats`: the stats pills (trust signals first: payouts verified, rules onchain, payout speed, then split, account, chain, leverage, token, country) plus, for firms with payout data in payouts.json, a "Data from Etherscan" (or chain explorer) line. `lastVerified` is kept in firms.json but no longer shown
  - `firm-breadcrumb`: BreadcrumbList JSON-LD (Home › Compare › Firm)
  - `firm-stats` also ends with a CTA row: a "Visit <Firm> ↗" button (affiliate `website` URL) on pages without a `.firm-aside` Key Facts card (those already have their own CTA), plus a discount pill when the firm has `discount` set
  - `firm-description` / `firm-og-description`: `"<Name> review: <split>, max account <size>. <payout verification>. <PageHook> <market, speed>"`, built from whole sentences up to 160 chars: a hook that does not fit is cut before its last ", with …" clause or dropped, never cut mid-phrase. Keep `pageHook` free of splits and account sizes; the facts sentence adds those
  - Everything else on the page (`<title>`, review prose, FAQ JSON-LD) is hand-written. `node build.js` warns when a % or $ figure in a `<title>` no longer matches the data
  - **When you re-check a firm's terms, update its `lastVerified` (YYYY-MM-DD) in firms.json.** (internal record; not displayed)
  - A new firm page must contain all four marker pairs (copy them from `firms/hypernova.html`), or the build fails
- **Hypernova live stats** (`firms/hypernova.html`, GEN block `firm-hypernova-stats`): `hypernova.js` fetches Hypernova's public stats history into `hypernova.json` (last 30 complete UTC days + lifetime totals; keeps the last good file if the API fails), and `build.js` renders it as four stat tiles with inline-SVG charts. `.github/workflows/hypernova.yml` refreshes it daily at 06:30 UTC. Styles are `.hn-*` in `style.css`. The Hypernova page's "lifetime payouts" sentence (`firm-hypernova-lifetime`) and the figure in `compare.html` (inline `hypernova-lifetime` marker) come from the same file, so never hand-edit them. Hypernova only
- **Hypernova Dune check** (`firms/hypernova.html`, GEN block `firm-hypernova-dune`): `dune.js` executes six saved queries on the `blockchain_explorators` Dune team (IDs in `QUERIES`; reserves, eval pass rate, unique traders, total revenue, and for the funnel: funded accounts paid, wallets payouts vs fees). The funnel's `upAfterFees` uses USDC actually paid; `upAfterListFees` uses list price (`assessmentFee`, free promo accounts included), which is Payout Junction's basis and writes `dune.json` (keeps the last good file on failure). Needs `DUNE_API_KEY` (team key; repo secret, never commit it). It runs in `refresh.yml`. The same queries back the public dashboard https://dune.com/blockchain_explorators/hypernova-on-chain. Since 2026-10-15 Hypernova emits a new, undecoded `EvalAccountCreated` (topic0 `0x87a54c8c…`, adds profit-split bps); base query 9266599 unions it with the decoded v1 table, and every eval query must read `query_9266599`, never `hypernova_arbitrum.tradingaccounts_evt_evalaccountcreated` alone (that froze the pass rate at ~48%). The SQL of all 18 team queries lives in `dune/queries/<id>-<name>.sql`, and the repo is the source of truth: edit the SQL there, never in Dune's web editor. `dune-sync.js` (run by `.github/workflows/dune-sync.yml` on pushes to `main` that touch `dune/queries/`) pushes changed files to Dune; `node dune-sync.js --check` reports drift without writing. A new query: create it on Dune, then add its file. `dune.test.js` covers it. Hypernova only
- **Propr live stats** (`firms/propr.html`, GEN block `firm-propr-stats`): `propr.js` fetches Propr's public stats API (payouts, revenue history, funded-traders history) into `propr.json` (last 30 complete UTC days, unique traders paid, lifetime totals; keeps the last good file if any call fails), and `build.js` renders two tiles (paid to traders with average per unique trader, funded traders) plus a revenue footer using the shared `statsKit` helpers and `.hn-*` styles. The page's lifetime-payouts sentence (`firm-propr-lifetime`, inline) comes from the same file, so never hand-write live figures (payout totals, payout times) in the Propr prose. "Paid to traders" is the 80% trader share of processed payouts, which differs from the single-wallet Etherscan figure in `firm-stats`. `.github/workflows/propr.yml` refreshes it daily at 06:45 UTC. Propr only
- **Payout wallets** (`payoutWallets` in firms.json, spec in `payout-wallets-spec.md`): `payouts.js` is an incremental indexer. Each wallet has a `chain` (key in `chains.json`), a `role` (`payout` counts toward paid out, `reserve` shows balance and in/out, `internal` is never fetched and only marks a firm-owned address) and a `source` (`published` with `sourceUrl`, or `inferred` with `evidence`). Providers: Etherscan V2 (Ethereum, Arbitrum; `ETHERSCAN_API_KEY`), public RPC `eth_getLogs` (Base, history limited to what the node keeps, ~85 days; HyperEVM, where a wider discovery node is receipt-checked on the canonical RPCs) and Helius (Solana; `HELIUS_API_KEY`). State (cursor, last 31 days of transfers, daily buckets, lifetime recipients) lives in `payouts-state.json`, and `payouts.json` is derived from it. Zero-value transfers, lookalikes of firm addresses and inbound dust are dropped as spam. Optional per-wallet `rules` (`{ selector, txFrom, txTo, kind }`) say which transactions are trader payouts: with rules, only outflows whose tx matches a `payout` rule count, `affiliate` rules (e.g. Iceberg's referral `deliver()`) are reported as `affiliatePaid`, and everything else is `otherOut` (e.g. Propr's plain transfers from its hot wallet). A wallet can instead index its contract's own payout event (`event`, decoders in `EVENTS`, e.g. Propr's `PayoutEvent` with reason 1 trader / 2 affiliate, as DefiLlama's adapter does), or mark all outside outflows as one kind (`outflowKind: "affiliate"` for Hypernova's referral wallet). `show: false` keeps a wallet indexed but off the site (Bungee, until confirmed). The headline is trader payouts only. `payoutChecks` on a firm (`selfReport`: hypernova.json / propr.json / carrot.json, `defillama`: protocol slug) makes payouts.js compare the same complete UTC days: trader payouts vs the firm's own stats, traders + affiliates + other vs DefiLlama's supply-side revenue. Over 3% off is a build warning, and the firm page states which checks pass. Firms with no checks say "Not independently checked". Changing a wallet's config resets its state and the next run backfills it. Never hand-edit either JSON file. Indexing runs in `.github/workflows/onchain-refresh.yml` every 6 hours and opens a PR by default (`bot/onchain-refresh`); `refresh.yml` does not index payouts. How to run it is in `onchain-fetcher.md`. `payouts.test.js` covers it
- **Payout Watch (internal)**: `watch.js` reads payouts.json and flags `payout_pause`, `payout_drop`, `hot_balance_low` (hot wallets only, never a solvency claim), `reconciliation_mismatch` and `wallet_stale`. It runs in `refresh.yml` after payouts.js: the report goes to the job summary and to one open issue labelled `payout-watch`, closed when all clear. Never shown on the site. Thresholds are constants at the top of watch.js; `watch.test.js` covers it
- **Vanta Hyperliquid vault** (`firms/vanta-trading.html`, GEN block `firm-hl-vault`): `vault.js` (JS port of `fetch_hl_vault()` from the vanta_grok_dune Dune sync) posts `vaultDetails` for the Vanta Net Exposure Vault `0x5580…57b1` to `api.hyperliquid.xyz/info` and writes `vault.json` (value, PnL all-time/30d/7d/24h, volume, leader commission, APR; keeps the last good file on failure). The Hyperliquid follower count is not stored or shown: it includes the leader and fully withdrawn followers. `build.js` renders it with the `.firm-buyback` styles. `.github/workflows/vault.yml` refreshes it daily at 06:50 UTC. Vanta only
- **Homepage firm table**: one table (`firm-table`, GEN blocks `table-controls-firms` / `table-firms`) lists every visible firm from all three firms.json lists, with category tabs All / Crypto (onchain) = `propFirms` / Crypto (offchain) = `cryptoPropFirms` / Prediction markets = `predictionMarketFirms` (rows carry `data-category`; old `#crypto-firms` / `#prediction-firms` links open the matching tab). Columns: Firm (name, optional discount pill, one Best for line, chain), Paid (30d), Split, $100k Price, Payout Speed, Profit Target, Max Drawdown, then Review / Visit. One line per cell, one format per column: Split is the max (`Up to 90%` when variable), Profit Target is the lowest target across plans (`None` for instant funding), and missing data is `—`; the full firms.json text stays in a tooltip. Paid (30d) is the sum of the firm's shown payout wallets in payouts.json (same wallets as the firm page), `—` without onchain data. Max account and daily drawdown are not in the table. Feature badges (Rules onchain, scaled capital, AI agents) are not shown; use the filter pills
- **$100k price column**: `price100k` on each firm in firms.json (cheapest $100k plan at list price, no promos/discounts; "Coming soon" / "No $100k" otherwise, shown as `—`). `priceCheckedAt` (YYYY-MM-DD) is the internal record of the last check (not displayed); `node build.js` warns when it is over 31 days old. **When you re-check prices, update `priceCheckedAt`.**
- **Payout speed column**: the main table shows one Payout Speed column (no frequency column). `payoutTier()` in build.js derives the category from `payoutSpeed`: Instant (sub-minute), Within 24h, or Scheduled (slower than a day), shown as a `.payout-tier` badge with a meter and nothing under it (`payoutNote` is not shown in the table). The Instant / Within 24h filter pills use the same categories. Never show "On demand" in the table
- **Payout frequency**: `payoutFrequency`, `payoutNote` (40 characters max) and `payoutSource` on each visible firm come from that firm's own docs only, never X or review sites. `Instant` requires the docs to state automatic settlement with no manual approval. Re-check them monthly, together with `priceCheckedAt`, and update them when a firm changes its rules.
- **Discount codes**: set `discount` (e.g. `"20% off"`) and optionally `discountCode` on a firm in firms.json (no `discountCode` = applied through the link). The build shows it as the one discount pill next to the firm name in the homepage table, a pill on the firm page, in llms.txt, and in the `discount-codes` GEN block of `discount-codes.html` (hidden firms excluded). Only add codes you have confirmed with the firm
- **"Best for" labels**: exactly one `bestFor: { label, check }` on every visible firm in firms.json (the build fails otherwise), one line under the firm name. Labels are hand-set; the optional `check` (`fastest`, `cheapest`, `split`, `account`) makes `node build.js` warn when another visible firm now beats the claim. It never changes the label, so update it yourself. Labels without a check have no data to compare
- **compare.html firm cards**: each card has a `compare-cta-<slug>` GEN block with the Review / Visit links (and offer). A new firm card needs that marker pair; the build warns when a visible firm has none
- **Outbound click tracking**: `trackFirmLink()` in script.js sends `Firm Link Opened` (firm, affiliate link, placement, page path) for any click to a listed firm's domain or any `rel="sponsored"` link. Generated CTAs set `data-firm` / `data-placement`; hand-written links get a placement inferred from their container. compare.html loads script.js for this (its own compare.js no longer toggles the mobile nav)
- Not generated (hand-maintained): `compare.html` article prose, the review prose in `firms/` pages, `README.md` — keep these consistent with `firms.json` when data changes

### 1. **PubSub Store (Reactive State)**
- Single `Store` instance (PubSub class) manages all state changes
- State updates are published as events, not directly mutated in DOM
- Components subscribe to events and react accordingly
- Example: `Store.publish('FAQ_TOGGLED', faqId)` triggers accordion collapse/expand logic
- **Key rule**: Never read the DOM to determine state. Use `AppState` as the single source of truth.

### 2. **Web Components (Native Encapsulation)**
- Custom element `<faq-accordion>` is defined as a class extending `HTMLElement`
- Uses Shadow DOM for style and markup encapsulation (prevents CSS conflicts)
- Template is defined as a `<template>` element with scoped `<style>`
- Each FAQ accordion maintains its own `isOpen` state and subscribes to global `FAQ_TOGGLED` events
- ARIA attributes are dynamically generated to ensure accessibility (unique IDs for each accordion)

### 3. **Performant DOM Rendering**
- Table rows are built via `DocumentFragment` before insertion to minimize repaints
- Bulk insertions use `appendChild(fragment)` to batch DOM operations
- `requestAnimationFrame` is used for smooth accordion animations (calculating `scrollHeight`)
- Event delegation is used for global behaviors (e.g., smooth scrolling) instead of per-element listeners

### 4. **CSS Custom Properties (Theming)**
- Theme colors, sizes, and spacing are defined as CSS variables at `:root` level in `style.css`
- Examples: `--accent`, `--bg-card`, `--text-primary`, `--border-color`, `--radius-md`
- Components (including Web Components) reference these variables, enabling consistent dark-mode styling
- Shadow DOM components inherit CSS custom properties from the host document

### 5. **SEO & Accessibility**
- JSON-LD schema markup embedded in `<head>` for FAQ structured data (for Google and AI search engines)
- Semantic HTML5 tags (`<header>`, `<main>`, `<section>`, `<table>`, etc.)
- ARIA attributes dynamically applied: `aria-expanded`, `aria-controls`, `aria-labelledby`, `aria-live` (where appropriate)
- All interactive elements are keyboard navigable
- Color contrast meets WCAG standards

## File Structure

- **`firms.json`** – ⭐ Single source of truth for all firm data (edit this, then run `node build.js`)
- **`faq.json`** – FAQ questions and answers (two entries are `dynamic` and computed from firms.json)
- **`build.js`** – Regenerates index.html GEN blocks, script.js firm arrays, and llms.txt from the JSON data
- **`index.html`** – Semantic shell with navigation, hero, sections, FAQ scaffolding, and JSON-LD schema markup (contains GEN marker blocks)
- **`style.css`** – Global styles, CSS custom properties, dark-mode theming (glassmorphism, gradients), responsive grid
- **`script.js`** – PubSub Store, AppState, FaqAccordion Web Component, table rendering, event delegation, smooth scroll (firm arrays are generated)
- **`llms.txt`** – AI-crawler summary, fully generated by build.js
- **`.github/workflows/build.yml`** – CI: runs build.js on push and commits regenerated files
- **`build.test.js`** / **`indexnow.test.js`** – `node --test` suites; **`.github/workflows/test.yml`** runs them on every PR
- **`README.md`** – User-facing overview of the project and its design principles

## Development Guidelines

### Making Changes

1. **Adding or updating firm data**: Edit `firms.json`, then run `node build.js`. This regenerates the script.js arrays, all index.html meta/schema/noscript/FAQ blocks, and llms.txt in one shot. Never edit those generated regions directly.
2. **Styling changes**: Update `style.css` or CSS custom properties at `:root`. Web Components will inherit theme changes automatically.
3. **New interactive features**: Default to Web Components (custom elements) for reusable UI. Follow the `FaqAccordion` pattern: encapsulate template, styles, and logic in a single class.
4. **State management**: Always publish events via `Store.publish()` rather than directly mutating AppState. Let subscribers react.

### Testing Checklist

- **Automated**: `node --test` passes (see Quick Start)
- **Keyboard navigation**: Tab through the page; ensure all buttons and links are accessible
- **Screen reader**: Test with VoiceOver (macOS) or NVDA to verify ARIA attributes and semantic structure
- **Responsive design**: Check mobile (320px), tablet (768px), and desktop (1440px) breakpoints
- **Dark mode**: Verify CSS custom properties render correctly and no hardcoded colors override theming
- **FAQ accordion**: Ensure only one accordion is open at a time (PubSub state sync)
- **SEO/Schema**: Inspect JSON-LD in browser dev tools; validate at schema.org/validator

### Code Style & Conventions

- **JSDoc comments** are used to simulate type safety. Document complex functions with parameter and return types.
- **Optional chaining (`?.`) and nullish coalescing (`??`)** prevent null reference errors.
- **Error handling**: Wrap async calls in `try/catch`; PubSub subscribers catch errors internally.
- **No external dependencies**: Stick to native Web APIs (Fetch, DOM, Web Storage, Web Components).
- **Readable, minimal code**: Avoid over-abstraction. One-off utilities are fine; don't prematurely refactor into reusable helpers.

## Key Classes & Objects

| Name | Purpose |
|------|---------|
| `PubSub` | Event emitter managing subscriptions and publishing state changes |
| `Store` | Singleton PubSub instance (global event bus) |
| `AppState` | Object holding firm data and active FAQ state |
| `FaqAccordion` | Custom element for FAQ accordions (Shadow DOM encapsulated) |
| `renderPropFirmsTable()` | Function that builds and inserts table rows via DocumentFragment |

## Important Events

- **`FAQ_TOGGLED`** – Published when an FAQ accordion is clicked, carries the active FAQ ID (or `null` to close all)

## Common Tasks

**Modify firm data:**
```bash
# 1. Edit firms.json (add/change a firm entry)
# 2. Regenerate all derived content:
node build.js
```
Derived facts (highest split, largest account, chain counts) in the FAQ, JSON-LD, and llms.txt are recomputed automatically. Also create a matching detail page in `firms/` for new firms (with the four firm GEN marker pairs, plus `lastVerified` and `pageHook` in its firms.json entry) and keep `compare.html` prose in sync. The review prose and compare.html are not generated.

**Change theme colors:**
Update CSS custom properties in `:root` in `style.css`:
```css
--accent: #6ee7b7;  /* mint green */
--bg-card: rgba(255,255,255,0.03);
```

**Add a new Web Component:**
1. Define a template with scoped styles
2. Create a class extending `HTMLElement`
3. Implement `connectedCallback()`, `disconnectedCallback()` lifecycle methods
4. Subscribe to relevant `Store` events
5. Register with `customElements.define('tag-name', ClassName)`

---

**See also:** `README.md` for an overview of the project and its capabilities.
