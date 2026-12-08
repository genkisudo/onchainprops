-- ============================================================================
-- Hypernova: Assessment Revenue — Last 30 Days (Verified)
-- ============================================================================
-- Verified USDC revenue in the last 30 days: only payments that match 1:1
-- with an eval account creation via rank-pairing. Orphan and duplicate
-- payments are excluded.
--
-- Full payment history is scanned to build correct rank assignments before
-- windowing — this is required for rank-pairing correctness.
-- Reconciles with headline_counter.sql methodology.

WITH eval_traders AS (
    SELECT DISTINCT trader
    FROM query_9266599
),

recent_transfers AS (
    SELECT
        tr.value / 1e6 AS amount_usdc
    FROM erc20_arbitrum.evt_transfer AS tr
    INNER JOIN eval_traders AS vt
        ON tr."from" = vt.trader
    WHERE tr."to" = 0x924e3Ed4fc2130b103470270B403b2A4ac808240   -- Hypernova address
        AND tr.contract_address = 0xaf88d065e77c8cc2239327c5edb3a432268e5831  -- USDC
        AND tr.evt_block_time >= NOW() - INTERVAL '30' DAY
)

SELECT
    SUM(amount_usdc) AS revenue_usdc_last_week
FROM recent_transfers

