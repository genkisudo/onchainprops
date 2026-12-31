---
title: How the Math of Prop Firm Evaluations Actually Works (Even With No Edge)
description: "A no-edge trader can still pass about 29% of prop firm evaluations. We re-ran the simulation: pass rates, risk size, trailing drawdown and consistency rules."
seoTitle: Prop Firm Evaluation Math, Even With No Edge (2026)
category: guides
date: 2026-12-20
updated: 2026-12-31
tldr: A fixed fee caps what an evaluation can cost you, while a funded payout is uncapped. In a 200,000-run simulation, a no-edge trader risking half a $2,000 trailing drawdown passed 28.8% of evaluations, about $347 per funded account. That only works with fixed risk, no costs and perfect discipline, and real results will be worse.
---

A prop firm evaluation is a bet with a capped downside: you can lose the fee and nothing more. The payout on the other side is not capped the same way. That asymmetry is why some traders treat evaluations as cheap tickets rather than precious accounts. [@EGarlandTrader laid out the math in a recent thread](https://x.com/EGarlandTrader/status/2134357345346158988). We re-ran it ourselves to see which numbers hold and which depend on the assumptions.

This is not financial advice. It is a guide to how rules and probability interact, so you can read a firm's rules and see what they do to your odds.

## The Setup Being Tested

The thread models one $50,000 evaluation with a $100 fee:

| Rule | Evaluation | Funded account |
|------|------------|----------------|
| Profit target | $3,000 | None |
| Max drawdown | $2,000, end-of-day trailing | $2,000 trailing, locks at $50,100 once you close at $52,100 |
| Consistency rule | Best day ≤ 50% of total profit | Not modeled |
| Daily loss limit | None | None |
| The trade | Risk $1,000 to make $1,520 | Risk $1,000 to make $4,000 |
| Trades per day | One | One |

"No edge" means a 40% win rate on the 1:1.5 trade and 20% on the 1:4 trade. Both are roughly break-even per trade. On a personal account this strategy goes nowhere. Once the funded floor locks at $50,100, the simulation switches to 50/50 $150 trades to clear 5 winning days per payout, takes up to two payouts at a 90% split (each capped at 50% of current profit or $2,000), and stops.

## Why a No-Edge Trader Can Still Come Out Ahead

The fee is the most you can lose on a ticket. In our simulation (200,000 runs per setup, fixed seed), the no-edge trader:

| Result | Our simulation | The thread |
|--------|----------------|------------|
| Passes the evaluation | 28.8% | 28.8% |
| Average trades to finish a ticket | 3.2 | 3.2 |
| Cost per funded account ($100 ÷ pass rate) | $347 | $348 |
| Funded accounts that get paid at least once | 36.1% | 36.1% |
| Tickets that end in a payout | 10.4% | 10.4% |
| Average net per $100 ticket | +$148 | +$172 |

The pass and payout rates match. The net per ticket depends on how you model withdrawals. The thread's version pays an average of $2,619 per paid account. Ours pays $2,378 because we capped each withdrawal at 50% of current profit, so it comes out at +$148 rather than +$172. Both are positive, and both mean **nine tickets in ten pay nothing**.

Run your own numbers in the [EV Calculator](../ev-calculator.html) (expand the pass-rate calculator to enter your win rate, risk-to-reward, risk as a % of max drawdown, and static or trailing drawdown; note that it does not model consistency or daily loss rules).

## Risk Per Trade: Why Half the Drawdown

Same no-edge trader, same $2,000 trailing drawdown. Only the size changes:

| Risk per trade | % of drawdown | Pass rate | Average trades per ticket | Cost per funded |
|----------------|---------------|-----------|---------------------------|-----------------|
| $200 | 10% | 26.8% | 62 | $373 |
| $500 | 25% | 26.6% | 11 | $376 |
| $1,000 | 50% | 28.8% | 3 | $347 |
| $2,000 | 100% | 16.0% | 1-2 | $627 |

With no edge, trading smaller does not buy a higher pass rate. It just takes 20 times as many trades. Going all in is worse, because one loss ends the ticket and a single win can't clear the consistency rule. Risking half the drawdown gives you two losses of room and a short ticket.

**The opposite holds if you have a real edge.** With a 45% win rate, risking $250 against a static drawdown passed 79.2% of the time, against 51.7% at $1,000. Small size only helps when each trade is worth something.

## Trailing vs Static Drawdown

A static drawdown stays $2,000 below your starting balance. An end-of-day trailing drawdown follows your best close upward, so every winning day that doesn't finish the job uses up room.

| Trader, risk | Static | Trailing |
|--------------|--------|----------|
| No edge, $1,000 | 40.6% | 28.8% |
| No edge, $250 | 43.0% | 26.7% |
| Modest edge (45%), $1,000 | 51.7% | 36.9% |
| Modest edge (45%), $250 | 79.2% | 56.7% |

Static wins at every size. Check which one you are buying. For example, from our review pages:

- [Hypernova](../firms/hypernova): 1-step assessments with **static** drawdown of 3% to 8% depending on the risk tier, and a 3% to 5% daily loss limit.
- [Propr](../firms/propr): 1-step accounts use a **static** drawdown (6% Classic, 3% Turbo, 5% Pro, 5% 1-Step Max). 2-step accounts use a **trailing** drawdown of 8% that stops at the starting balance. Pro 1-Step and Classic 2-Step are no longer sold; accounts bought earlier keep those limits.
- [Vanta Trading](../firms/vanta-trading): Classic accounts have a 5% **static** max loss. Pro accounts switch to an 8% **end-of-day trailing** limit.

## How Consistency Rules Change the Math

A consistency rule caps how much of your total profit can come from one day. With two wins of $1,520 ($3,040 total), each day is exactly half, so a 50% rule costs nothing. Tighter caps force more winning days:

| Consistency cap | Pass rate | Average trades | Cost per funded |
|-----------------|-----------|----------------|-----------------|
| None | 28.8% | 3.2 | $347 |
| 50% | 28.8% | 3.2 | $347 |
| 40% | 17.8% | 3.6 | $561 |
| 30% | 12.6% | 3.9 | $792 |
| 20% | 4.8% | 4.2 | $2,076 |

Sizing down to $500 risk brings a 30% or 40% cap back to about 26.6%, but each ticket then takes around 11 trades instead of 3. At a 20% cap, even $500 risk only passes 19.4%. Read the rule before you pick your size. [Propr](../firms/propr) states it has no consistency rule on its accounts, while [Vanta Trading](../firms/vanta-trading) adds consistency rules on its Pro accounts.

## Daily Loss Limits Act Like a Second Drawdown

If a $1,000 daily loss limit fails the account (a "hard" limit), then at $1,000 risk your first loss ends the ticket. The pass rate falls from 28.8% to 16.0%. At $250 or $500 risk it changes nothing. If a firm has a hard daily limit, size so a single loss can't hit it.

## Friction Turns Zero Edge Negative

The headline numbers assume zero commissions, fees, slippage and funding. Here is the same no-edge plan with a cost taken off every trade:

| Cost per trade | Pass rate | Paid accounts | Average net per $100 ticket |
|----------------|-----------|---------------|-----------------------------|
| $0 | 28.8% | 36.1% | +$148 |
| $25 | 22.2% | 36.1% | +$68 |
| $50 | 22.2% | 36.1% | +$45 |
| $100 | 22.0% | 35.4% | +$3 |

Even $25 a trade drops two wins below the $3,000 target ($1,495 × 2 = $2,990), so the pass rate falls to 22%. Leave room above the target for costs. By $100 a trade, the edge from the fee structure is gone.

## What the Simulation Leaves Out

Treat every number above as a best case. The simulation assumes:

- **Fixed R and fixed win rates.** Real win rates drift, and losses come in clusters.
- **Independent trades and accounts.** Copying one trade across many accounts gives you the same average with a much higher chance of ending with nothing.
- **No commissions, slippage, spreads or funding**, unless shown in the friction table.
- **Perfect discipline.** One trade a day, never sized up after a loss.
- **The firm pays.** Firms change rules, cap the number of funded accounts you can hold, and can deny payouts.

Real results will be worse. Most tickets lose. Only spend what you can afford to lose in full.

## Key Takeaways

1. **Measure your two trades first.** If you can't show at least a 40% win rate at 1:1.5 over 100+ trades, the structure won't save you.
2. **Risk about half the drawdown** if you have no proven edge, and size so two wins clear the target with room for costs.
3. **Prefer static drawdown.** On a trailing one, finish fast.
4. **Read the consistency and daily loss rules before choosing your size.** A 40% cap or a hard daily limit cuts the pass rate by about 11 to 13 points at full size.
5. **Check that the firm actually pays.** A positive expected value means nothing if payouts are refused. Use our guides on [whether onchain prop firms are legit](are-onchain-prop-firms-legit) and [how to check onchain prop firm payouts](how-to-check-onchain-prop-firm-payouts) before you buy.

## FAQ

### Can you pass a prop firm evaluation without an edge?

Sometimes. In a 200,000-run simulation, a break-even trader risking $1,000 on a $2,000 trailing drawdown passed 28.8% of evaluations. That assumes fixed risk, no costs and perfect discipline.

### How much should I risk per trade on a prop firm evaluation?

With no proven edge, about half the max drawdown gave the best pass rate in our simulation, at 28.8% against about 27% for smaller sizes. With a real edge, smaller size passes more often.

### Does a trailing drawdown make an evaluation harder to pass?

Yes. In our simulation, a no-edge trader at $1,000 risk passed 40.6% with a static drawdown and 28.8% with an end-of-day trailing one.

### How does a consistency rule affect the pass rate?

A 50% cap cost nothing when two equal wins cleared the target. A 40% cap cut the pass rate from 28.8% to 17.8%, and a 20% cap cut it to 4.8%.

### Is buying many prop firm evaluations a guaranteed profit?

No. Nine in ten tickets pay nothing even in the simulation. Commissions, slippage, rule changes and denied payouts can turn the expected value negative. This is not financial advice.
