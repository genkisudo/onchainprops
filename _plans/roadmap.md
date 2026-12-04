# OnchainProps Roadmap

Internal planning directory. Because `_plans/` starts with an underscore, GitHub Pages (Jekyll) does not publish these files to `onchainprops.xyz`.

## Principles

- **Single source of truth:** All data flows from `firms.json`, `payouts.json`, and `payouts-state.json` through `build.js`.
- **Zero-dependency static site:** Keep the frontend vanilla HTML/CSS/JS and generate static assets at build time whenever possible.
- **Strictly factual verification:** Never publish misleading metrics (e.g., calling a hot wallet balance a solvency/runway ratio) or subjective letter grades that invite affiliate-bias criticism.
- **Keep `CLAUDE.md` and `README.md` for what exists today:** Move rules into `CLAUDE.md` only after a plan ships, then delete or archive the finished spec.

## Initiatives (Recommended Order)

| Priority | Initiative | Spec | Tracking Issue | Status |
| --- | --- | --- | --- | --- |
| 1 | Live `/payouts` dashboard & Payout Watch anomaly alerts | [`payouts-dashboard.md`](./payouts-dashboard.md) | [#96](https://github.com/genkisudo/onchainprops/issues/96) | Planned |
| 2 | Static verified SVG badges & firm wallet submission flow | [`verified-badges.md`](./verified-badges.md) | [#97](https://github.com/genkisudo/onchainprops/issues/97) | Planned |
| 3 | True cost per $1k drawdown calculator & A-vs-B comparison picker | [`drawdown-calculator-compare.md`](./drawdown-calculator-compare.md) | [#98](https://github.com/genkisudo/onchainprops/issues/98) | Planned |

## Why This Order

1. **`/payouts` dashboard first:** Builds directly on Phase 1–3 of `payout-wallets-spec.md` (`payouts.js` + `payouts.json` already track ~$9.56M across Hypernova, Propr, Iceberg, and HyroTrader). Highest data moat, lowest new-data friction.
2. **Verified SVG badges second:** Uses the same `payouts.json` data to give verified firms a reason to link back to `onchainprops.xyz` and nudges the remaining 13 firms to publish payout wallets.
3. **Drawdown calculator & A-vs-B picker third:** Requires adding structured `price100kPlan` metadata to `firms.json` so risk-adjusted pricing math is accurate, then unlocks high-intent conversion UX and targeted comparison pages.

## Small High-Impact Improvements

| Improvement | Tracking Issue | Status |
| --- | --- | --- |
| Surface 30-day verified onchain payouts in homepage comparison tables | [#99](https://github.com/genkisudo/onchainprops/issues/99) | Planned |
| Sync homepage table filters/sort to URL and auto-copy codes on firm sidebar CTAs | [#100](https://github.com/genkisudo/onchainprops/issues/100) | Planned |
| Block internal root files from crawlers and fix non-canonical `resources.html` links | [#101](https://github.com/genkisudo/onchainprops/issues/101) | Planned |
| Eliminate silent drift in `refresh.yml`, `README.md`, and `CLAUDE.md` | [#102](https://github.com/genkisudo/onchainprops/issues/102) | Planned |
