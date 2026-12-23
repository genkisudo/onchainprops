export default {
  name: 'Hypernova',
  title: 'Hypernova Review 2026: Verified Onchain Payouts, 80-90% Split | OnchainProps',
  desc: 'Hypernova review: 80% profit split (90% with the add-on), up to $300K total funding, 1-step evaluation, risk tiers, fees and payouts verified onchain on Arbitrum.',
  tags: ['Verified payouts', 'Crypto onchain', 'Arbitrum', 'Hyperliquid data'],
  lead: 'On-chain prop trading protocol: a max of $300K in total funding, an 80% split (90% with the add-on), 100+ perpetual markets, and smart-contract payouts in seconds.',
  cta: 'Join the beta',
  paid: {
    sum: '$2.06M', n: 2.06, unit: 'USDC',
    stats: [
      ['Lifetime paid', '$5.62M'], ['Payouts, 30 days', '1,655', '4,829 lifetime'], ['Recipients, 30 days', '278', '643 lifetime'],
      ['Median payout', '$440'], ['Largest, 30 days', '$9,000'], ['Payout wallet', '0x9209…4c67', '', 'https://arbiscan.io/address/0x920973eebffd3bf7da14dd9fb52bd3bea1664c67'],
    ],
    note: 'Data from Arbiscan. Nov 22 to Dec 22, 2026, updated Dec 22.',
  },
  terms: [
    { v: '80%', n: 80, suf: '%', t: 'profit split', note: '90% with the add\u2011on' },
    { v: '$300K', n: 300, pre: '$', suf: 'K', t: 'max total funding', note: 'across accounts' },
    { v: '1-step', t: 'evaluation', note: 'no time limit' },
    { v: '~5 sec', t: 'payout time', note: 'smart contract, no approval' },
    { v: '100+', n: 100, suf: '+', t: 'perpetual markets', note: 'crypto, equities, commodities' },
  ],
  onchain: {
    note: 'Data from Arbitrum, Dec 22, 2026, 21:16 UTC.',
    explorer: ['Arbiscan', 'https://arbiscan.io/address/0x920973eebffd3bf7da14dd9fb52bd3bea1664c67#tokentxns'],
    recent: [
      ['0xf140…7e48', 'Dec 22, 21:12 UTC', '$78.85'],
      ['0x7bfa…1b6b', 'Dec 22, 21:07 UTC', '$198'],
      ['0x6937…bfc7', 'Dec 22, 20:57 UTC', '$2,050'],
      ['0x5045…205d', 'Dec 22, 20:46 UTC', '$25.06'],
      ['0x46ff…edef', 'Dec 22, 20:39 UTC', '$221'],
      ['0x46ff…edef', 'Dec 22, 20:36 UTC', '$41.23'],
      ['0x46ff…edef', 'Dec 22, 20:30 UTC', '$101'],
      ['0x8a9f…5bab', 'Dec 22, 20:00 UTC', '$859'],
    ],
    funnel: [
      { t: 'Evaluations bought', n: 17234 },
      { t: 'Passed', n: 3445, note: '20% of evaluations' },
      { t: 'Paid out', n: 1700, note: '9.9% of evaluations, 49% of passed' },
    ],
    foot: "By wallet: <strong>640</strong> of 2,731 ever paid (23%) · <strong>335</strong> (12%) got back more than they paid in fees (283 if free promo accounts count at list price).",
    links: [['Dune dashboard', 'https://dune.com/blockchain_explorators/hypernova-on-chain'], ['SQL on GitHub', 'https://github.com/genkisudo/onchainprops/tree/main/dune/queries']],
  },
  sections: [
    ['overview', 'Overview', [
      {"html": "Hypernova is an on‑chain prop trading protocol that pays out by smart contract in seconds, with every account record (rules, equity and payout history) anchored on‑chain and publicly verifiable. It is currently in a closed beta: you need an invite to sign up, and <a href=\"https://hn.xyz/r/ONCHAINPROPS\" target=\"_blank\" rel=\"noopener\">our invite link</a> gets you in. <strong>Payouts are capped at $10K of profit per day during the beta.</strong>"},
      {"html": "Hypernova’s terminal, analytics and risk engine are built in‑house. Prices, order book depth and funding rates come from live Hyperliquid market data, but orders are filled by Hypernova’s own engine on simulated accounts and are not routed to Hyperliquid. The catalogue covers 100+ perpetual markets across crypto, equities, commodities and pre‑IPO names. When you buy an assessment you pick a Crypto, TradFi or All Markets package."},
      {"html": "Hypernova’s public stats page shows $5.57M in lifetime payouts to 545 traders and 805 funded accounts (as of Dec 22, 2026)."},
    ]],
    ['profit-split', 'Profit split', [
      {"html": "Every funded account keeps <strong>80% of profits</strong> by default. Hypernova also sells a <strong>90% profit split add‑on</strong>: tick it when you buy a Tight, Low or Medium risk assessment and you pay 15% more than the standard fee (a $400 Tight risk $100K assessment becomes $460). The split is written on‑chain at purchase and applies to every payout from that funded account. High risk accounts stay at 80%."},
    ]],
    ['risk-parameters', 'Risk parameters', [
      {"html": "All assessments are 1‑step. You choose an account size from $5K to $200K and one of four risk tiers, which set the profit target and how much drawdown room you get."},
      { kind: 'risk', head: ['Risk tier', 'Profit target', 'Daily loss', 'Max drawdown', 'Availability'], short: ['', 'Target', 'Daily loss', 'Max drawdown', ''],
        rows: [['Tight', '9%', '3%', '3% static', 'All users'], ['Low', '10%', '3%', '6% static', 'All users'], ['Medium', '10%', '4%', '7% static', 'All users'], ['High', '10%', '5%', '8% static', 'Limited releases']] },
      {"html": "The max drawdown is a static floor set from your starting balance; it never trails. The daily loss limit resets at 00:00 UTC from the prior day’s closing balance. Both limits are enforced on equity, so a floating loss can breach the account. Leverage is capped per symbol (see Hypernova’s Markets page). There is no time limit, no minimum trading days and no consistency rule. Hypernova publishes pass rates on its pricing page: 18.7% for Tight, 20.5% for Low and 30.5% for Medium."},
      {"html": "You can hold a max of $300,000 in combined starting capital across active assessments and funded accounts, with at most two assessments running at once. A Fast Track option lets traders connect their Hyperliquid, Binance or Bybit history for a score; qualifying traders can skip the assessment."},
    ]],
    ['assessment-fees', 'Assessment fees', [
      {"html": "Fees are one‑time, non‑refundable once the account is activated, and paid in USDC. Standard (80% split) fees:"},
      { kind: 'fees', head: ['Account size', 'Tight', 'Low', 'Medium'],
        rows: [['$5,000', '$25', '$60', '$80'], ['$10,000', '$50', '$110', '$150'], ['$25,000', '$120', '$275', '$365'], ['$50,000', '$200', '$500', '$675'], ['$100,000', '$400', '$1,000', '$1,350'], ['$200,000', '$800', '$1,950', '$2,700']] },
      {"html": "Add 15% for the 90% profit split (a $400 fee becomes $460). High risk is not on general sale: it is sold only through limited Edition releases, each with its own sizes, fee and stock. Trading fees are Hypernova’s own maker/taker rates per market (see its Trading Fees page), and funding uses Hyperliquid’s rates."},
    ]],
    ['payouts', 'Payouts', [
      {"html": "Once your identity is verified and your funded account is flat (no open positions, orders or TWAPs), you enter an amount on the Payouts page and sign once. The smart contract releases your share as USDC to your embedded wallet on Arbitrum, with gas paid by Hypernova. There is no manual approval and no minimum. Hypernova’s docs quote about 5 seconds end to end. Traditional prop firms typically take 24+ hours."},
      {"html": "Limits to know: during the private beta, payouts are capped at <strong>$10,000 of profit per user per UTC day</strong> across all funded accounts. After each payout you must open and close a position before the next one. Payouts are also unavailable for a short time after your first assessment purchase and while an account is under compliance or risk review, and Hypernova may pause them for security or network reasons."},
    ]],
    ['reserves', 'USDC reserves', [
      {"html": "<strong>USDC reserves</strong> <strong>$442K</strong> (payout reserve <a href=\"https://arbiscan.io/address/0x43c5f0a81d538a527dbf35d27faa583ac7fada07\" target=\"_blank\" rel=\"noopener\">0x43c5…da07</a> $390K, payout vault <a href=\"https://arbiscan.io/address/0x920973eebffd3bf7da14dd9fb52bd3bea1664c67\" target=\"_blank\" rel=\"noopener\">0x9209…4c67</a> $52K) · covers <strong>8.4 days</strong> of payouts at the 7‑day average ($53K/day)"},
      {"html": "Snapshot as of Dec 22, 2026, 21:16 UTC; balances change many times an hour. Reserve wallet, last 30 days: $1.81M in, $2.18M out (net −$368K). Hypernova tops the vault up from the reserve, so a low vault balance alone does not mean payouts stop."},
    ]],
    ['smart-contract-transparency', 'Smart contract transparency', [
      {"html": "Hypernova records your entire trading lifecycle on‑chain. Your assessment account, funded account, the rules you trade under, the agreement you sign, and every payout you take are written to public smart contracts on Arbitrum that anyone can audit."},
      {"html": "Check them on Arbiscan: <a href=\"https://arbiscan.io/address/0x429d8f223acb622e5e748f6a7bdf1235b2334fcb\" target=\"_blank\" rel=\"noopener\">TradingAccounts contract</a>, <a href=\"https://arbiscan.io/address/0x920973eebffd3bf7da14dd9fb52bd3bea1664c67\" target=\"_blank\" rel=\"noopener\">payout vault</a> and <a href=\"https://arbiscan.io/address/0x43c5f0a81d538a527dbf35d27faa583ac7fada07\" target=\"_blank\" rel=\"noopener\">payout reserve</a> (addresses from <a href=\"https://hypernova.xyz/docs/smart-contract\" target=\"_blank\" rel=\"noopener\">Hypernova’s docs</a>)."},
      {"html": "Hypernova operates the trading, risk, and settlement systems — but every account action is anchored on‑chain, so you can independently verify your rules, equity, and payouts instead of relying on the firm’s word alone."},
      {"html": "<strong>Every account:</strong> Both assessment and funded accounts are created as records on the smart contract. There is no hidden ledger."},
      {"html": "<strong>Every rule:</strong> Drawdown limits, profit targets, daily loss caps, and starting balance are written into the contract when your account is created."},
      {"html": "<strong>Every signature:</strong> Accepting your funded-trader agreement produces a cryptographic signature that is verified on‑chain before your account goes active."},
      {"html": "<strong>Every payout:</strong> Profit splits, transaction hashes, and vault balances are published to the chain in real time and queryable by anyone."},
    ]],
    ['funding-and-backing', 'Funding and backing', [
      {"html": "Hypernova closed a $3 million pre‑seed round led by Lemniscap, with participation from Very Early Ventures, CMS Holdings, and Pivot Global. Angel investors from across the Hyperliquid ecosystem also joined — including Maximilian Fiege (co‑founder of Native Markets), “Ericonomic” of Kinetiq, “Huf” of Pear Protocol, and Kirby Ong, Noel Tan, and “Velocity,” co‑founders of HypurrCollective."},
      {"html": "The HypurrCollective co‑founders participated through their group on Echo, the on‑chain capital-raising platform founded by Jordan “Cobie” Fish and later acquired by Coinbase for $375 million."},
    ]],
  ],
  alternatives: [['Propr', '$300,000', 'Yes'], ['Carrot Funding', '$100,000', 'Yes'], ['Vanta Trading', '$1,000,000', 'In progress']],
};
