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

These snapshot files belong to scheduled Actions. Leave them alone. Do not edit one to "fix" it, do not commit a diff of one, and do not run the fetch script:

- `payouts.json` — `.github/workflows/payouts.yml` (`payouts.js`)
- `hypernova.json` — `.github/workflows/hypernova.yml` (`hypernova.js`)
- `propr.json` — `.github/workflows/propr.yml` (`propr.js`)
- `buyback.json` — `.github/workflows/buyback.yml` (`buyback.js`)
- `balance.json` — `.github/workflows/balance.yml` (`balance.js`)

`node build.js` warns when `payouts.json`, `hypernova.json`, `propr.json`, or `buyback.json` is stale and names the fetch script. Ignore that warning. The scheduled job refreshes the file.

## Add or update a firm

`firms.json` holds the numbers. Each firm belongs to one array, and the array is the homepage table it appears in:

- `propFirms` — onchain prop firms
- `predictionMarketFirms` — prediction-market firms
- `cryptoPropFirms` — crypto firms that are not limited to onchain execution

`hidden: true` keeps the detail page and leaves the firm out of the homepage table, the schema, the FAQ, and `llms.txt`. DojiFunded is the current example.

The slug is the firm name, lowercased, with spaces and slashes turned into hyphens and every other character removed (`firmSlug` in `build.js`). "Bungee Funded Perps" is `bungee-funded-perps`.

A new firm is four edits and a build. [Pull request #67](https://github.com/genkisudo/onchainprops/pull/67) (o2 Turbo) is a recent pass at the whole set.

1. **`firms.json`.** Add the object, and set `lastUpdated` at the top of the file when the directory changes. Fields you will usually fill in: `name`, `country`, `split`, `maxAccount`, `profitTarget`, `dailyDrawdown`, `maxDrawdown`, `website`, `publicUrl`, `chain`, `chainPhrase`, `token`, `payoutSpeed`, `rulesOnchain`, `payoutsVerified`, `maxLeverage`, `lastVerified`, `pageHook`. Leave a text field out, or write `TBC` or `soon`, when you do not know the value. `pageHook` is one short sentence for the meta description. Keep the split and the account size out of it; the build adds those. Copy a split the way the firm writes it, so "up to 90%" stays "up to 90%".

   `website` is the link the Visit buttons open. Put an affiliate URL there only when you have one, and set `isAffiliate` to the boolean `true`. Otherwise set it to `false`. Do not write `TBC` or `soon` for it. The build adds `rel="sponsored"` only when `isAffiliate` is `true` and the link's href is that firm's `website` (`relFor` in `build.js`). `publicUrl` is the ordinary homepage. When it is set, the noscript firm table links there instead, and that link stays `noopener noreferrer` even if `isAffiliate` is `true`.

   A discount is `discount` (for example `20% off`) and, when the trader has to type a code, `discountCode`. Leave `discountCode` off when the offer rides on the link. Add a code only after the firm has confirmed it.

2. **`firms/<slug>.html`.** Copy a recent page such as `firms/northbook.html` and replace the writing. The build stops if any of these marker pairs is missing: `firm-description`, `firm-og-description`, `firm-stats`, `firm-breadcrumb`. It inserts `firm-twitter` itself, next to the `og:image` tag (`ensureGenMarker`). Hypernova, Propr, and Vanta have extra markers for live stats. Leave those off a new page.

   You write the `<title>`, the review, and the FAQ JSON-LD. Also replace the copied canonical URL, `og:url`, and `og:title`. The build leaves those as they are. Point canonical and `og:url` at `https://onchainprops.xyz/firms/<slug>`. The build fills the meta description, the stats pills, and the breadcrumb. On a page with no `class="firm-aside"` Key Facts card, it adds a Visit button inside `firm-stats`. It does not rewrite links you copied. Change every firm-specific one, including the Visit button in the aside and the one in the verdict. A hand-written Visit or signup link that points at the affiliate `website` needs `rel="sponsored noopener noreferrer"`. A link to `publicUrl`, the docs, or the rulebook stays `rel="noopener noreferrer"`.

   The build warns when a `%` or `$` figure in the `<title>` no longer matches `firms.json`.

3. **`compare.html`.** Add a `.ca-firm-card` in the firm-by-firm section, next to the other firms of that type. The paragraph is yours. Inside the card, add an empty marker pair named `compare-cta-<slug>`. The build writes the Review and Visit links there, and warns when a visible firm has no pair. The Hypernova lifetime dollar figure lives in an inline `hypernova-lifetime` marker. Leave that one alone.

4. **`README.md`.** Add a row to the matching table, and update the firm count and the "last updated" line in that section so the snapshot matches `firms.json`.

Run `node build.js` and commit the regenerated files with the rest.

### Where the numbers come from

Link the page you used: the firm's docs, rulebook, pricing page, or a block explorer transaction. Record the day you checked in `lastVerified`, as `YYYY-MM-DD`. That date is a maintainer record. Firm pages do not show it. Bump it when you re-check a firm, including when the terms have not changed.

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

`node --test` runs `indexnow.test.js` and does not use the network. Read what `build.js` prints. It warns about a missing compare-card marker, a missing `lastVerified`, and a title that has drifted from the data. A warning that `payouts.json`, `hypernova.json`, `propr.json`, or `buyback.json` is old is for the scheduled job. Ignore it.

The PubSub tests live in `tests.js`. With the local server running, open http://localhost:8000/tests.html.

[#66](https://github.com/genkisudo/onchainprops/pull/66) proposes a larger build-output suite. It is not on `main` yet, so `node --test` is the automated check until that lands.

## Pull requests

One firm, one post, or one fix per PR. Link the source for every figure you add or change.

When the PR touches `firms.json`, `faq.json`, or `posts/`, commit the build output too. The generated diff should be in the PR.

A listing is not an endorsement, and the site is not financial advice. Write the public terms, and write the gaps.
