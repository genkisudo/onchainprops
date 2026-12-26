# CLAUDE.md

A static site comparing onchain prop trading firms, at onchainprops.xyz. Merging to `main` publishes it.

## Which version you are editing

- `_web/` (Astro) is what visitors see. Design, layout and review text live in `_web/src/`. Read [`_web/README.md`](_web/README.md) before changing a page, because it covers logos, new firms and sentences that carry live figures.
- The root pages (`index.html`, `firms/*.html`, `compare.html`, `script.js`, `style.css`) are the previous version, kept as a rollback. Editing their prose, CSS or JS does not change the live site.
- `build.js` must still run and pass: `_web/` takes titles, descriptions, JSON-LD, FAQ answers, `sitemap.xml`, `feed.xml` and `llms.txt` from its output.

## Commands

```bash
bash scripts/check.sh    # everything a PR has to pass: all tests and the strict site build, about 15 seconds
node build.js            # after changing firms.json, faq.json or posts/*.md; commit what it writes
node --test              # the tests alone; they need no network and no keys
node --test payouts.test.js    # one test file
cd _web && npm ci        # install, only needed for the site build; check.sh does it for you
```

Read what `build.js` prints. Its warnings about old prices, beaten "Best for" claims and drifted titles ask for a decision, so it never fixes them itself. Ignore a warning that a payout or stats snapshot is old: a scheduled job refreshes it.

## Rules

- Never call payouts "verified" (or "verify", "verifiable", "unverified") in anything a visitor can read, including titles, alt text and ARIA labels. We see transfers leave a wallet, not who receives them. Say "tracked onchain", "seen onchain" or "not tracked", and "check" for what a reader does. The word is fine for other things, such as KYC, and in internal names such as `payoutsVerified`.
- Never edit the data files that the scheduled jobs write (listed in `feed-guard.js`), and don't run their fetchers to refresh them. The next run overwrites the change, and an edited payout figure would be a false claim about a firm. CI fails a PR that changes one. If the owner wants the change, they add the label `data-change`; never add it yourself.
- Don't edit generated content by hand: anything between `GEN:BEGIN` and `GEN:END`, `blog/*.html`, `llms.txt`, `llms-full.txt`, `sitemap.xml` and `feed.xml`. The next build overwrites it. Change `firms.json`, `faq.json` or `posts/` instead.
- Don't write a live figure (payout totals, payout times) into prose. It is wrong within hours. The build fills these in from the snapshots.
- Never commit an API key or paste one into a log. The repo is public. The keys live in GitHub Actions secrets.
- Don't add runtime dependencies to the root scripts. They run on plain Node so the scheduled jobs need no install step.
- Text must be readable without JavaScript, because crawlers and AI readers often don't run it. Render it at build time and enhance it in the browser.

## Firm data

- `firms.json` is the only place for splits, prices, limits, discounts and links. Everything else is derived from it, so a second copy would drift.
- Take terms from the firm's own docs, never from X or review sites, because those are often out of date or paid. Link the page in the PR.
- When you re-check a firm's terms, update `lastVerified`. When you re-check prices, update `priceCheckedAt`. The build warns about old checks from these dates.
- `price100k` is the cheapest $100k plan at list price, without promos, so firms compare fairly.
- `payoutFrequency: "instant"` requires docs that state automatic settlement with no manual approval. Traders choose a firm on this.
- Add a discount code only after the firm has confirmed it, because a dead code costs readers' trust.
- Keep `pageHook` free of splits and account sizes. The description already adds them.
- A new firm also needs a page in `firms/`, a card in `compare.html` and a `README.md` row. [`CONTRIBUTING.md`](CONTRIBUTING.md) has the steps.
- Keep reviews to about 1,100 words, each fact once. Readers compare many firms.

## Payout data

- The headline figure is trader payouts only. Affiliate payouts and other outflows are reported apart, because adding them would overstate what traders got.
- The big number on the homepage card is the top firm's 30-day payouts, not a sum of firms.
- Never present a hot wallet balance as solvency or payout cover. Cold reserves are not indexed.
- Never add Vanta's treasury to its reserve. Most of the treasury is Vanta's own token.
- From Vanta's ledger, store totals only, never rows, transactions or subaccounts.
- Foxify's figures are self-reported and unchecked. Label them that way, and never show them as payouts.
- Propr's "Paid to traders" is the 80% trader share from its own API, so it differs from the wallet figure on the same page. That is not a bug.
- A wallet with `show: false` is indexed but unconfirmed, so keep it off the site.
- Changing a wallet's config in `firms.json` resets its history. The next run backfills it, and `payout-guard.js` will usually hold that update in a PR for the owner to check.
- Payout Watch (`watch.js`) is internal. Never show its alerts on the site, because they are unconfirmed.
- Wallet fields are explained in [`payout-wallets-spec.md`](payout-wallets-spec.md), and running the indexer in [`onchain-fetcher.md`](onchain-fetcher.md).

## Dune queries

- Edit the SQL in `dune/queries/`, never in Dune's web editor. A merge to `main` overwrites the live queries with these files.
- For a new query, create it on Dune first, then add its file as `<id>-<name>.sql`.
- Every Hypernova eval query except `query_9266599` itself must read `query_9266599`, not `hypernova_arbitrum.tradingaccounts_evt_evalaccountcreated`. Since 2026-10-15 Hypernova emits a new event that the decoded table misses, which once froze the pass rate at about 48%.
