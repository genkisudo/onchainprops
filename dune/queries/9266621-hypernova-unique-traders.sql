-- Hypernova: Eval Accounts — Daily + Cumulative
--
-- Eval account creations: daily + cumulative.
-- One query, multiple visualizations: counters read row 1 (latest day, ORDER BY day DESC);
-- line chart plots day vs new/cumulative.
-- Traders are counted once, on their first eval day, so the cumulative is true distinct.
-- avg_evals_per_trader = cumulative_eval_accounts / cumulative_unique_traders (running).

WITH events AS (
    SELECT evt_block_date AS day, 
    evalAccountId, 
    trader
    FROM query_9266599
),

daily AS (
    SELECT 
    day, 
    count(distinct evalAccountId) AS new_eval_accounts
    FROM events
    GROUP BY day
),

trader_first AS (
    SELECT trader, min(day) AS first_day
    FROM events
    GROUP BY trader
),

new_traders AS (
    SELECT first_day AS day, count(*) AS new_traders
    FROM trader_first
    GROUP BY first_day
)

SELECT
    d.day,
    d.new_eval_accounts,
    sum(d.new_eval_accounts) OVER (ORDER BY d.day) AS cumulative_eval_accounts,
    coalesce(t.new_traders, 0) AS new_traders,
    sum(coalesce(t.new_traders, 0)) OVER (ORDER BY d.day) AS cumulative_unique_traders
FROM daily d
LEFT JOIN new_traders t ON t.day = d.day
ORDER BY d.day DESC
