---
name: verify-payout-invariants
description: Manual skill, loaded only when asked. Checks that firm terms and payout figures agree across firms.json, the payout snapshots, the built pages and llms.txt, and runs the per-feed checks from feed-checks.js. Use only when asked to check payout or firm data, or before reviewing a pull request that changes firms.json, a snapshot or the pages that show them.
argument-hint: "[--base <git ref>]"
disable-model-invocation: true
---

# Verify payout and firm-data invariants

Manual skill: load it only when a data check is asked for. It is not part of the default checks.

`scripts/verify-payout-invariants.mjs` runs every rule below and prints PASS, FAIL, WARN or SKIP for each. It only reads files.

Needs the phase-1 refresh change (`feed-checks.js`). Without it the per-feed rules are skipped and the script exits 2.

## 1. Prepare

1. For a pull request, get it in its own folder: `git fetch origin pull/<n>/head && git worktree add --detach "$(mktemp -d)/pr" FETCH_HEAD`.
2. Run `bash scripts/check.sh`, which also builds `_web/dist`.
3. Don't run the fetchers (`payouts.js`, `hypernova.js` and the others) or `dune-sync.js`. They need keys and write data files.

## 2. Run

```bash
node scripts/verify-payout-invariants.mjs --base origin/main --json /tmp/payout-invariants.json
```

- `--base <ref>`: compare lifetime totals with that ref, to catch a drop a pull request brings in. Without it, lifetime drop is checked against the files themselves. A missing value, or a ref that is not a commit, exits 2.
- `--now <ISO time>`: freeze the clock for the freshness rule.
- `--no-fail-on-stale`: report a stale daily feed as WARN instead of FAIL.
- `--payouts-report-only`: report payouts and carrot feed failures as WARN instead of FAIL.
- `--repo <root>`, `--dist <folder>`: another checkout or build.

Exit 0 when every rule passes, 1 when a rule fails, 2 when it could not run.

## 3. Rules

**Per feed, from `feed-checks.js`** (imported, not copied):

| Rule | Code |
|---|---|
| F1 daily feeds: window order, pass rates 0-100, clockSkew, no lifetime drop, snapshot validators | `checkAll` in `feed-checks.js`, called from `scripts/verify-payout-invariants.mjs` |
| F2 daily feeds fresher than 48h | `checkAll` in `feed-checks.js` |
| F3 payouts and carrot: duplicate payout txs, 24h <= 7d <= 30d <= lifetime, no lifetime drop, shown payout wallets fresher than 36h and without an error. FAIL by default; WARN with `--payouts-report-only` | `checkAll` in `feed-checks.js` |

**Across files:**

| Rule | Code |
|---|---|
| C1 the homepage table lists every visible firm once, in its category, with the max drawdown from `firms.json` | `homeRows`, rule C1 |
| C2 the built `llms.txt` tables list every visible firm once, in its category, with the split and max account from `firms.json`. A missing built file fails | `tableRows`, rule C2 |
| C3 built `llms-full.txt` profiles: split, max account, profit target, daily and max drawdown match `firms.json`. A missing built file fails | `profiles`, rule C3 |
| C4 the compare guide has a card for every visible firm, with a split tag that matches `firms.json`. Nested `<li>` tags are read. A card for a name that is not a visible or hidden firm fails | `compareCards`, rule C4 |
| C5 payout totals and counts on firm pages, and the homepage payout card, match `payouts.json` and `vanta.json`, in the site's own formats; a firm without tracked payouts says "None yet". Recipient counts come from the top card when it has them, otherwise from the per-wallet table. Missing count rows or an empty homepage chart fail | `paidCard`, `homeBars`, `usd`, `big`, rule C5 |
| C6 the pass rate on the Hypernova page matches `dune.json` | rule C6 |
| H1 hidden firms (for example DojiFunded, Iceberg) stay out of the homepage table, `llms.txt`, `llms-full.txt` profiles, `sitemap.xml`, `/discount-codes`, the compare guide and other pages, including blog posts | rule H1 |

## 4. Known results on main (2026-12-31, `059d3d2`)

- F2 fails: `propr.json` has not updated since 2026-12-26, because Propr's payouts endpoint returns 404. This is a real failure.
- H1 fails: DojiFunded is `hidden: true`, but the compare guide's firm-by-firm list still has its card, with a link to `/firms/dojifunded` and its affiliate link. Two blog posts also link to `/firms/dojifunded`. DojiFunded was hidden from the main table on 2026-11-26 and kept its detail page; Iceberg was removed from the compare guide when it was hidden on 2026-12-17. Whether DojiFunded should stay on the compare guide is for the owner to decide. It is reported, not listed as an exception.

## 5. Report

Say which commit or pull request was checked, then each FAIL and WARN with its details, then the notes. Don't change data files, generated pages or GEN blocks to make a rule pass.
