---
title: Best X Accounts for HFT, Market Making and Arbitrage (Especially Hyperliquid)
description: Curated X accounts sharing practical HFT, market making, latency and funding/basis arbitrage for crypto perps. Built for Hyperliquid and onchain prop traders.
seoTitle: Best X Accounts for Crypto HFT, MM and Arbitrage
category: guides
date: 2026-12-17
tldr: A practical list of X accounts that regularly share real HFT, market-making and arbitrage experience (latency, Rust, funding/basis arb, order-book microstructure). Especially useful if you trade Hyperliquid or take onchain prop challenges.
---

Most of the prop firms we track run on Hyperliquid. That means the skills that actually matter — understanding flow, latency, adverse selection, funding, and when to cross the spread — are the same ones professional market makers and HFT desks talk about.

Recently, @cryppimagic (perpdexlist) crowdsourced and then published a solid list of accounts worth following for exactly this. No ranking, just useful people posting real experience. Here’s the list, expanded with why each one is relevant if you’re trading Hyperliquid or taking prop firm challenges.

## Why These Skills Matter for Onchain Prop Traders

On Hyperliquid the order book is enforced onchain. That removes a lot of the CEX matching-engine games Jeff Yan warned about years ago. It also means latency, queue position, funding, and who is taking the other side become more visible and more important.

Whether you’re trying to pass a Hypernova or Propr evaluation, building your own edge, or just want to understand why some traders get consistently paid, the accounts below are currently among the better public sources.

We already covered Jeff Yan’s own 2023 threads in [Hyperliquid Trading Tips: 11 Rules From Founder Jeff Yan](hyperliquid-trading-tips-jeff-yan). Start there if you haven’t.

## Accounts Worth Following

**@chameleon_jeff** (Jeff Yan)  
Hyperliquid founder. Before the HYPE TGE he wrote long, high-signal threads on why to use Rust for HFT, starting in Python, latency, and how professional crypto trading actually works. Still the highest-signal source on the list.

**@LumaoDoggie**  
Posts concrete optimization tricks. Has shared non-obvious ways to shave tens of milliseconds on Hyperliquid.

**@0xLUKE777crypt**  
Running a full series on getting into market making. Good structured starting point if you’re new to the topic.

**@Tristan0x**  
From the Bullet perp DEX team. Grew a market-making book from 10k to 16k and is documenting how to market-make on Bullet. Practical, numbers-first style.

**@PlanemoTrading**  
Runs a TreadFi-style SaaS focused on statistical arbitrage. Occasionally posts real arb results (recently showed ~1k profit in a week on 10k).

**@0xpsyche1**  
Useful comparisons of latency across different hosting providers — practical if you’re colocating or choosing cloud for Hyperliquid nodes.

**@annanay**  
Ex-HFT at major firms, now founder at QFEX. Shares ideas and did a nearly hour-long podcast intro to market making that’s worth the time if you’re starting out.

**@0xevolve**  
Heavy on Rust and low-level HFT infrastructure. Posts on configuration and performance details.

**@supermomonga**  
Japanese trader posting about self-improving software via ML. Different angle on automation.

**@yourQuantGuy**  
Strong Chinese account focused on arbitrage. Covers funding, price differences, and occasional interesting options arb situations.

**@UST_mean**  
Relatively newer to HFT but posts a lot of practical experience (Rust vs Python for latency, etc.).

**@Boywus**  
Detailed posts on HFT, market making, adverse selection, latency and lead-lag arb. Recently broke down Anthropic pre-IPO spreads across markets.

**@ApriloneHS**  
Shares actual numbers from his own arb trading (e.g. Arcus <> Lighter funding arb results).

**@StepOneAi**  
Massive series on high-frequency infrastructure. One of the denser public resources currently available.

**@0xDC_MA** and **@JXiaoLoong**  
Both Chinese accounts focused more on manual / semi-manual arbitrage. They post a lot of real trades and setups. Useful for seeing how people actually size and manage these trades.

**@cryppimagic** (perpdexlist)  
Focuses on basis and funding arbitrage across perp DEXs. Built a large analytics hub specifically to surface arb setups.

## How to Use This List

1. Start with Jeff Yan’s older threads (linked in our existing post) and the market-making series from @0xLUKE777crypt.
2. Follow 4–5 accounts that match what you’re trying to learn (latency, funding arb, pure MM, etc.).
3. When you see a setup or technique, try to map it to Hyperliquid’s public data or to the rules of the prop firm you’re evaluating. Many of these ideas become more verifiable onchain.

No ranking is implied. People drop useful threads and then go quiet; others post consistently. The value is in the archive of specific, experience-based posts rather than hot takes.

## FAQ

### Are these accounts useful if I only trade prop firm challenges?

Yes. Understanding adverse selection, funding, latency and who is on the other side of your trade helps you avoid the worst challenges and size more intelligently even on simulated accounts. Several of the firms we track (Propr especially) hedge publicly on Hyperliquid, so the same microstructure applies.

### Should I try to do pure HFT on a prop firm account?

Usually no. Most prop firm evaluations have daily loss limits, consistency rules and simulated fills. The accounts above are more useful for understanding the market you’re trading into than for running colocation-level strategies inside a challenge.

### Where else can I learn this?

Jeff Yan’s 2023 threads remain some of the highest-signal public writing. Hyperliquid’s own docs and the node/latency posts from the team are also required reading once you get past the basics.

---

Want to see which onchain prop firms actually make their hedging and payouts checkable? Compare them on [onchainprops.xyz](https://onchainprops.xyz/) and follow [@onchain_props](https://x.com/onchain_props).

*List originally compiled and shared by @cryppimagic. Accounts and focus areas change — verify current activity yourself.*
