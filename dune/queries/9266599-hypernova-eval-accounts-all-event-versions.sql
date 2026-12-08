-- Hypernova: all eval accounts created, across both event versions.
-- v1 EvalAccountCreated is decoded by Dune but stops on 2026-10-15.
-- v2 (topic0 0x87a54c8c…) adds a profit-split field (bps) and is not decoded,
-- so it is read from arbitrum.logs. Data word order (both versions):
-- initialEquity, startOfDayBalance, dailyDrawdownLimit, maxDrawdownLimit,
-- profitTarget, assessmentFee, [v2 only] profitSplitBps.
-- Other dashboard queries read this one as query_<id> instead of the decoded table.
SELECT
    contract_address, evt_tx_hash, evt_tx_from, evt_index, evt_block_time, evt_block_number, evt_block_date,
    trader, evalAccountId, initialEquity, startOfDayBalance, dailyDrawdownLimit, maxDrawdownLimit,
    profitTarget, assessmentFee, CAST(NULL AS uint256) AS profitSplitBps, 1 AS event_version
FROM hypernova_arbitrum.tradingaccounts_evt_evalaccountcreated

UNION ALL

SELECT
    contract_address, tx_hash, tx_from, index, block_time, block_number, block_date,
    varbinary_substring(topic1, 13, 20) AS trader,
    topic2 AS evalAccountId,
    bytearray_to_uint256(varbinary_substring(data,   1, 32)) AS initialEquity,
    bytearray_to_uint256(varbinary_substring(data,  33, 32)) AS startOfDayBalance,
    bytearray_to_uint256(varbinary_substring(data,  65, 32)) AS dailyDrawdownLimit,
    bytearray_to_uint256(varbinary_substring(data,  97, 32)) AS maxDrawdownLimit,
    bytearray_to_uint256(varbinary_substring(data, 129, 32)) AS profitTarget,
    bytearray_to_uint256(varbinary_substring(data, 161, 32)) AS assessmentFee,
    bytearray_to_uint256(varbinary_substring(data, 193, 32)) AS profitSplitBps,
    2 AS event_version
FROM arbitrum.logs
WHERE topic0 = 0x87a54c8cacb931a98901c9a2431331ad7cc5901d32a3be86b5c3ea008b73b667
  AND block_date >= date '2026-10-15'
  AND contract_address IN (SELECT DISTINCT contract_address FROM hypernova_arbitrum.tradingaccounts_evt_evalaccountcreated)
