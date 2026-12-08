#!/usr/bin/env node
/**
 * Runs the Hypernova queries on the blockchain_explorators Dune team → dune.json.
 * Independent onchain check of reserves, eval pass rate, traders and revenue.
 * Needs DUNE_API_KEY (a blockchain_explorators team key). Keeps the last good file on failure.
 * Dashboard: https://dune.com/blockchain_explorators/hypernova-on-chain
 */
'use strict';

const { isNum, isIso, num, sleep, fetchJson, runFeed } = require('./fetch-util');

const API = 'https://api.dune.com/api/v1';
const DASHBOARD_URL = 'https://dune.com/blockchain_explorators/hypernova-on-chain';
// Saved queries owned by blockchain_explorators (forks of the dashboard's originals).
const QUERIES = {
    reserves: 9266620,    // Hypernova Balances: wallet, symbol, balance
    evalStats: 9266623,   // Eval & Funded Account Stats: eval_accounts, funded_accounts, pass_rate_pct
    traders: 9266621,     // Unique Traders: day DESC, cumulative_eval_accounts, cumulative_unique_traders
    revenue: 9266638,      // Total Assessment Revenue: total_revenue_usdc
    fundedPaid: 9268208,   // Funded Accounts Paid: funded_accounts, paid_funded_accounts
    wallets: 9268210       // Wallets: Payouts vs Fees: wallets, ever_paid, up_after_fees, ...
};
const FUNNEL_KEYS = ['fundedAccounts', 'paidFundedAccounts', 'wallets', 'paidWallets', 'upAfterFees', 'upAfterListFees', 'feesUsd', 'listFeesUsd', 'walletPaidUsd'];
const isValidFunnel = (f) => Boolean(
    f && FUNNEL_KEYS.every((k) => isNum(f[k]) && f[k] >= 0) &&
    f.paidFundedAccounts <= f.fundedAccounts && f.paidWallets <= f.wallets &&
    f.upAfterFees <= f.paidWallets && f.upAfterListFees <= f.paidWallets
);
const POLL_MS = 5000, MAX_WAIT_MS = 10 * 60e3;

const isValidDune = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) && isIso(d.updatedAt) &&
    typeof d.dashboardUrl === 'string' &&
    d.reserves && isNum(d.reserves.treasuryUsd) && isNum(d.reserves.vaultUsd) &&
    ['evalAccounts', 'passedEvals', 'passRatePct', 'uniqueTraders', 'revenueUsd'].every((k) => isNum(d[k])) &&
    d.passedEvals <= d.evalAccounts
);

const runQuery = async (id, key) => {
    const headers = { 'X-Dune-API-Key': key, 'Content-Type': 'application/json' };
    const { execution_id: exec } = await fetchJson(`${API}/query/${id}/execute`, { method: 'POST', headers, body: '{}', includeErrBody: true });
    if (!exec) throw new Error(`query ${id}: no execution id`);
    for (const start = Date.now(); Date.now() - start < MAX_WAIT_MS;) {
        await sleep(POLL_MS);
        const r = await fetchJson(`${API}/execution/${exec}/results`, { headers, includeErrBody: true });
        if (r.state === 'QUERY_STATE_COMPLETED') return r.result?.rows ?? [];
        if (/FAILED|CANCELLED|EXPIRED/.test(r.state)) throw new Error(`query ${id}: ${r.state}${r.error?.message ? ` (${r.error.message})` : ''}`);
    }
    throw new Error(`query ${id}: timed out`);
};

const load = async () => {
    const key = process.env.DUNE_API_KEY;
    if (!key) throw new Error('DUNE_API_KEY is not set');
    const out = { asOf: new Date().toISOString() };
    // Sequential: the team plan rate-limits parallel executions.
    for (const [name, id] of Object.entries(QUERIES)) out[name] = await runQuery(id, key);
    return out;
};

const select = (raw) => {
    const wallet = (label) => {
        const row = (raw.reserves ?? []).find((r) => String(r.wallet).includes(label) && r.symbol === 'USDC');
        if (!row) throw new Error(`${label} balance is missing`);
        return Math.max(0, num(row.balance, `${label} balance`));
    };
    const ev = raw.evalStats?.[0], tr = raw.traders?.[0], rev = raw.revenue?.[0];
    const fp = raw.fundedPaid?.[0], wl = raw.wallets?.[0];
    if (!ev || !tr || !rev || !fp || !wl) throw new Error('a query returned no rows');
    const evalAccounts = num(ev.eval_accounts, 'eval_accounts'), passedEvals = num(ev.funded_accounts, 'funded_accounts');
    if (!evalAccounts) throw new Error('eval_accounts is zero');
    const out = {
        updatedAt: raw.asOf,
        dashboardUrl: DASHBOARD_URL,
        reserves: { treasuryUsd: Math.round(wallet('Treasury')), vaultUsd: Math.round(wallet('Vault')) },
        evalAccounts,
        passedEvals,
        passRatePct: Math.round((passedEvals / evalAccounts) * 100),
        uniqueTraders: num(tr.cumulative_unique_traders, 'cumulative_unique_traders'),
        revenueUsd: Math.round(num(rev.total_revenue_usdc, 'total_revenue_usdc')),
        // Funnel: accounts (funded -> paid) and wallets (bought -> paid -> up after fees).
        // upAfterFees uses USDC actually paid; upAfterListFees uses list price
        // (assessmentFee, free promo accounts included), Payout Junction's basis.
        funnel: {
            fundedAccounts: num(fp.funded_accounts, 'funded_accounts'),
            paidFundedAccounts: num(fp.paid_funded_accounts, 'paid_funded_accounts'),
            wallets: num(wl.wallets, 'wallets'),
            paidWallets: num(wl.ever_paid, 'ever_paid'),
            upAfterFees: num(wl.up_after_fees, 'up_after_fees'),
            upAfterListFees: num(wl.up_after_list_fees, 'up_after_list_fees'),
            feesUsd: Math.round(num(wl.fees_usd, 'fees_usd')),
            listFeesUsd: Math.round(num(wl.list_fees_usd, 'list_fees_usd')),
            walletPaidUsd: Math.round(num(wl.paid_usd, 'paid_usd'))
        }
    };
    if (!isValidFunnel(out.funnel)) throw new Error('funnel failed validation');
    if (!isValidDune(out)) throw new Error('selected payload failed validation');
    return out;
};

if (require.main === module) {
    runFeed({
        name: 'dune.js', outFile: 'dune.json', load, select,
        summary: (o) => `pass rate ${o.passRatePct}% (${o.passedEvals}/${o.evalAccounts}), reserves $${o.reserves.treasuryUsd + o.reserves.vaultUsd}, as of ${o.updatedAt}`
    }).catch((e) => { console.error(`dune.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidDune, isValidFunnel, QUERIES };
