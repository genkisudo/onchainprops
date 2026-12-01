#!/usr/bin/env node
/** Fetches Propr's public 30-day stats (payouts, revenue, funded traders) → propr.json. */
'use strict';

const { isNum, isDate, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const BASE = 'https://www.propr.xyz/gateway/v1/stats';
const WINDOW_DAYS = 30, PAGE = 100, PARALLEL = 5, TRADER_SHARE = 0.8;
const DAY_KEYS = ['payoutUsd', 'payoutCount', 'revenueUsd', 'fundedTraders'];

const isValidPropr = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) && isIso(d.updatedAt) &&
    Array.isArray(d.days) && d.days.length === WINDOW_DAYS &&
    d.days.every((x) => x && isDate(x.date) && DAY_KEYS.every((k) => isNum(x[k]))) &&
    isNum(d.uniqueTraders) && d.uniqueTraders > 0 &&
    d.lifetime && ['payoutsUsd', 'payoutCount', 'revenueUsd', 'fundedTraders'].every((k) => isNum(d.lifetime[k]))
);

const select = ({ payouts, total, revenue, funded, now }) => {
    const today = now.toISOString().slice(0, 10);
    if (!Array.isArray(payouts) || !payouts.length) throw new Error('payouts is empty');
    if (payouts.length < total * 0.995) throw new Error(`payouts incomplete (${payouts.length}/${total})`);
    if (!Array.isArray(revenue?.history) || !Array.isArray(funded?.history)) throw new Error('history is missing');

    const rev = new Map(revenue.history.map((r) => [r.date, r]));
    const fund = new Map(funded.history.map((r) => [r.date, r]));
    const perDay = new Map(), tradersByDay = new Map();
    let lifeUsd = 0, lifeN = 0;

    for (const p of payouts) {
        if (p.status !== 'processed' || typeof p.processedAt !== 'string') continue;
        const trader = p.userAmount != null ? num(p.userAmount, 'userAmount') : num(p.amount, 'amount') * TRADER_SHARE;
        lifeUsd += trader;
        lifeN++;
        const date = p.processedAt.slice(0, 10);
        const row = perDay.get(date) ?? { usd: 0, n: 0 };
        row.usd += trader;
        row.n++;
        perDay.set(date, row);
        const who = p.user?.profile?.username;
        if (typeof who === 'string' && who) {
            if (!tradersByDay.has(date)) tradersByDay.set(date, new Set());
            tradersByDay.get(date).add(who);
        }
    }

    const dates = [...rev.keys()].filter((d) => isDate(d) && d < today).sort().slice(-WINDOW_DAYS);
    if (dates.length !== WINDOW_DAYS) throw new Error(`expected ${WINDOW_DAYS} complete revenue days, got ${dates.length}`);

    const days = dates.map((date) => {
        const f = fund.get(date);
        if (!f) throw new Error(`day ${date} missing from funded-traders`);
        const p = perDay.get(date) ?? { usd: 0, n: 0 };
        return {
            date, payoutUsd: Number(p.usd.toFixed(2)), payoutCount: p.n,
            revenueUsd: num(rev.get(date).dailyRevenue, 'dailyRevenue'),
            fundedTraders: num(f.totalFundedTraders, 'totalFundedTraders')
        };
    });

    const out = {
        updatedAt: now.toISOString(),
        days,
        uniqueTraders: new Set(dates.flatMap((d) => [...(tradersByDay.get(d) ?? [])])).size,
        lifetime: {
            payoutsUsd: Number(lifeUsd.toFixed(2)), payoutCount: lifeN,
            revenueUsd: num(revenue.totalRevenue, 'totalRevenue'),
            fundedTraders: num(funded.totalFundedTraders, 'totalFundedTraders')
        }
    };
    if (!isValidPropr(out)) throw new Error('selected payload failed validation');
    return out;
};

const fetchPayouts = async () => {
    const first = await fetchJson(`${BASE}/payouts?limit=${PAGE}&offset=0`);
    const total = num(first.total, 'payouts.total');
    const byId = new Map(first.data.map((p) => [p.payoutId, p]));
    const offsets = [];
    for (let o = PAGE; o < total; o += PAGE) offsets.push(o);
    for (let i = 0; i < offsets.length; i += PARALLEL) {
        const pages = await Promise.all(offsets.slice(i, i + PARALLEL).map((o) => fetchJson(`${BASE}/payouts?limit=${PAGE}&offset=${o}`)));
        for (const pg of pages) for (const p of pg.data) byId.set(p.payoutId, p);
    }
    return { payouts: [...byId.values()], total };
};

if (require.main === module) {
    runFeed({
        name: 'propr.js', outFile: 'propr.json',
        load: async () => {
            const [p, revenue, funded] = await Promise.all([
                fetchPayouts(),
                fetchJson(`${BASE}/revenue/history?days=${WINDOW_DAYS + 5}`),
                fetchJson(`${BASE}/funded-traders/history?days=${WINDOW_DAYS + 5}`)
            ]);
            return { ...p, revenue, funded, now: new Date() };
        },
        select,
        summary: (out) => `${out.days[0].date} → ${out.days[out.days.length - 1].date}, as of ${out.updatedAt}`
    }).catch((e) => { console.error(`propr.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidPropr, WINDOW_DAYS };
