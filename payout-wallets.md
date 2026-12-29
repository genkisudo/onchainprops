# Firm payout wallets

Research date: 2026-11-30. Sources are each firm's own docs or site unless marked otherwise. Nothing here is wired into `firms.json` or `payouts.js` yet.

17 firms reviewed (12 prop, 2 prediction-market, 3 crypto prop, including 2 hidden):

- 6 publish payout addresses
- 1 has an inferred sender only
- 10 publish nothing I could find

One wallet is not a firm's whole payout flow. Several firms also pay through Rise, bank or Stripe, so on-chain transfers alone do not prove a payment reached a trader.

## 1. Published by the firm

| Firm | Chain | Role | Address | Source |
|---|---|---|---|---|
| **Hypernova** | Arbitrum | Vault (settles payouts, contract) | `0x920973eebffd3bf7da14dd9fb52bd3bea1664c67` | hypernova.xyz/docs/smart-contract |
| | Arbitrum | Payout reserve (Hypernova-controlled, plain wallet) | `0x43c5f0a81d538a527dbf35d27faa583ac7fada07` | same |
| | Arbitrum | TradingAccounts contract (not a payout wallet) | `0x429d8f223acb622e5e748f6a7bdf1235b2334fcb` | same |
| **Propr** | Ethereum | Hot reserve and payout wallet (USDC, plain wallet) | `0x0353f53BD55b8011BAD3dE1D939FF4D8335cbB1d` | Propr blog (already in `firms.json`) |
| | Ethereum | Payout distributor (contract) | `0x6E810d5c33a4355cE1b4107F5722787bFD7AcF24` | Propr blog gives only `0x6E81…cF24`. Full address taken from the payout tx and checked on-chain (see section 4). |
| | Hyperliquid | Hedging wallet (not a payout wallet) | `0x3b9e9c9f82eb1C321535FD2Bc48d8DB9E8E8c503` | already on `firms/propr.html` |
| **Iceberg** | Arbitrum | Payout pool (contract) | `0x8c7b159c64afe387bc9dce19aa75c01ba75520e5` | docs.iceberg.cash/transparency |
| | Arbitrum | Pool treasury, 3-of-4 Safe (contract) | `0xcc3278659a5b221af51752d50b441d02f9da0d9b` | same |
| | Arbitrum | Pool depositor | `0x1851f8946E57Ad1Db9D87378ABAE939856c47354` | same |
| | Arbitrum | Team share | `0x0249E679C50E2149Bb05F970E082fBe050Ab273C` | same |
| | Arbitrum | Infra budget | `0x3C0f9570DfEd500a5938b61813ba39858Ef95140` | same |
| **Carrot Funding** | HyperEVM | Payout executor EOA ("single pre-authorized destination for payouts") | `0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e` | carrotfunding.io/docs, Transparency & On-Chain Proofs |
| | HyperEVM | Payout approval multisig, 2-of-4 Safe (contract) | `0xada3df31614438ec8c96470148d52ce30a037071` | same |
| | HyperEVM | Vault custody contract | `0xb3dca456864678b906854b3d118369c021b0df66` | same |
| | HyperEVM | Vault integrations (guardrails) | `0xe081b03dbaca5f0dacdd4c61e5bb665db1c2396d` | same |
| | HyperEVM | Manual hedging EOA (cannot withdraw) | `0x930739ab33e3a2b27a0b286cf15093bee21ef5cc` | same |
| **HyroTrader** | Solana | Payout wallet | `Gry8B7fxWo6qce15A1ULPM7bC8YSkWghNDWQgYMNPCsS` | hyrotrader.com/transparency |
| **Vanta Trading** | Bittensor | Rewards (reserve) wallet, holds alpha tokens, not the USDC used for payouts | `5EBzTWPQxHR1f4fYMTvz1ohtworfFJvYgd5YXZofiQrEmuYn` | vantatrading.io/transparency (also in `balance.json`) |

Notes:
- Carrot's FAQ says payouts are verifiable on "Arbitrum or HyperEVM". The docs list only HyperEVM addresses.
- Vanta also runs a Hyperliquid vault, `0x5580ac4fc2d0b5e1792edf0b3ede4f97edca57b1`. It is already on `firms/vanta-trading.html` and is not a payout wallet. The page does not show a depositor count: Hyperliquid's follower list includes the leader and fully withdrawn followers.
- Propr's cold reserve and Hyperliquid margin wallet are listed on its transparency dashboard (Reserve and Addresses tabs). That page renders in the browser and I could not read it, so those two addresses are missing.

