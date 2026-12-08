-- Hypernova: every wallet that created an eval account, payouts vs fees.
-- Fees  = USDC sent by the wallet to the Hypernova payment address.
-- Payouts = USDC the payout vault sent to the wallet in successful
--           requestPayout transactions (what the trader received, after split).
-- Wallets with only free/promo accounts have fees = 0.
-- list_fees_usd = sum of assessmentFee (list price, free promo accounts
-- included); Payout Junction uses this basis, so *_list columns match theirs.
WITH wallets AS (
    SELECT DISTINCT trader FROM query_9266599
),
fees AS (
    SELECT "from" AS trader, SUM(value) / 1e6 AS fees_usd
    FROM erc20_arbitrum.evt_Transfer
    WHERE "to" = 0x924e3Ed4fc2130b103470270B403b2A4ac808240
      AND contract_address = 0xaf88d065e77c8cc2239327c5edb3a432268e5831
      AND evt_block_time >= TIMESTAMP '2026-03-25'
    GROUP BY 1
),
list_fees AS (
    SELECT trader, SUM(assessmentFee) / 1e6 AS list_fees_usd
    FROM query_9266599
    GROUP BY 1
),
payout_tx AS (
    SELECT DISTINCT call_tx_hash, call_block_date
    FROM hypernova_arbitrum.tradingaccounts_call_requestpayout
    WHERE call_success = true
),
payouts AS (
    SELECT t."to" AS trader, SUM(t.value) / 1e6 AS paid_usd, COUNT(*) AS n_payouts
    FROM erc20_arbitrum.evt_Transfer t
    JOIN payout_tx p ON p.call_tx_hash = t.evt_tx_hash AND p.call_block_date = t.evt_block_date
    WHERE t."from" = 0x920973eebffd3bf7da14dd9fb52bd3bea1664c67
      AND t.contract_address = 0xaf88d065e77c8cc2239327c5edb3a432268e5831
      AND t.evt_block_time >= TIMESTAMP '2026-03-25'
    GROUP BY 1
),
per_wallet AS (
    SELECT w.trader, COALESCE(f.fees_usd, 0) AS fees_usd, COALESCE(p.paid_usd, 0) AS paid_usd,
           COALESCE(l.list_fees_usd, 0) AS list_fees_usd
    FROM wallets w
    LEFT JOIN list_fees l ON l.trader = w.trader
    LEFT JOIN fees f ON f.trader = w.trader
    LEFT JOIN payouts p ON p.trader = w.trader
)
SELECT
    COUNT(*)                                          AS wallets,
    COUNT_IF(fees_usd > 0)                            AS paying_wallets,
    COUNT_IF(paid_usd > 0)                            AS ever_paid,
    COUNT_IF(paid_usd > fees_usd)                     AS up_after_fees,
    COUNT_IF(paid_usd > 0 AND paid_usd <= fees_usd)   AS paid_still_down,
    COUNT_IF(paid_usd = 0)                            AS never_paid,
    COUNT_IF(paid_usd > list_fees_usd)                AS up_after_list_fees,
    SUM(fees_usd)                                     AS fees_usd,
    SUM(list_fees_usd)                                AS list_fees_usd,
    SUM(paid_usd)                                     AS paid_usd,
    (SELECT COUNT(*) FROM payouts WHERE trader NOT IN (SELECT trader FROM wallets)) AS paid_outside_universe
FROM per_wallet
