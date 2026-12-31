---
name: verify-onchainprops-site
description: Manual skill, loaded only when asked. Opens the built site in a browser and checks pages, the firm table, copy buttons, affiliate links and internal links, with screenshots as evidence. Use only when asked to verify the site in a browser, or to check a pull request's pages before review.
argument-hint: "[base URL of the preview you started]"
disable-model-invocation: true
---

# Verify the site in a browser

Manual skill: load it only when a browser check of the site is asked for. It is not part of the default checks; `scripts/check.sh` is.

The script `scripts/verify-site.mjs` does the checks and writes `summary.json` and screenshots. Look at the screenshots yourself as well: the script cannot see a broken layout.

Only report. Don't edit files, push, comment on GitHub or merge.

## 1. Build and serve

1. For a pull request, get it in its own folder: `git fetch origin pull/<n>/head && git worktree add --detach "$(mktemp -d)/pr" FETCH_HEAD`. Don't run code from a fork.
2. If `firms.json`, `faq.json` or `posts/` changed, run `node build.js` and check that it changes nothing that isn't committed.
3. Run `bash scripts/check.sh`. Stop if it fails.
4. Serve the build you just made, in the background, on a free port. Record the PID, wait until it responds, and confirm it is serving `_web/dist`:

```bash
PORT=$(node -e 'const n=require("net").createServer(); n.listen(0,"127.0.0.1",()=>{console.log(n.address().port); n.close();})')
(cd _web && PORT="$PORT" npm run preview) &
PREVIEW_PID=$!
for i in $(seq 1 50); do curl -sf "http://127.0.0.1:$PORT/" >/dev/null && break; sleep 0.1; done
test "$(curl -sf "http://127.0.0.1:$PORT/" | sha256sum)" = "$(sha256sum < _web/dist/index.html)"
```

Use `http://127.0.0.1:$PORT` as the base URL. If the hash check fails, the preview is not the build you just made: stop.

## 2. Run the check

```bash
node scripts/verify-site.mjs "http://127.0.0.1:$PORT" /tmp/verify-site
```

Options: `--repo <root>` (where `firms.json` is, default the repo that holds the script), `--firm <slug>` (default `hypernova`), `--blog <slug>` (default `what-is-hyperliquid`).

It needs `playwright-core`, which this repo does not depend on, and Chrome. `playwright-core` is looked up in `PLAYWRIGHT_CORE` (path to the package), then in `node_modules`, then in the global pnpm folder. Chrome comes from `CHROME_PATH`, default `/usr/bin/google-chrome`. Nothing is added to the repo's dependencies. Requests to other hosts get an empty reply, so the check needs no network and sends no analytics.

## 3. What it checks

Pages: `/`, `/compare.html`, `/firms/hypernova`, `/blog/what-is-hyperliquid`, each at desktop 1280x800 and mobile 390x844.

| Check | Passes when |
|---|---|
| Page loads | HTTP 200 |
| JavaScript ran | `<html>` has class `js` |
| CSP | 0 `securitypolicyviolation` events |
| Errors | no console errors, no page errors, no failed same-origin requests |
| Home table tabs | Onchain, Offchain and Prediction markets each show exactly the rows of that category, and the address gets `?type=` |
| Home table filter | the "Payouts tracked" chip shows exactly the rows flagged `tracked`. On phones unpressed chips are hidden by design, so there the same filter is opened through `/?filter=tracked` |
| Home table search | "propr" leaves only matching rows |
| Home table sort | profit split sorts high to low (dropdown on desktop, sort button on phones); $100k price sorts low to high on desktop |
| Shared address | `/?type=prediction` opens already filtered |
| Compare page | `/compare.html` is the comparison guide and has no filter or sort controls; the script records that and checks that its contents links jump to their sections |
| Copy buttons | every visible `[data-copy]` button on `/compare.html` and `/discount-codes` says "Copied" and puts its code on the clipboard |
| Affiliate links | on every page in `sitemap.xml` plus `404.html`, every link to a firm `website` of an `isAffiliate` firm in `firms.json`, every `ref=` link and `https://www.ether.fi/@327dc90e` has `sponsored` in `rel`. Finding 0 such links is a failure |
| Internal links | every same-site `href` and `src` on those pages returns 200, including absolute `https://onchainprops.xyz` links, and a `#fragment` on a page points to an element with that id |

Sideways overflow is recorded per page (`horizontalOverflow`) but does not fail the run. Look at the mobile screenshots for it.

## 4. Screenshots to return

From the output folder:

- `home-desktop-1280x800.png`, `home-mobile-390x844.png`, `home-desktop-full.png`
- `compare-desktop-1280x800.png`, `compare-mobile-390x844.png`, `compare-desktop-full.png`
- `firms-hypernova-desktop-1280x800.png`, `firms-hypernova-mobile-390x844.png`, `firms-hypernova-desktop-full.png`
- `blog-what-is-hyperliquid-desktop-1280x800.png`, `blog-what-is-hyperliquid-mobile-390x844.png`, `blog-what-is-hyperliquid-desktop-full.png`
- `home-desktop-sorted-by-split.png`, `home-mobile-sorted-by-split.png`
- `compare-desktop-copy.png`, `compare-mobile-copy.png`, `discount-codes-desktop-copy.png`, `discount-codes-mobile-copy.png`

## 5. Report

Say which build or pull request was checked, then list each failure from `summary.json` with the page and viewport, then anything the screenshots show that the checks don't cover. Attach the screenshots. Kill the preview with `kill "$PREVIEW_PID"`, and remove a worktree you added.
