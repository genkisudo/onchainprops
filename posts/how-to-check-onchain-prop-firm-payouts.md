---
title: How to Check If an Onchain Prop Firm Is Still Paying Out (Red-Flag Checklist)
description: Onchain prop firms pay on public blockchains. Use a 30-second red-flag check, an AI agent, Grok, Dune and Discord to check payouts before you buy a challenge.
seoTitle: How to Check Onchain Prop Firm Payouts (2026)
category: payout-safety
howto: true
date: 2026-11-22
tldr: Onchain prop firms pay on public blockchains, so you can check real transfers instead of trusting screenshots. Find the payout wallet, have an AI agent summarize its outgoing transfers, scan X for recent complaints, check Dune dashboards, Onchain Props and Discord, and test with a small account first.
---

Onchain firms pay out on public blockchains, so you can check the real transfers instead of trusting screenshots or Trustpilot. Here is a fast way to do it before you pay for a challenge.

## 30-Second Red-Flag Check

If any of these apply, slow down:

- **No public payout wallet**, or the firm won't share one when you ask
- **Payouts slowed or stopped** in the last 2 weeks
- **Payouts go to only a few wallets** instead of many different traders
- **Treasury is undisclosed** or looks too small to cover what is owed to traders
- **A wave of complaints on X** about delays, denials or bans in the last 7 days
- **Anonymous team, inactive Discord, no audit**

## 1. Have an AI Agent Check the Payout Wallet

Find a payout wallet address. Connect your AI agent (Claude, Cursor, or any other client that supports MCP) to a blockchain data MCP server like Etherscan. Then ask in plain English:

> Check the outgoing USDC transfers from 0x… over the last 30 days. How many unique wallets got paid, what's the total, and what were the biggest payouts?

The agent pulls the transactions and gives you a summary. Another option is to give the agent a free public RPC endpoint and let it query the wallet. Most chains offer free public RPCs, and the agent can find and use one itself.

## 2. Ask Grok What Traders Are Saying on X

Many traders are on X. When a firm blocks payouts, there is a high chance people post about it there first. Paste this into Grok:

> Compile all X posts from the last 30 days about [firm name and X handle] and its payouts. Include posts mentioning payout delays, denials, account bans, rule changes, or successful payouts.

To check only the latest week, change "30 days" to "7 days."

## 3. Check Dune Dashboards

Our dashboards are on the [blockchain_explorators Dune profile](https://dune.com/blockchain_explorators). They track payouts, reserves and treasury flows for the firms we cover.

## 4. Check Onchain Props

This is what we do. [Onchain Props](https://onchainprops.xyz/) tracks onchain prop firms and checks the payout data for you. The [comparison table](https://onchainprops.xyz/#firms) shows which firms' payouts we track onchain and how fast each firm pays. Firm pages with payout data link to the real transfers on Etherscan or the chain explorer, so you can look at them yourself. Start with [Propr's onchain payout records](../firms/propr) and [Hypernova's onchain payout records](../firms/hypernova), then match a recent transfer on the explorer. Follow [@onchain_props](https://x.com/onchain_props) for updates.

## 5. Check Their Discord

The team should actively reply to users' questions. An empty Discord is a red flag.

## Use Common Sense, and Start Small

Test the payout process with a small account before buying a larger evaluation. For a fuller checklist, see [are onchain prop firms legit](are-onchain-prop-firms-legit), and compare firms in the [live table](https://onchainprops.xyz/#firms).

Not financial advice. Always do your own research.

## FAQ

### How can I check if an onchain prop firm is paying traders?

Find its payout wallet and look at the outgoing transfers on a block explorer, or ask an AI agent connected to a blockchain data MCP server to summarize them. Check how many unique wallets were paid, the total, and the biggest payouts.

### What are the red flags that a prop firm has stopped paying?

No public payout wallet, payouts that slowed or stopped in the last 2 weeks, payouts going to only a few wallets, an undisclosed or tiny treasury, and a wave of X complaints about delays, denials or bans.

### Can an AI agent check prop firm payouts?

Yes. Connect Claude, Cursor or another MCP client to a blockchain data server such as Etherscan, or give it a public RPC endpoint, and ask it to summarize a wallet's outgoing transfers over the last 30 days.

### How do I find out what traders are saying about a prop firm?

Ask Grok to compile X posts from the last 30 days (or 7 days) about the firm and its payouts, covering delays, denials, bans, rule changes and successful payouts.

### Where can I see which onchain prop firms have payouts tracked onchain?

On [Onchain Props](https://onchainprops.xyz/). The comparison table has a filter for firms whose payouts we track, and firm pages link to the underlying onchain payout data.

### Should I buy a large challenge right away?

No. Test the payout process with a small account first.
