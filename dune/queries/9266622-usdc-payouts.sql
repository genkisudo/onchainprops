-- number of traders received payouts

WITH totals AS (
      SELECT
          COUNT(DISTINCT trader) AS unique_traders,
          COUNT(*) AS total_payouts,
          SUM(traderAmount) AS raw_trader,
          SUM(protocolAmount) AS raw_protocol
      FROM hypernova_arbitrum.vault_evt_payoutprocessed
  )
  
  SELECT
      unique_traders,
      total_payouts,
      (CAST(raw_trader AS double) / 1e6) / total_payouts AS avg_trader_payout_usdc,
      CAST(raw_trader AS double) / 1e6 AS total_trader_usdc,
      CAST(raw_protocol AS double) / 1e6 AS total_protocol_usdc,
      CAST(raw_trader + raw_protocol AS double) / 1e6 AS total_gross_usdc,
      ROUND(CAST(raw_trader AS double) / CAST(raw_trader + raw_protocol AS double) * 100, 2) AS trader_pct,
      ROUND(CAST(raw_protocol AS double) / CAST(raw_trader + raw_protocol AS double) * 100, 2) AS protocol_pct
  FROM totals
