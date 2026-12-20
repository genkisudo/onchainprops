# Contributing

The site is static HTML, CSS, and JavaScript. Firm facts live in `firms.json`, FAQ copy in `faq.json`, and posts in `posts/`. `node build.js` writes the pages and data files that are derived from those. Nothing needs `npm install` to preview the site. Conduct is in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Preview

From the repo root:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000 and click through the page you changed. Firm reviews, the compare guide, and the blog are ordinary files.

The build and the Node tests need Node. GitHub Actions uses Node 22.

## Generated files

`node build.js` rewrites every region marked `<!-- GEN:BEGIN key -->` … `<!-- GEN:END key -->` in HTML, and `// GEN:BEGIN key` … `// GEN:END key` in `script.js`. It also rewrites `llms.txt`, `llms-full.txt`, `sitemap.xml`, `feed.xml`, and every file in `blog/`.

Change the source, then run the build. The next build overwrites a hand-edit inside a marker.

`.github/workflows/build.yml` runs only on a push to `main`. It runs `node build.js` and commits a fixed list: `index.html`, `compare.html`, `discount-codes.html`, `script.js`, `llms.txt`, `llms-full.txt`, `sitemap.xml`, `feed.xml`, `firms/`, `blog.html`, `blog/`, and the IndexNow key file. It does not run on pull requests, so the PR should already contain the build output.

These snapshot files belong to scheduled workflows. Leave them alone. Do not edit one to "fix" it, do not commit a diff of one, and do not run the fetch script, even when a build warning tells you to:

- `.github/workflows/onchain-refresh.yml` (every 6 hours, opens a `bot/onchain-refresh` PR):
  - `payouts.json` and `payouts-state.json` (`payouts.js`)
  - `carrot.json` (`carrot.js`)
- `.github/workflows/refresh.yml` (daily):
  - `hypernova.json` (`hypernova.js`)
  - `propr.json` (`propr.js`)
  - `dune.json` (`dune.js`)
  - `buyback.json` (`buyback.js`)
  - `balance.json` (`balance.js`)
  - `vault.json` (`vault.js`)

If `node build.js` changes one of these files, restore it with `git checkout -- <file>` before you commit.

## Add or update a firm

`firms.json` holds the numbers. Each firm belongs to one array, and the array is the homepage table it appears in:

- `propFirms` — onchain prop firms
- `predictionMarketFirms` — prediction-market firms
- `cryptoPropFirms` — crypto firms that are not limited to onchain execution

`hidden: true` keeps the detail page and leaves the firm out of the homepage table, the schema, the FAQ, and `llms.txt`. DojiFunded is the current example.

The slug is the firm name, lowercased, with spaces and slashes turned into hyphens and every other character removed (`firmSlug` in `_lib/helpers.js`). "Bungee Funded Perps" is `bungee-funded-perps`.

