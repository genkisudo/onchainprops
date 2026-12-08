-- ============================================================================
-- Hypernova: Total Assessment Revenue
-- Logic: Sums all Arbitrum USDC transfers made to the Hypernova contract 
-- from verified trader wallets, starting from the launch date of March 25, 2026.
-- ============================================================================
SELECT 
    SUM(CAST(tr.value AS DOUBLE) / 1e6) AS total_revenue_usdc
FROM erc20_arbitrum.evt_Transfer AS tr
WHERE tr."to" = 0x924e3ed4fc2130b103470270b403b2a4ac808240            
    AND tr.contract_address = 0xaf88d065e77c8cc2239327c5edb3a432268e5831 
    AND tr.evt_block_time >= TIMESTAMP '2026-03-25'                  
    AND EXISTS (
        SELECT 1 
        FROM query_9266599 AS ea
        WHERE ea.trader = tr."from"
            AND ea.evt_block_time >= TIMESTAMP '2026-03-25'
    );

