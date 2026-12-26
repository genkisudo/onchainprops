# Onchain Props

[Onchain Props](https://onchainprops.xyz/) (styled **OnchainProps** on the site) is a comparison and review site for **onchain prop firms**, including Hyperliquid-native firms, Polymarket prop firms, and crypto prop firms.

The live site is **[https://onchainprops.xyz/](https://onchainprops.xyz/)**. This repository is the source for that site, a static [Astro](https://astro.build/) site hosted on GitHub Pages.

Use the site to compare onchain payouts, profit splits, $100k prices, payout speed, profit targets and drawdown rules across the firms listed below. Listings are not endorsements, and this is not financial advice. Some outbound links on the site are affiliate links; the site states that this does not affect its rankings.

## What is an onchain prop firm?

An onchain prop trading firm provides capital to traders, typically in cryptocurrency. Traders usually pay for an evaluation, trade a simulated account priced from a decentralized exchange such as Hyperliquid or a prediction market such as Polymarket, then get a funded account and share the profits with the firm. Many firms pay the trader’s share in stablecoins (such as USDC or USDT) to a non-custodial wallet.

“Onchain prop firm” is a loose label. It covers firms whose rules and payouts live in smart contracts, and firms that trade on a blockchain venue such as Hyperliquid but run everything else on their own servers. The label alone is not proof that payouts or rules can be checked.

## Key pages

- **Homepage / comparison directory:** [https://onchainprops.xyz/](https://onchainprops.xyz/)
- **Onchain prop firm comparison guide:** [https://onchainprops.xyz/compare.html](https://onchainprops.xyz/compare.html)
- **Are onchain prop firms legit? How to check a payout:** [https://onchainprops.xyz/blog/are-onchain-prop-firms-legit](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit)
- **A-book vs B-book / how prop firms make money:** [https://onchainprops.xyz/blog/how-do-prop-firms-make-money](https://onchainprops.xyz/blog/how-do-prop-firms-make-money)
- **Polymarket prop firms:** [https://onchainprops.xyz/blog/polymarket-prop-firms](https://onchainprops.xyz/blog/polymarket-prop-firms)
- **What is Hyperliquid?:** [https://onchainprops.xyz/blog/what-is-hyperliquid](https://onchainprops.xyz/blog/what-is-hyperliquid)
- **Blog index:** [https://onchainprops.xyz/blog.html](https://onchainprops.xyz/blog.html)
- **Discount codes:** [https://onchainprops.xyz/discount-codes](https://onchainprops.xyz/discount-codes)
- **Prop firm EV calculator:** [https://onchainprops.xyz/ev-calculator.html](https://onchainprops.xyz/ev-calculator.html)
- **Resources for onchain traders:** [https://onchainprops.xyz/resources](https://onchainprops.xyz/resources)
- **FAQ:** [https://onchainprops.xyz/faq](https://onchainprops.xyz/faq)
- **For prop firms:** [https://onchainprops.xyz/growth](https://onchainprops.xyz/growth)
- **Machine-readable firm data:** [https://onchainprops.xyz/firms.json](https://onchainprops.xyz/firms.json)
- **AI-oriented summary:** [https://onchainprops.xyz/llms.txt](https://onchainprops.xyz/llms.txt)

Individual firm reviews are linked from the firm names in the tables below.

## Firms covered

The directory currently lists **14 firms** in one comparison table on [the homepage](https://onchainprops.xyz/#firms), with tabs for **All**, **Crypto onchain**, **Crypto offchain** and **Prediction markets**. The snapshot below lists the same firms, grouped by tab. It was last updated on **26 December 2026** from [`firms.json`](https://onchainprops.xyz/firms.json) and [`payouts.json`](https://onchainprops.xyz/payouts.json). Payout figures on the site refresh every 6 hours and terms change often, so check the live table and the firm’s review page before relying on a number.

How to read the columns:

- **Paid (30d):** trader payouts sent from the firm’s known payout wallets over the last 30 days, read from the chain. The site shows these on the homepage payout card and the review pages, not in the table. `—` means we don’t track the firm’s payout wallets yet, not that the firm doesn’t pay. Vanta Trading is `—` because its figure on the site comes from Vanta’s own ledger, not from a wallet we track.
- **Split:** the maximum profit split. “Up to” means the top split depends on plan, add-ons or history.
- **$100k price:** the cheapest $100k plan at list price, without promos. `—` means no $100k plan, or not launched yet.
- **Payout speed:** *Instant* (automatic, under a minute), *Within 24h*, or *Scheduled* (slower than a day).
- **Profit target:** the lowest target across plans. *None* means instant funding with no evaluation.
- **Max drawdown:** the maximum drawdown range across plans.
- `—` anywhere means the data is missing.

### Crypto onchain

Firms whose trading runs on a blockchain venue, mostly Hyperliquid, with some on Arbitrum, Base or Fuel.

| Firm | Best for | Chain | Paid (30d) | Split | $100k price | Payout speed | Profit target | Max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Hypernova](https://onchainprops.xyz/firms/hypernova) | Instant payouts | Hyperliquid / Arbitrum | $2.02M | Up to 90% | $400 | Instant | 9% | 3-7% |
| [Vanta Trading](https://onchainprops.xyz/firms/vanta-trading) | Large accounts | Bittensor / Hyperliquid | — | Up to 100% | $549 | Scheduled | 10% | 5% |
| [Propr](https://onchainprops.xyz/firms/propr) | API trading | Hyperliquid | $910K | 80% | $450 | Within 24h | 9% | 3-8% |
| [Vest Capital](https://onchainprops.xyz/firms/vest-capital) | Multi-asset trading | Arbitrum / Base | — | Up to 95% | — | Within 24h | None | 2-8% |
| [Bungee Funded Perps](https://onchainprops.xyz/firms/bungee-funded-perps) | Base traders | Base / Hyperliquid | — | 80% | $360 | Within 24h | 9% | 3-6% |
| [Carrot Funding](https://onchainprops.xyz/firms/carrot-funding) | Best price for $100k account | Hyperliquid | $3,893 | Up to 90% | $309 | Within 24h | 5% | 3-8% |
| [Northbook](https://onchainprops.xyz/firms/northbook) | Early access | Hyperliquid (prices only) | — | Up to 90% | $425 | Instant | 9% | 3-8% |
| [o2 Turbo](https://onchainprops.xyz/firms/o2-turbo) | Keeping 100% | Fuel | — | Up to 100% | — | Instant | 9% | 4-6% |
| [FUNDED by FOXIFY](https://onchainprops.xyz/firms/funded-by-foxify) | Small accounts | Arbitrum / Berachain / Hyperliquid | — | Up to 80% | — | Instant | 15% | 10-20% |

### Crypto offchain

Crypto-focused funded trading firms whose trading is not onchain. Kept apart from the onchain firms above. Some still pay from a public wallet: we track HyroTrader’s on Solana.

| Firm | Best for | Paid (30d) | Split | $100k price | Payout speed | Profit target | Max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Breakout](https://onchainprops.xyz/firms/breakout) | Static drawdowns | — | Up to 90% | — | Within 24h | 9% | 3-6% |
| [SizeProp](https://onchainprops.xyz/firms/sizeprop) | High splits | — | Up to 95% | $521 | Within 24h | 6.5% | 3-3.5% |
| [HyroTrader](https://onchainprops.xyz/firms/hyrotrader) | Flexible plan types | $289K | Up to 90% | — | Within 24h | None | 5-10% |

### Prediction markets

Funded firms that trade prediction markets (Polymarket and Kalshi), alone or alongside perps. A longer comparison is in [Polymarket Prop Firms](https://onchainprops.xyz/blog/polymarket-prop-firms).

| Firm | Best for | Chain | Paid (30d) | Split | $100k price | Payout speed | Profit target | Max drawdown |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Funding Predicts](https://onchainprops.xyz/firms/funding-predicts) | Polymarket traders | Polymarket | — | Up to 90% | $359 | Scheduled | 6% | 3.7-5% |
| [Catalyst](https://onchainprops.xyz/firms/catalyst) | Low-cost entry | Kalshi / Polymarket | — | Fixed payout | $389 | — | 12% | 4-5% trailing |

On the site, filter pills narrow the table to firms whose **payouts are tracked onchain** (currently Hypernova, Propr, Carrot Funding and HyroTrader), instant payouts, payouts within 24h, Hyperliquid, a $100k plan, or a discount. Whether a firm’s rules are onchain is on its review page. Current discount codes are on [the discount codes page](https://onchainprops.xyz/discount-codes). “Best for” labels are editorial picks, not rankings.

## How reviews and payout tracking work

Profit split and account size are easy to compare. Whether a firm actually pays is the part that costs traders money, and on a public chain it is something you can check. Onchain Props records, for each firm it can, whether **payouts are tracked onchain** and whether **rules are enforced onchain**.

Tracked means we see transfers leaving a firm’s payout wallets. As with withdrawals from a centralized exchange, we cannot tell who controls the receiving wallets, so we never call payouts “verified”, and tracking is not a safety guarantee. Not tracked does not mean a firm is a scam; it means we have not seen its payouts onchain, so you would be relying on trust. Statuses change. Use the live table’s **Payouts tracked** filter and the firm’s review page.

### Checklist before paying for a challenge

From the site’s guide, [Are Onchain Prop Firms Legit?](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit):

1. **Find real payouts with transaction hashes.** A screenshot is not proof. A transaction hash you can open on a block explorer is.
2. **Check the treasury or reserve.** A visible onchain wallet or reserve shows whether there is money behind the promises.
3. **See where the rules live.** If payout eligibility is enforced by a smart contract, no one has to approve it by hand. If rules sit in the firm’s database, you are trusting the firm to apply them.
4. **Know which dashboard you are reading.** Onchain dashboards read from contracts and chain transactions. Offchain dashboards pull from the firm’s own database.
5. **Check how the firm makes money.** Does it earn when you win, or when you fail? See [A-book vs B-book](https://onchainprops.xyz/blog/how-do-prop-firms-make-money).
6. **Look at the team and the entity.** Named founders and a registered entity give you somewhere to go if a payout is refused.

No firm on the directory is described as passing all six perfectly, and nothing guarantees safety. The goal is to know what you are trusting before you pay. A short pre-purchase routine is also in that guide: pick three recent payouts, look each one up on a block explorer, check the treasury, read who approves payouts, and start with the smallest account size.

Red flags called out on that page include payout “proof” without transaction hashes, a ledger you cannot match to a chain, no visible treasury, vague “funded” account types, rules that can change quietly after you pay, and pressure to buy immediately.

## FAQ

### What is an onchain prop firm?

An onchain prop trading firm provides capital to traders, typically in cryptocurrency, once they pass an evaluation. Trading is priced from or settled on decentralized exchanges or prediction markets, and payouts are typically sent in stablecoins. See the longer definition above, or the FAQ on [the homepage](https://onchainprops.xyz/#faq).

### Are onchain prop firms legit?

Some are, and some aren’t. The “onchain” label is not enough. Before you pay, look up payouts by transaction hash, check whether a treasury or reserve is visible, and see whether rules are enforced by smart contracts. The fewer of these a firm can show, the more you are taking its word for it. Full checklist: [Are Onchain Prop Firms Legit?](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit).

### How do I check a prop firm payout?

Ask for payout transaction hashes and look them up on a block explorer. Confirm the amount, the date, and the receiving wallet. If the firm publishes a treasury address, compare its balance to outstanding obligations. Regular stablecoin transfers to many distinct wallets are a stronger signal than screenshots or testimonials. Complement that with the usual checks: audit status, community feedback, and whether the team is publicly known. Most onchain prop firms are not regulated like traditional brokers, so due diligence is on you.

### What is A-booking vs B-booking?

**A-booking** means orders are routed to the real exchange — for example, Hyperliquid’s live order books. The firm does not take the other side of your trade. Profits and losses come from live market conditions, and the firm earns through fees and spread rather than from trader losses.

**B-booking** means orders are executed against a simulated environment that mirrors real market prices. The firm acts as the counterparty. The experience can look identical to live trading, but no orders actually touch the market. A longer explanation is in [How Do Crypto Prop Firms Make Money?](https://onchainprops.xyz/blog/how-do-prop-firms-make-money).

### How do crypto payouts work on these firms?

Most onchain prop firms in the directory pay to a non-custodial wallet in stablecoins such as USDC or USDT, which leaves a public onchain record. Methods and networks vary by firm, and not every firm pays this way. Always check a firm’s payout method on its review page before signing up if self-custody settlement matters to you.

## About this repo

The site is static and has no app server. It has two parts:

- **[`_web/`](_web/README.md)** holds the pages visitors see, built with Astro. They read the data files and `posts/` from the repository root. How to add a logo, a firm or an article, and how to publish or roll back, is in [_web/README.md](_web/README.md).
- **The root** holds the data files, the scripts that collect and check the data, and the previous version of the site (vanilla HTML, CSS and JavaScript), kept as a rollback. Changing the design or review text there does not change the live site.

The **Publish site** workflow (`.github/workflows/pages.yml`) builds `_web/` and publishes it to **GitHub Pages** (custom domain: `onchainprops.xyz`) after the workflows that update data on `main`.

**Single source of truth.** Firm facts (splits, account sizes, chains, drawdowns, payout tracking) live in `firms.json`. FAQ copy lives in `faq.json`. Blog posts are written as Markdown in `posts/`. Review text lives in `_web/src/firms/`. A zero-dependency build script regenerates the root pages plus the files the live site takes from them, including page titles, structured data, `llms.txt`, `feed.xml` and the sitemap:

```bash
node build.js
```

A GitHub Actions workflow runs the same script on every push to `main` and commits the result if files changed. Generated regions are marked `GEN:BEGIN` / `GEN:END`. Edit `firms.json`, `faq.json`, or `posts/`, then run the build. The steps for a firm, a post, or a fix are in [CONTRIBUTING.md](CONTRIBUTING.md).

**On-chain payout numbers.** `payouts.js` reads each firm's `payoutWallets` in `firms.json` and writes `payouts.json` (what the site shows) plus `payouts-state.json` (cursors, so the next run is incremental). Ethereum and Arbitrum use Etherscan V2 (`ETHERSCAN_API_KEY`, free tier). Base and HyperEVM use public RPCs; HyperEVM re-checks every transfer against a canonical node before counting it. Solana uses Helius (`HELIUS_API_KEY`). No paid API and no server at runtime: the site only reads the committed JSON.

Carrot Funding is indexed on both HyperEVM and Arbitrum. The payout sender `0x4aab…2571` and the payout executor `0x77f2…c85e` are counted on each chain. Transfers between Carrot's own wallets, including its treasury address, and deposits into Felix, HyperLend, Across or Circle, are not trader payouts. `carrot.js` reads Carrot's public payout list (no API key) into `carrot.json`, and the indexer compares those days with the on-chain totals. Details are in [onchain-fetcher.md](onchain-fetcher.md).

`.github/workflows/onchain-refresh.yml` runs that indexer every 6 hours and on demand. It tests and publishes the new data itself. Data that looks wrong, such as a total that falls or jumps, waits in one pull request (`bot/onchain-refresh`) for a person to check. A run that only moves timestamps publishes nothing. The daily `refresh.yml` workflow fetches the other stats feeds and does not index payouts.

**Run locally** (Node 22.23.4 or newer):

```bash
cd _web
npm ci
npm run dev
```

Astro prints the local address. To preview the previous version instead, run `python3 -m http.server 8000` in the repository root and open [http://localhost:8000](http://localhost:8000).

**Before a pull request,** run the tests from the root, then build the site with the same link check that pull requests use:

```bash
node --test
cd _web && npm ci && STRICT=1 npm run build
```

The code is under the [MIT License](LICENSE).

## Disclaimer

This is not financial advice. Listings are not an endorsement. Trading involves risk of loss, including the loss of evaluation fees. Always do your own research before trading or depositing funds. Past results are not indicative of future performance. Onchain Props does not offer investment advice.

Some links on the site are affiliate links. The site may earn a commission if you sign up through them, at no extra cost to you. The site states that this never affects its rankings.

## Links

- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)
- Website: [https://onchainprops.xyz/](https://onchainprops.xyz/)
- Compare firms: [https://onchainprops.xyz/compare.html](https://onchainprops.xyz/compare.html)
- Payout checking guide: [https://onchainprops.xyz/blog/are-onchain-prop-firms-legit](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit)
- Firm data (JSON): [https://onchainprops.xyz/firms.json](https://onchainprops.xyz/firms.json)
- X: [https://x.com/onchain_props](https://x.com/onchain_props)
- Telegram: [https://t.me/wtfonchain](https://t.me/wtfonchain)