A new firm is four edits and a build. [Pull request #67](https://github.com/genkisudo/onchainprops/pull/67) (o2 Turbo) is a recent pass at the whole set.

1. **`firms.json`.** Add the object, and set `lastUpdated` at the top of the file when the directory changes. Fields you will usually fill in: `name`, `country`, `split`, `maxAccount`, `profitTarget`, `dailyDrawdown`, `maxDrawdown`, `website`, `publicUrl`, `chain`, `chainPhrase`, `token`, `payoutSpeed`, `rulesOnchain`, `payoutsVerified`, `maxLeverage`, `lastVerified`, `pageHook`. Leave a text field out, or write `TBC` or `soon`, when you do not know the value. `pageHook` is one short sentence for the meta description. Keep the split and the account size out of it; the build adds those. Copy a split the way the firm writes it, so "up to 90%" stays "up to 90%".

   Every visible firm (not `hidden`) also needs these, or the build stops:

   - `bestFor`: exactly one `{ "label": "…", "check": "…" }`, shown as one line under the firm name in the homepage table. `check` is optional and is one of `fastest`, `cheapest`, `split`, `account`. With a check, the build warns when another firm now beats the claim. It never changes the label, so update it yourself.
   - `payoutFrequency`: one of `instant`, `on-demand`, `daily`, `weekly`, `biweekly`, `monthly`, `milestone`, `one-time`, `unknown`. Use `instant` only when the firm's docs say payouts settle automatically with no manual approval.
   - `payoutSource`: an `https` link on the firm's own domain (the same domain as `publicUrl`) that states the payout rules. Take it from the firm's docs, never from X or review sites. It may be left out only when `payoutFrequency` is `unknown`.
   - `payoutNote` (optional): 40 characters at most, no `<`, and no "instant" unless `payoutFrequency` is `instant`.

   A hidden firm must not set `payoutFrequency`, `payoutNote`, or `payoutSource`.

   `price100k` is the cheapest $100k plan at list price, with no promos or discounts (for example `$389` or `From $549`), or `Coming soon` / `No $100k`. Record the day you checked it in `priceCheckedAt` (`YYYY-MM-DD`). The build warns when that date is more than 31 days old.

   `website` is the link the Visit buttons open. Put an affiliate URL there only when you have one, and set `isAffiliate` to the boolean `true`. Otherwise set it to `false`. Do not write `TBC` or `soon` for it. The build adds `rel="sponsored"` only when `isAffiliate` is `true` and the link's href is that firm's `website` (`relFor` in `_lib/helpers.js`). `publicUrl` is the ordinary homepage used in `ItemList` JSON-LD, `llms.txt`, and `payoutSource` domain checks.

   A discount is `discount` (for example `20% off`) and, when the trader has to type a code, `discountCode`. Leave `discountCode` off when the offer rides on the link. Add a code only after the firm has confirmed it.

2. **`firms/<slug>.html`.** Copy a recent page such as `firms/northbook.html` and replace the writing. The build stops if any of these marker pairs is missing: `firm-description`, `firm-og-description`, `firm-stats`, `firm-breadcrumb`. It inserts `firm-twitter` (next to the `og:image` tag), `firm-footer-extras` (before `</main>`), and `firm-webpage` (when the firm has an `updated` date) itself. Hypernova, Propr, and Vanta have extra markers for live stats. Leave those off a new page.

   You write the `<title>`, the review, and the FAQ JSON-LD. Also replace the copied canonical URL, `og:url`, and `og:title`. The build leaves those as they are. Point canonical and `og:url` at `https://onchainprops.xyz/firms/<slug>`. The build fills the meta description, the stats pills, and the breadcrumb. On a page with no `class="firm-aside"` Key Facts card, it adds a Visit button inside `firm-stats`. It does not rewrite links you copied. Change every firm-specific one, including the Visit button in the aside and the one in the verdict. A hand-written Visit or signup link that points at the affiliate `website` needs `rel="sponsored noopener noreferrer"`. A link to `publicUrl`, the docs, or the rulebook stays `rel="noopener noreferrer"`.

   The build warns when a `%` or `$` figure in the `<title>` no longer matches `firms.json`.

3. **`compare.html`.** Add a `.ca-firm-card` in the firm-by-firm section, next to the other firms of that type. The paragraph is yours. Inside the card, add an empty marker pair named `compare-cta-<slug>`. The build writes the Review and Visit links there, and warns when a visible firm has no pair. The Hypernova lifetime dollar figure lives in an inline `hypernova-lifetime` marker. Leave that one alone.

4. **`README.md`.** Add a row to the matching table, and update the firm count and the "last updated" line in that section so the snapshot matches `firms.json`.

Run `node build.js` and commit the regenerated files with the rest.

### Where the numbers come from

Link the page you used: the firm's docs, rulebook, pricing page, or a block explorer transaction. Record the day you checked in `lastVerified`, as `YYYY-MM-DD`. That date is a maintainer record. Firm pages do not show it. Bump it when you re-check a firm, including when the terms have not changed. The build warns when it is more than 90 days old.

Bump optional `updated` (`YYYY-MM-DD`) only when the firm page's visible content changes; not for head-only, homepage-table or compare-only changes.

Say what you could not verify. `payoutsVerified` is `"Yes"`, `"No"`, or `"Work in progress"`. `"Yes"` means payouts were found that a reader can check. It is not a safety guarantee. `"No"` means not checked yet. `"Work in progress"` means verification is incomplete.

## Blog posts

Copy `posts/_template.md` to `posts/<slug>.md`.

Front matter needs `title`, `description` (about 150–160 characters), `category`, `date`, and `tldr`. `seoTitle` is optional. `category` is one of `general`, `payout-safety`, `guides`, `reviews`. A `## FAQ` section with `###` questions becomes FAQPage schema.

Run `node build.js`. It writes `blog/<slug>.html`, the cards and schema on `blog.html`, the RSS feed, and the sitemap. Edit the Markdown after that, then build again.

## Checks

```bash
node build.js
node --test
```

`node --test` runs every `*.test.js` file: `build.test.js`, `carrot.test.js`, `dune.test.js`, `indexnow.test.js`, `payouts.test.js`, `vault.test.js`, and `watch.test.js`. `build.test.js` fails when the committed generated files are stale, so run `node build.js` and commit its output first. The same tests run on every pull request.

Read what `build.js` prints. These warnings are about your change, so fix them:

- a visible firm with no `compare-cta-<slug>` marker pair in `compare.html`
- a `%` or `$` figure in a firm page `<title>` that no longer matches `firms.json`
- `lastVerified` more than 90 days old, or `priceCheckedAt` more than 31 days old, for a firm you touched
- a `bestFor` label that another firm now beats
- a firm with indexed payout wallets whose `payoutsVerified` is not `"Yes"`

These warnings are for the scheduled jobs. Ignore them, and do not run the script they name:

- `payouts.json is older than 3 days — run payouts.js`
- `onchain payouts differ from … own payout stats` (a reconciliation check on the payout data)

## Pull requests

Fork the repository, create a branch from `main`, and open the pull request against `genkisudo/onchainprops:main`. Maintainers with write access can branch in the repository instead. Do not push to `main` directly.

One firm, one post, or one fix per PR. Link the source for every figure you add or change.

When the PR touches `firms.json`, `faq.json`, or `posts/`, commit the build output too. The generated diff should be in the PR.

A listing is not an endorsement, and the site is not financial advice. Write the public terms, and write the gaps.
