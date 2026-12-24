#!/usr/bin/env node
/**
 * Totals Vanta Trading's public payout ledger (verify.json) → vanta.json. Totals only: never store its rows,
 * transactions or subaccounts.
 *
 * The ledger is used instead of the payout wallet because Vanta says some transfers from that wallet are not trader
 * rewards. It lists crypto payouts one by one; bank payouts are only in Vanta's lifetime counter, so there is no
 * 7 or 30-day figure that includes them.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isNum, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://www.vantatrading.io/verify.json';
const DAY = 864e5;
// Its alpha payouts were forwarded to Vanta's own buyback wallet, so they did not reach a trader
// (EXCLUDED_PAYOUT_SUBACCOUNTS in genkisudo/vanta-network-dune-dashboard)
const EXCLUDED = new Set(['2753']);
const LEDGER_TOL = 0.05; // rows against Vanta's own count of payouts with a transaction
const WINDOWS = ['7d', '30d', 'lifetime'];

const isTotal = (t) => Boolean(t && isNum(t.usd) && Number.isInteger(t.count) && t.count >= 0);
const isValidVanta = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) && isIso(d.updatedAt) && isIso(d.firstPayout) && isIso(d.lastPayout) &&
    d.onchain && WINDOWS.every((w) => isTotal(d.onchain[w])) && d.onchain.lifetime.usd > 0 &&
    isTotal(d.allRails) && d.allRails.usd >= d.onchain.lifetime.usd
);

const select = (raw, prev = null, now = Date.now()) => {
    if (raw?.ok !== true) throw new Error('response is not ok');
    if (!isIso(raw.generated_at)) throw new Error('generated_at is missing');
    if (!Array.isArray(raw.payouts)) throw new Error('payouts are missing');

    const rows = new Map();
    for (const p of raw.payouts) {
        if (p.status !== 'onchain' || !p.tx_hash) continue; // no transaction to look at
        if (!isIso(p.date_paid)) throw new Error('a payout has no date');
        const usd = num(p.amount_usd, 'payout amount');
        // one transaction can pay several accounts
        rows.set([p.tx_hash, p.subaccount_id, usd, p.date_paid].join('|'), { at: Date.parse(p.date_paid), usd, account: String(p.subaccount_id) });
    }
    const listed = num(raw.counters?.verifiable_rewards, 'verifiable_rewards');
    if (Math.abs(rows.size - listed) > listed * LEDGER_TOL) throw new Error(`the ledger has ${rows.size} onchain payouts, Vanta counts ${listed}`);

    const paid = [...rows.values()].filter((r) => !EXCLUDED.has(r.account)).sort((a, b) => a.at - b.at);
    if (!paid.length) throw new Error('no onchain payouts');
    const total = (days) => {
        const list = paid.filter((r) => now - r.at < days * DAY);
        return { usd: Number(list.reduce((sum, r) => sum + r.usd, 0).toFixed(2)), count: list.length };
    };
    const out = {
        updatedAt: new Date(now).toISOString(),
        onchain: { '7d': total(7), '30d': total(30), lifetime: total(Infinity) },
        allRails: { usd: num(raw.counters.paid_to_date_usd, 'paid_to_date_usd'), count: num(raw.counters.rewards, 'rewards') },
        firstPayout: new Date(paid[0].at).toISOString(),
        lastPayout: new Date(paid.at(-1).at).toISOString()
    };
    if (!isValidVanta(out)) throw new Error('selected payload failed validation');
    // Lifetime totals only grow. A fall means missing rows (or a correction by Vanta: then delete vanta.json and run again)
    if (isValidVanta(prev)) {
        for (const [what, a, b] of [['onchain', prev.onchain.lifetime, out.onchain.lifetime], ['all payouts', prev.allRails, out.allRails]]) {
            if (b.usd < a.usd - 1 || b.count < a.count) throw new Error(`lifetime ${what} fell from $${a.usd} (${a.count}) to $${b.usd} (${b.count})`);
        }
    }
    return out;
};

const readPrev = () => {
    try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'vanta.json'), 'utf8')); }
    catch { return null; }
};

if (require.main === module) {
    runFeed({
        name: 'vanta.js', outFile: 'vanta.json',
        load: () => fetchJson(URL),
        select: (raw) => select(raw, readPrev()),
        summary: (o) => `onchain $${o.onchain['7d'].usd} in 7d, $${o.onchain['30d'].usd} in 30d, $${o.onchain.lifetime.usd} lifetime; $${o.allRails.usd} with bank payouts`
    }).catch((e) => { console.error(`vanta.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidVanta };
