-- pass rate from eval to funded

WITH counts AS (
    SELECT
        (SELECT COUNT(*) FROM query_9266599) AS eval_accounts,
        (SELECT COUNT(*) FROM hypernova_arbitrum.tradingaccounts_evt_evalpassed) AS funded_accounts
)
SELECT
    eval_accounts,
    funded_accounts,
    (CAST(funded_accounts AS double) / eval_accounts * 100) AS pass_rate_pct
FROM counts
