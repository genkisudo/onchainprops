# The site

Pages of [onchainprops.xyz](https://onchainprops.xyz): Astro, static, no server. All data is read from the repository root, so the scripts and secrets that collect it work as before. The folder name starts with `_`, like `_lib`, so that GitHub Pages does not publish the sources while it serves the site from the branch.

## Everyday changes

Commit to `main`. The site rebuilds and publishes itself in a few minutes (Actions → **Publish site**).

### Logo of a firm

Put a square image into `_web/public/img/firms-bw/`. The file name is the address of the firm page:

| Firm | Page | File |
| --- | --- | --- |
| Vest Capital | `/firms/vest-capital` | `vest-capital.webp` |
| o2 Turbo | `/firms/o2-turbo` | `o2-turbo.webp` |

- `.webp`, `.png`, `.svg` or `.jpg`, from 176×176 px. A colour image turns black and white by itself, except `.webp`: those are shown as they are.
- Fill the background up to the edges, the site rounds the corners.
- The logo appears everywhere at once: the table on the homepage, the review, discount codes, alternatives. Without a file the site shows initials.

On GitHub: open the folder, **Add file → Upload files**, commit.

### New firm

1. Add the firm to `firms.json`, as before. Required here: `name`, `split`, `website`, `bestFor.label`. It appears in the table, the counters, the filters and, if it has a discount, on `/discount-codes`.
2. Add the logo.
3. Its page `/firms/<name>` opens right away with the facts from `firms.json`. For a full review add `_web/src/firms/<name>.js`: copy a similar firm, for example `northbook.js`, and change the text. `name` must be the same as in `firms.json`.

In a pull request the older **Tests** check also asks for `firms/<name>.html` in the root. A commit straight to `main` does not need it.

To hide a firm, set `"hidden": true` in `firms.json`.

Discounts, codes, links, splits, prices and limits are edited only in `firms.json`. Payout figures inside reviews are filled in from `payouts.json` and the other snapshots. The text of a review is edited in `_web/src/firms/<name>.js`; the old `firms/<name>.html` no longer changes what visitors read.

Some terms are also written in the review text. When the split, max account, $100K price, profit target, drawdowns or payout time in a review differ from `firms.json`, the build lists them, and a pull request fails (`src/facts.js`). Check the firm's own site, then correct whichever side is wrong. The cards under a review and the tags in the comparison guide are built from `firms.json`, so `alternatives` holds only names.

### Length of a review

Keep firm pages short. Aim for about 1,100 words or fewer for the whole review, with tables and FAQ (`northbook.js` is the example).

- State each fact once. The hero cards and tables already show the split, sizes, prices and limits, so do not repeat them in prose.
- Keep what changes a trader's decision: costs, limits, bans, payout conditions, what we could not check. Cut background and worked examples the rule does not need.
- Use one to three sentences per paragraph, and a list for rules. FAQ answers are one to three sentences.
- When you shorten a page, keep every number, caveat and "not tracked" or "could not check" statement that still matters.
- Some sentences carry live figures: `src/live.js` finds them by their wording and replaces them. If you reword one, the build stops and names the text it missed.

### New article

Add `posts/<address>.md`, as before (`posts/_template.md`). It appears on `/blog` and in the feed.

A picture is optional: add the article to `blogArt` in `_web/src/data.js` with the name of one of the ready figures.

### Questions

`faq.json`, as before.

### Calendar link

`call` in `_web/src/data.js`, marked **CALENDAR LINK**. Both “Book a call” buttons on `/growth` use it.

### Newsletter form

`subscribeUrl` in the same file: the address of the Kit form. While it is empty, the form tells visitors that sign-up is not open yet.

### Free AI audit form

The pop-up on `/growth` (`src/components/AuditForm.astro`, `src/scripts/audit.js`); `/growth#audit` opens it directly. Requests go to a Cloudflare Worker (`worker/audit.js`), which sends them to Telegram. The site is static, so the bot token must stay in the Worker: never put it in this repository.

1. In Telegram, message @BotFather, send `/newbot` and keep the token.
2. Everyone who should get requests opens the new bot and presses **Start**: a bot cannot write to a person first. Then open `https://api.telegram.org/bot<token>/getUpdates` and copy each `chat.id`. A group with the bot in it works too, with one id.
3. In Cloudflare, **Workers & Pages → Create Worker**, paste `worker/audit.js`, deploy. Under **Settings → Variables and Secrets** add two secrets: `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_CHAT_IDS` with the ids separated by commas.
4. Put the Worker's address into `auditUrl` in `src/data.js`. While it is empty, the button is not shown.

If a request reaches some of the chats but not all, the visitor sees success and the failure is in the Worker's logs.

### Report incorrect data

The button on firm pages and under the homepage table (`_web/src/components/Report.astro`). It opens a Telegram message to `reportChat` in `_web/src/data.js`, or the GitHub form `.github/ISSUE_TEMPLATE/data-correction.yml`.

### Links to a filtered table

The table on the homepage keeps its tab, filters, sort and search in the address, so you can filter it and copy the link, for example `/?type=onchain&filter=tracked&sort=price`.

### Other texts

| Page | File |
| --- | --- |
| Compare, Glitch, legal pages, toolkit | `_web/src/articles/` |
| Homepage, About, For firms and the rest | `_web/src/pages/` |
| Menu, links, resources on the homepage | `_web/src/data.js` |

## How publishing works

1. The workflows write data to `main`: **Regenerate from firms.json** after each push, **Daily data refresh**, **On-chain refresh**.
2. When one of them succeeds, **Publish site** checks the data, builds `_web/` and publishes it.
3. If a check fails, nothing is published and the last good version stays live. The reason is in the log of the run.

`build.js` stays in use: it writes `sitemap.xml`, `feed.xml`, `llms.txt`, page titles, descriptions and structured data, and the new site takes them from there.

Page addresses are the same as before, `/faq` and `/growth` are new.

### First launch and rollback

- Launch: **Settings → Pages → Build and deployment → Source → GitHub Actions**, then Actions → **Publish site** → **Run workflow**.
- Rollback: switch **Source** back to **Deploy from a branch**, `main`, `/ (root)`. The previous version is still in the repository root and keeps receiving data.

## On your computer

Node 22.23.4 or newer.

```
cd _web
npm ci
npm run dev
```

`npm run build` writes `dist` and lists broken links, `npm run preview` opens the result the way GitHub Pages serves it.