## 2. Inferred from payout transactions (not published)

| Firm | Chain | Sender seen | Evidence | Confidence |
|---|---|---|---|---|
| **Vanta Trading** | Base | `0xDfBE85153CEfE647Fd3dfcC1273d2C6C062C1Ab3` | Sent USDC in 3 separate reward txs (Nov 17, Nov 23, Nov 25), listed on Vanta's ledger. It is a plain wallet with EIP-7702 delegation code. | Medium. Consistent across 3 txs, but Vanta does not publish it. |
| **Vanta Trading** | Base | `0x68F1E7e4f72fBB32b66E74A6f123a5ACbA2dbfA2` | Secondary Base USDC rewards payout wallet (confirmed by Vanta team, Dec 2026). | High. Provided directly by Vanta. |
| **Bungee Funded Perps** | Base | `0xf0d112cAE1147Ec8AFcD09D83195625D30F172c0` (contract) | Sent the 172.14 USDC payout shown on Bungee's funded-perps page. The tx was submitted by EOA `0x9486019cb42bBB69313f5cd0BC69625b9192e2e0`. | Low. One tx, and no other transfers from it in the last ~100 minutes of Base blocks. |

## 3. Nothing published that I could find

- **Foxify:** the docs show only the FOX token contract on Sonic (`0x261d…0eb6`), which is not a payout wallet. They claim smart-contract USDC payouts but name no address.
- **Northbook:** claims a public on-chain USDC vault held at 15-20% or more of funded capital, but I found no address.
- **o2 Turbo:** nothing on docs.o2.app.
- **Funding Predicts:** nothing on the site.
- **Catalyst:** pays into an in-platform wallet.
- **Breakout:** pays USDC on Ethereum through RiseWorks, with no wallet published.
- **SizeProp:** pays USDT and says on-chain verification is "launching soon".
- **DojiFunded** (hidden): docs say USDC on Arbitrum but give no payout address.
- **Vest Capital** (hidden): only a third-party tracker, vestpayouts.com. No official address.

## 4. Verification performed

- **Page source:** re-fetched the Hypernova, Iceberg and Carrot docs and the HyroTrader and Vanta pages directly. Every address above (Hypernova, Iceberg, Carrot, HyroTrader) matches the raw page source character for character. Vanta's SS58 address is not in the raw HTML (client-rendered). It comes from the TaoStats link on the rendered page and matches `balance.json`.
- **Wallet types** via `eth_getCode` on public RPCs:
  - Contracts: Propr distributor, Hypernova vault, Iceberg pool and treasury, Carrot multisig and vault.
  - Plain wallets: Propr hot wallet, Hypernova reserve, Carrot payout EOA.
  - These match the roles the firms describe.
- **Propr:** tx `0xd5bea710a591c1fa5a2904f978ced7bcba5c6711e74b99ed4cf7927bc23cc058` was sent from `0x0353…` to `0x6E81…` and moved 13,776.68 USDC. In the last ~2,000 Ethereum blocks the hot wallet made 27 outgoing USDC transfers (about $9.5K).
- **Vanta:** USDC transfers from `0xDfBE…` confirmed in three Base txs (4,414.00, 1,858.87 and 7,566.10 USDC).
- **Bungee:** the 172.14 USDC transfer from `0xf0d1…` confirmed in tx `0xf0d4e4c4490969f063f0f55d68139c92f633456c3d7eff5b49501db07550687c`.
- **HyroTrader:** the Solana address has recent finalized transactions.

## 5. Not verified

- **Flows:** I did not confirm that USDC actually leaves the Hypernova, Iceberg or Carrot wallets. The public Arbitrum RPC refused log queries, and I did not try HyperEVM. Those addresses are from the firms' own docs only.
- **Propr:** cold reserve and Hyperliquid margin wallet addresses (see section 1).
- **Bungee:** a second payout from `0xf0d1…`.
- **Recommended next step:** run `payouts.js` with an Etherscan V2 key over the Arbitrum and Ethereum addresses above. For Hypernova, Iceberg and Propr's distributor, add a `payoutWallets` entry per firm in `firms.json`.
