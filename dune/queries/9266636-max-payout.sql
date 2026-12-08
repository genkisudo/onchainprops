SELECT
  MAX(traderAmount) / 1e6 AS max_trader_payout
FROM hypernova_arbitrum.vault_evt_payoutprocessed

