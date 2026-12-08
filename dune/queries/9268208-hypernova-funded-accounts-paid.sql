-- Hypernova: funded accounts that received at least one payout.
-- Funded = EvalPassed (fundedAccountId). Paid = a successful requestPayout
-- call naming that fundedAccountId (requestPayout -> Vault.processPayout is
-- atomic, so a successful call is a settled payout).
WITH funded AS (
    SELECT DISTINCT fundedaccountid AS id, trader
    FROM hypernova_arbitrum.tradingaccounts_evt_evalpassed
),
paid AS (
    SELECT _fundedaccountid AS id, COUNT(*) AS payouts, MIN(call_block_time) AS first_payout
    FROM hypernova_arbitrum.tradingaccounts_call_requestpayout
    WHERE call_success = true
    GROUP BY 1
)
SELECT
    (SELECT COUNT(*) FROM query_9266599)                       AS eval_accounts,
    COUNT(*)                                                   AS funded_accounts,
    COUNT(p.id)                                                AS paid_funded_accounts,
    CAST(COUNT(p.id) AS double) / NULLIF(COUNT(*), 0) * 100    AS paid_pct_of_funded,
    CAST(COUNT(p.id) AS double) / NULLIF((SELECT COUNT(*) FROM query_9266599), 0) * 100 AS paid_pct_of_evals,
    (SELECT COUNT(*) FROM paid WHERE id NOT IN (SELECT id FROM funded)) AS paid_ids_not_funded
FROM funded f
LEFT JOIN paid p ON p.id = f.id
