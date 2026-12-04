# Spec: Static Verified SVG Badges & Firm Wallet Submission Flow

Status: planned. Tracking issue: [#97](https://github.com/genkisudo/onchainprops/issues/97).

## 1. Goal

Turn OnchainProps's on-chain payout verification into an open transparency standard that flips incentives: verified firms embed a live-updated badge on their own sites (driving high-DR backlinks and authority to `onchainprops.xyz`), and unverified firms submit their own payout contracts/wallets via GitHub so wallet coverage grows without manual sleuthing.

### Non-Goals

- **No subjective letter grades (A–F) or 0–100 scores:** Because OnchainProps uses affiliate links, subjective scores invite bias accusations and disputes from firms paying via Rise/Stripe. Badges report strictly factual, verifiable on-chain data only.
- **No Cloudflare Worker dynamic SVG rendering:** `build.js` already runs on every data refresh, and GitHub Pages serves static SVGs with `Access-Control-Allow-Origin: *`. Static SVGs are zero-runtime, zero-cost, and fully unit-testable.

## 2. Badge Design & Eligibility (`build.js`)

Generate static SVG files at `badges/<slug>.svg` during `node build.js` for every visible firm that has at least one shown `role: "payout"` wallet in `payouts.json`.

### Factual Badge States

1. **Verified & Reconciled** (has shown payout wallet AND at least one passing `payoutChecks` within ≤3%):
   - Label: `OnchainProps Verified`
   - Metric: e.g. `$4.05M Paid Onchain • Reconciled` (formatted cleanly from `totals.paidOut.lifetime` or `30d`).
2. **Tracked Onchain** (has shown payout wallet, no `payoutChecks` configured yet, e.g. Iceberg / HyroTrader):
   - Label: `OnchainProps Tracked`
   - Metric: e.g. `$923K Paid Onchain`
3. **Ineligible firms** (`hidden: true`, no shown payout wallet, or `show: false`):
   - No badge file generated; `build.js` removes stale badge files if a firm becomes ineligible.

### Styling

- Compact shields-style / dark-theme SVG matching `style.css` (`#14161b` background, `#6ee7b7` mint accent, crisp sans-serif text, fixed width/height, no external font dependencies so it renders cleanly in any `<img>` tag or Markdown README).

## 3. Embed Snippet & Firm Submission Flow

1. **Firm Review Pages (`firms/<slug>.html`):**
   - For eligible firms, render a collapsible **"Embed Verified Badge"** block inside `firm-payout-wallets` (or adjacent GEN block) with a one-click copyable HTML/Markdown snippet:
     ```html
     <a href="https://onchainprops.xyz/firms/hypernova" target="_blank" rel="noopener">
       <img src="https://onchainprops.xyz/badges/hypernova.svg" alt="Hypernova onchain payouts verified by OnchainProps" height="28">
     </a>
     ```
2. **Firm Wallet Submission Template:**
   - Add `.github/ISSUE_TEMPLATE/submit-payout-wallet.yml` asking firms for:
     - Firm name & official transparency/docs URL where the address is published
     - Chain, contract/wallet address, role (`payout` / `reserve` / `internal`), token(s)
     - Optional: payout function selector or event signature (if the wallet also sends non-trader transfers)
     - 2–3 sample payout tx hashes
   - Link this template from `/payouts.html` ("Submit your firm's payout wallet") and `CONTRIBUTING.md`.

## 4. Public Machine-Readable Data Docs

- Document the existing public JSON endpoints (`https://onchainprops.xyz/firms.json`, `https://onchainprops.xyz/payouts.json`, `https://onchainprops.xyz/llms.txt`, `https://onchainprops.xyz/llms-full.txt`) in `resources.html` and `README.md` with schema notes and attribution guidance for AI agents, researchers, and aggregators.

## 5. Verification & Tests

- **`build.test.js`:**
  - Every eligible firm has a valid `badges/<slug>.svg` file (well-formed `<svg>…</svg>`, no unescaped `<`/`&`, contains the firm's current `payouts.json` headline figure).
  - No `hidden: true` or `show: false` firm has a generated badge file.
  - Stale badge files are cleaned up when a firm loses eligibility.
  - `.github/workflows/refresh.yml` stages `badges/` when committing daily refreshes.
