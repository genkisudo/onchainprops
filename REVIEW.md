# Review instructions

These rules are only for reviews. `CLAUDE.md` has the project rules, and a review applies those too. Merging to `main` publishes the site within minutes, so a wrong number or claim is live before anyone rereads it.

## What Important means here

Mark a finding Important when merging the change would:

- show a visitor something false about a firm: a wrong split, price, limit, payout figure, discount code or link
- break one of the `CLAUDE.md` rules on what visitors read, above all the ban on calling payouts "verified"
- publish wrong payout data, or stop the scheduled jobs or the publishing
- expose a secret, or let a pull request from a fork reach one
- break a page or a control on the live site, on phones too

Everything else is a Nit at most: style, naming, refactoring, missing comments, and wording that is clumsy but true.

## Evidence

- Cite `file:line` for every claim about behavior. Don't infer it from a name.
- To call a firm's term wrong, quote the firm's own page and link it. If you can't open the page, say that the term is unchecked. Don't call it wrong from memory.
- Before you report a missing check, look for it in `build.test.js`, `_web/scripts/sync.mjs`, `_web/scripts/finish.mjs` and `_web/src/facts.js`.

## Always check

**Firm terms and claims**

- Every firm term, price or discount that the pull request adds or changes has a link to the firm's own site or docs in the description. X and review sites don't count. A missing source is Important.
- A new discount code comes with a statement that the firm confirmed it.
- A changed term is the same everywhere it is written: `firms.json`, `_web/src/firms/<slug>.js`, `_web/src/articles/compare.js`, `faq.json`, `posts/` and the tables in `README.md`. CI compares only the split, max account, $100K price, profit target, drawdowns, payout speed and rules onchain, and only between `firms.json` and the review. Nothing compares leverage, fees, minimum payout, payout frequency or banned strategies.
- "Verified" is not used for payouts in any form. The test only catches the word near "payout", so look for the rest: a badge, filter, heading or alt text that says "Verified" alone.
- Payout totals and other live figures in the text come from the snapshots through `_web/src/live.js`. A typed one goes stale the same day.
- Figures from different sources stay apart: trader payouts and affiliate payouts, wallets we index and a firm's own numbers, Vanta's reserve and its treasury. No text presents a wallet balance as proof that a firm can pay.
- Firms with `hidden: true` and wallets with `show: false` don't appear on any page.

**Payout and stats scripts**

- A transfer can't be counted twice when it is fetched again, and moves between a firm's own wallets, bridges and yield venues aren't payouts. Both mistakes have been published before.
- When a call fails or returns part of the data, the script keeps the last good file.
- A change to how `payouts.js` or a fetcher counts comes with a test for that case.
- A new snapshot is in `FEEDS` in `watch.js`, or nobody is told when it stops updating. If the site shows it, `_web/scripts/sync.mjs` checks its numbers.
- A changed wallet in `firms.json` resets that wallet's history. The description says so.

**Workflows**

- Jobs that use secrets run only on a schedule, by hand or from `main`, never on `pull_request` or `pull_request_target`. `MAIN_PUSH_KEY` is used only by jobs in the `main-push` environment.
- A new workflow that commits to `main` is in the `workflow_run` list in `pages.yml`. Otherwise its changes are not published.

**Pages**

- A changed control works in combination: tab, filter, search, sort and "Show all" on the firm table, at phone width too.
- Number fields accept `1,000` as well as `1000`.
- Text from an outside API is escaped before it reaches `set:html` or `innerHTML`.

## Do not report

- What CI already fails on: stale generated files, broken links, unpaired `GEN` markers, invalid JSON-LD, missing `rel="sponsored"`, edited data files, and the terms listed above as compared.
- Generated content: `blog/*.html`, `llms.txt`, `llms-full.txt`, `sitemap.xml`, `feed.xml` and everything between `GEN:BEGIN` and `GEN:END`. Report the problem in its source instead.
- `package-lock.json`, `amplitude.min.js` and `_plans/`.
- Design, CSS and prose of the root pages (`index.html`, `firms/*.html`, `compare.html`, `script.js`, `style.css`). They are the rollback copy. Do review their `<title>` and JSON-LD, because the live site takes those from them.
- Choices the owner has made: the order of firms, HyroTrader missing from the homepage payout card, Vanta's 30-day figure shown there without a mark, and Propr's "Paid to traders" being different from its wallet figure.

A pull request from `bot/onchain-refresh` is the exception for data files. The payout data is the change there, so check the reasons in its description against the transactions, and skip the generated pages.

## Volume

Report at most five Nits and give the number of the rest. When you review a pull request again, report only Important findings and what happened to the earlier ones. If nothing is Important, say so in the first line.
