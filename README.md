# Onchain Props

[Onchain Props](https://onchainprops.xyz/) (styled **OnchainProps** on the site) is a comparison and review site for **onchain prop firms**, including Hyperliquid-native firms, Polymarket prop firms, and crypto prop firms.

The live site is **[https://onchainprops.xyz/](https://onchainprops.xyz/)**. This repository is the source for that site, which is a static vanilla HTML/JS project hosted on GitHub Pages.

Use the site to compare evaluations, profit splits, account sizes, chains, drawdown rules, and payout verification across the firms listed below. Listings are not endorsements, and this is not financial advice. Some outbound links on the site are affiliate links; the site states that this does not affect its rankings.

## What is an onchain prop firm?

An onchain prop trading firm provides capital to traders, typically in cryptocurrency. Traders usually pass an evaluation by trading on decentralized exchanges or onchain protocols rather than legacy brokers, then share profits with the firm. Many firms pay the trader’s share in stablecoins (such as USDC or USDT) to a non-custodial wallet.

“Onchain prop firm” is a loose label. It covers firms whose rules and payouts live in smart contracts, and firms that trade on a blockchain venue such as Hyperliquid but run everything else on their own servers. The label alone is not proof that payouts or rules can be verified.

## Key pages

- **Homepage / comparison directory:** [https://onchainprops.xyz/](https://onchainprops.xyz/)
- **Onchain prop firm comparison guide:** [https://onchainprops.xyz/compare.html](https://onchainprops.xyz/compare.html)
- **Are onchain prop firms legit? How to verify a payout:** [https://onchainprops.xyz/blog/are-onchain-prop-firms-legit](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit)
- **A-book vs B-book / how prop firms make money:** [https://onchainprops.xyz/blog/how-do-prop-firms-make-money](https://onchainprops.xyz/blog/how-do-prop-firms-make-money)
- **Polymarket prop firms:** [https://onchainprops.xyz/blog/polymarket-prop-firms](https://onchainprops.xyz/blog/polymarket-prop-firms)
- **What is Hyperliquid?:** [https://onchainprops.xyz/blog/what-is-hyperliquid](https://onchainprops.xyz/blog/what-is-hyperliquid)
- **Blog index:** [https://onchainprops.xyz/blog.html](https://onchainprops.xyz/blog.html)
- **Machine-readable firm data:** [https://onchainprops.xyz/firms.json](https://onchainprops.xyz/firms.json)
- **AI-oriented summary:** [https://onchainprops.xyz/llms.txt](https://onchainprops.xyz/llms.txt)

Individual firm reviews are linked in the tables below.

## Firms covered

The directory currently reviews **18 firms**, grouped the way the site groups them. Figures below are from [`firms.json`](https://onchainprops.xyz/firms.json), last updated **27 November 2026**. Terms change often — check the live review page and the `lastVerified` date before relying on a number. Quote splits exactly as written; do not round a conditional split to its maximum. “TBC”, “soon”, and blank fields mean the value is unknown.

### Onchain prop firms

These are the core onchain funding firms in the directory. Most that are live today run on Hyperliquid; others use or plan to use Hyperliquid, or run on venues such as Arbitrum, Base, or gTrade.

| Firm | Review | Chain | Profit split | Max account | Payouts verified | Rules onchain | Last verified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hypernova | [Review](https://onchainprops.xyz/firms/hypernova) | Hyperliquid | 80% (90% add-on) | $300,000 | Yes | Yes | 2026-11-17 |
| Propr | [Review](https://onchainprops.xyz/firms/propr) | Hyperliquid | 80% | Up to $300k | Yes | No | 2026-11-17 |
| Bungee Funded Perps | [Review](https://onchainprops.xyz/firms/bungee-funded-perps) | Base / Hyperliquid | 80% | $100,000 | No | No | 2026-11-27 |
| Vanta Trading | [Review](https://onchainprops.xyz/firms/vanta-trading) | Bittensor / Hyperliquid | Up to 100% | $100,000 | Work in progress | No | 2026-11-21 |
| Iceberg | [Review](https://onchainprops.xyz/firms/iceberg) | Hyperliquid | 80% | $100,000 | No | No | 2026-10-16 |
| Vest Capital | [Review](https://onchainprops.xyz/firms/vest-capital) | Arbitrum / Base | Up to 95% | $25,000 | No | No | 2026-11-06 |
| Cashed | [Review](https://onchainprops.xyz/firms/cashed) | Hyperliquid / Polymarket | Up to 90% | $322,500 | No | No | 2026-10-29 |
| Carrot Funding | [Review](https://onchainprops.xyz/firms/carrot-funding) | gTrade, Hyperliquid (soon) | 80% | $50k ($100k soon) | Yes | No | 2026-07-08 |
| DojiFunded | [Review](https://onchainprops.xyz/firms/dojifunded) | Arbitrum | Up to 90% | $100,000 | Yes | No | 2026-08-27 |
| FUNDED by FOXIFY | [Review](https://onchainprops.xyz/firms/funded-by-foxify) | Hyperliquid (soon) | Up to 90% | $10,000 | No | No | 2026-06-26 |
| Northbook | [Review](https://onchainprops.xyz/firms/northbook) | Hyperliquid (prices only) | 80% (90% add-on) | $50,000 | No | No | 2026-11-27 |
| o2 Turbo | [Review](https://onchainprops.xyz/firms/o2-turbo) | Fuel | 100% | $20,000 | No | Yes | 2026-11-28 |

As of November 2026, the directory’s own FAQ states that Vanta Trading offers the highest listed profit split (up to 100%), Vest Capital offers up to 95%, and Cashed has the largest listed max account ($322,500). Those are snapshot figures from the comparison table, not a recommendation.

### Prediction market prop firms

Funded firms focused on prediction markets (Polymarket).

| Firm | Review | Chain | Profit split | Max account | Payouts verified | Rules onchain | Last verified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Funding Predicts | [Review](https://onchainprops.xyz/firms/funding-predicts) | Polymarket | Up to 90% | $150,000 | — | TBC | 2026-08-27 |
| Catalyst | [Review](https://onchainprops.xyz/firms/catalyst) | Polymarket | Fixed payout | $50,000 | No | No | 2026-11-03 |

A longer comparison of Polymarket prop firms is in [Polymarket Prop Firms](https://onchainprops.xyz/blog/polymarket-prop-firms).

### Crypto prop firms

Funded trading firms focused on crypto, not limited to onchain execution. These are kept in a separate category from the onchain firms above.

| Firm | Review | Profit split | Max account | Payouts verified | Rules onchain | Last verified |
| --- | --- | --- | --- | --- | --- | --- |
| Breakout | [Review](https://onchainprops.xyz/firms/breakout) | 80% (90% add-on) | $200,000 | No | No | 2026-11-17 |
| SizeProp | [Review](https://onchainprops.xyz/firms/sizeprop) | Up to 95% | $100,000 | No | No | 2026-08-21 |
| HyroTrader | [Review](https://onchainprops.xyz/firms/hyrotrader) | Up to 90% | $200,000 | No | No | 2026-11-04 |

## How reviews and payout verification work

Profit split and account size are easy to compare. Whether a firm actually pays is the part that costs traders money, and on a public chain it is something you can check. Onchain Props records, for each firm it can, whether **payouts have been verified** and whether **rules are enforced onchain**.

A **Yes** for payouts verified means payouts were found that could be checked (for example, with public transaction hashes). It is not a safety guarantee. A **No** does not mean a firm is a scam; it means payouts have not been verified yet, so you would be relying on trust. **Work in progress** means verification is incomplete. Statuses change — use the live table and the firm’s review page.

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

An onchain prop trading firm provides capital to traders, typically in cryptocurrency, and usually requires them to pass an evaluation by trading on decentralized exchanges or specific onchain protocols rather than legacy brokers. See the longer definition above, or the FAQ on [the homepage](https://onchainprops.xyz/#faq).

### Are onchain prop firms legit?

Some are, and some aren’t. The “onchain” label is not enough. Before you pay, verify payouts with transaction hashes, check whether a treasury or reserve is visible, and see whether rules are enforced by smart contracts. The fewer of these a firm can show, the more you are taking its word for it. Full checklist: [Are Onchain Prop Firms Legit?](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit).

### How do I verify a prop firm payout?

Ask for payout transaction hashes and look them up on a block explorer. Confirm the amount, the date, and the receiving wallet. If the firm publishes a treasury address, compare its balance to outstanding obligations. Regular stablecoin transfers to many distinct wallets are a stronger signal than screenshots or testimonials. Complement that with the usual checks: audit status, community feedback, and whether the team is publicly known. Most onchain prop firms are not regulated like traditional brokers, so due diligence is on you.

### What is A-booking vs B-booking?

**A-booking** means orders are routed to the real exchange — for example, Hyperliquid’s live order books. The firm does not take the other side of your trade. Profits and losses come from live market conditions, and the firm earns through fees and spread rather than from trader losses.

**B-booking** means orders are executed against a simulated environment that mirrors real market prices. The firm acts as the counterparty. The experience can look identical to live trading, but no orders actually touch the market. A longer explanation is in [How Do Crypto Prop Firms Make Money?](https://onchainprops.xyz/blog/how-do-prop-firms-make-money).

### How do crypto payouts work on these firms?

Most onchain prop firms in the directory pay to a non-custodial wallet in stablecoins such as USDC or USDT, which leaves a public onchain record. Methods and networks vary by firm, and not every firm pays this way. Always check a firm’s payout method on its review page before signing up if self-custody settlement matters to you.

## About this repo

This repo is a **static site**: vanilla HTML, CSS, and JavaScript, deployed to **GitHub Pages** from the `main` branch (custom domain: `onchainprops.xyz`). There is no app server.

**Single source of truth.** Firm facts (splits, account sizes, chains, drawdowns, payout verification) live in `firms.json`. FAQ copy lives in `faq.json`. Blog posts are written as Markdown in `posts/` and built into `blog/`. A zero-dependency build script regenerates derived copies — including table data, some `index.html` regions, `llms.txt`, and the sitemap:

```bash
node build.js
```

A GitHub Actions workflow runs the same script on every push to `main` and commits the result if files changed. Generated regions are marked `GEN:BEGIN` / `GEN:END`. Edit `firms.json`, `faq.json`, or `posts/`, then run the build. The steps for a firm, a post, or a fix are in [CONTRIBUTING.md](CONTRIBUTING.md).

**Run locally:**

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Disclaimer

This is not financial advice. Listings are not an endorsement. Trading involves risk of loss, including the loss of evaluation fees. Always do your own research before trading or depositing funds. Past results are not indicative of future performance. Onchain Props does not offer investment advice.

Some links on the site are affiliate links. The site may earn a commission if you sign up through them, at no extra cost to you. The site states that this never affects its rankings.

## Links

- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md)
- Website: [https://onchainprops.xyz/](https://onchainprops.xyz/)
- Compare firms: [https://onchainprops.xyz/compare.html](https://onchainprops.xyz/compare.html)
- Payout verification guide: [https://onchainprops.xyz/blog/are-onchain-prop-firms-legit](https://onchainprops.xyz/blog/are-onchain-prop-firms-legit)
- Firm data (JSON): [https://onchainprops.xyz/firms.json](https://onchainprops.xyz/firms.json)
- X: [https://x.com/onchain_props](https://x.com/onchain_props)
- Telegram: [https://t.me/wtfonchain](https://t.me/wtfonchain)
