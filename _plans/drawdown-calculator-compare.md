# Spec: True Cost per $1k Drawdown Calculator & Interactive A-vs-B Picker

Status: planned. Tracking issue: [#98](https://github.com/genkisudo/onchainprops/issues/98).

## 1. Goal

Help traders compare prop firms on the metric that actually determines capital efficiency—**effective cost per $1,000 of real drawdown** (with active OnchainProps discount codes applied)—and add an interactive side-by-side `A vs B` comparison tool without creating thin/duplicate SEO pages.

### Why `firms.json` Needs One Small Schema Addition

Today, `firms.json` stores `price100k` (e.g., `"From $400"`, cheapest $100k plan) separately from `maxDrawdown` (e.g., `"3-8%"`, range across *all* plans). Dividing `$400` by `8%` produces wrong numbers if the `$400` plan actually has a `3%` drawdown.

To keep the calculator 100% accurate without maintaining a full pricing matrix for every tier, add a compact `price100kPlan` object alongside `price100k` on each visible main-table firm that offers a $100k plan:

```json
"price100kPlan": {
  "price": 400,
  "drawdownPct": 3,
  "drawdownType": "trailing",
  "targetPct": 9,
  "steps": 1,
  "label": "1-Step $100k (3% DD)"
}
```

And optional `discountPct` (numeric, e.g., `10` for `"10% off"`) so client-side math can apply active discount codes cleanly without regex-parsing prose.

## 2. Interactive Calculator & Matcher (Zero Backend)

Embed as a compact interactive section on `compare.html` (or `/calculator.html`, wired into `script.js` using the existing PubSub `Store` and `DocumentFragment` rendering):

- **Inputs:**
  - Trading style / filter pills: `Verified Payouts Only`, `Instant / <24h Payout`, `API / Bots Allowed`, `Prediction Markets`, `Static Drawdown Only`.
  - Optional target profit % slider (default `10%`) to estimate net take-home payout after profit split.
- **Computed Outputs per Matching Firm:**
  - **List Price** vs **Discounted Price** (when `discountPct` is set, with click-to-copy `discountCode`).
  - **Real Risk Capital**: `$100,000 × drawdownPct / 100` (e.g., `$3,000` for 3% DD).
  - **Cost per $1k Drawdown**: `effectivePrice / (realRiskCapital / 1000)` — sortable ascending.
  - **Estimated Net Payout at Target**: `(100,000 × targetPct / 100) × splitPct`, clearly noting add-on splits separately from base splits.
- Firms without a `$100k` plan (`"No $100k"` / `"Coming soon"`) are excluded from `$100k` cost-per-drawdown ranking and shown in a separate note rather than coerced to `0`.

## 3. Side-by-Side `A vs B` Comparison

Two-tier approach to capture high-intent search traffic without triggering Google's scaled-content penalties:

1. **Interactive Picker on `compare.html`:**
   - Two dropdowns (`Firm A` vs `Firm B`) synced to URL query params (`compare.html?a=hypernova&b=propr`) so any comparison is directly shareable.
   - Renders a side-by-side table: Verified On-Chain Payouts (30d / Lifetime from `payouts.json`), Rules Onchain, Profit Split, Max Account, Cost per $1k Drawdown, Payout Speed, Chain, Discount Code, and dual affiliate CTAs (`rel="sponsored noopener"`, tracked via `trackFirmLink()`).
2. **Curated Static SEO Pages (Top 8–10 Pairs Only):**
   - Only after the interactive picker proves engagement (tracked via Amplitude events), generate static `compare/<a-vs-b>.html` pages for the top 8–10 highest-demand pairs (e.g., `hypernova-vs-propr`, `hypernova-vs-vanta-trading`, `propr-vs-bungee-funded-perps`, `funding-predicts-vs-catalyst`), each with a short hand-written verdict paragraph so every indexed page has unique editorial value.

## 4. Verification & Tests

- **`build.test.js`:**
  - Every firm with `price100kPlan` has valid positive `price`, `drawdownPct`, `targetPct`, and `price` matches the dollar figure in `price100k`.
  - `discountPct`, when present, matches `discount` and is absent on hidden firms.
  - All generated CTA links carry `rel="sponsored"` (when `isAffiliate: true`) and `noopener`.
- **Manual / UI checks:**
  - `?a=hypernova&b=propr` pre-selects both firms on load; invalid slugs fall back cleanly to defaults.
  - Keyboard-accessible controls and responsive stacking at 320px / 768px / 1440px.
