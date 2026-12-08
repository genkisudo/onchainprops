WITH eval_traders AS (
    -- 1. Identify unique traders from the eval account creation table
    SELECT DISTINCT trader 
    FROM query_9266599
),

trader_transfers AS (
    -- 2. Filter transaction data to only those made by eval traders
    SELECT 
        tr.evt_block_date AS date, -- Using the pre-existing date column directly
        (tr.value / 1e6) AS amount_usdc
    FROM erc20_arbitrum.evt_Transfer AS tr
    INNER JOIN eval_traders vt 
        ON tr."from" = vt.trader
    WHERE tr."to" = 0x924e3Ed4fc2130b103470270B403b2A4ac808240  -- Hypernova address
        AND tr.contract_address = 0xaf88d065e77c8cc2239327c5edb3a432268e5831  -- USDC contract
        AND tr.evt_block_time >= TIMESTAMP '2026-03-25'
)

-- 3. Group by the date to get daily revenue
SELECT 
    date,
    SUM(amount_usdc) AS daily_revenue_usdc
FROM trader_transfers
GROUP BY date
ORDER BY date ASC



