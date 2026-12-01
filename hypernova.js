#!/usr/bin/env node
/** Fetches Hypernova's public 30-day stats history → hypernova.json. */
'use strict';

const { isNum, isDate, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://app.hypernova.xyz/api/hypernova.services.analytics.v1.AnalyticsService/GetPublicStatsHistory'
    + '?connect=v1&encoding=json&message=' + encodeURIComponent(JSON.stringify({ range: 'PUBLIC_STATS_RANGE_ALL' }));
const WINDOW_DAYS = 30;
const DAY_KEYS = ['payoutUsd', 'payoutCount', 'fundedAumUsd', 'fundedTraders', 'signups', 'paidUsers', 'fundedUsers', 'revenueUsd'];

const isValidHypernova = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) && isIso(d.updatedAt) &&
    Array.isArray(d.days) && d.days.length === WINDOW_DAYS &&
    d.days.every((x) => x && isDate(x.date) && DAY_KEYS.every((k) => isNum(x[k]))) &&
    d.lifetime && ['payoutsUsd', 'revenueUsd', 'signups', 'paidUsers', 'fundedUsers', 'payoutRecipients'].every((k) => isNum(d.lifetime[k])) &&
    isNum(d.passRatePct) &&
    Array.isArray(d.topMarkets) && d.topMarkets.every((m) => typeof m.symbol === 'string' && isNum(m.sharePct))
);

const byDate = (rows, what) => {
    if (!Array.isArray(rows) || !rows.length) throw new Error(`${what} is missing`);
    return new Map(rows.map((r) => [r.date, r]));
};

const select = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('response is not an object');
    if (!isIso(raw.asOf)) throw new Error('asOf is missing');
    if (raw.partial === true) throw new Error('response is flagged partial');

    const asOfDay = new Date(raw.asOf).toISOString().slice(0, 10);
    const payouts = byDate(raw.payouts, 'payouts');
    const funded = byDate(raw.funded, 'funded');
    const growth = byDate(raw.growthFunnel, 'growthFunnel');
    const revenue = byDate(raw.assessmentRevenue, 'assessmentRevenue');

    const dates = [...payouts.keys()].filter((d) => isDate(d) && d < asOfDay).sort().slice(-WINDOW_DAYS);
    if (dates.length !== WINDOW_DAYS) throw new Error(`expected ${WINDOW_DAYS} complete days, got ${dates.length}`);

    const days = dates.map((date) => {
        const p = payouts.get(date), f = funded.get(date), g = growth.get(date), r = revenue.get(date);
        if (!f || !g || !r) throw new Error(`day ${date} missing from a series`);
        return {
            date,
            payoutUsd: num(p.payoutAmountUsd, 'payoutAmountUsd'),
            payoutCount: num(p.payoutCount, 'payoutCount'),
            fundedAumUsd: num(f.fundedTraderAumUsd, 'fundedTraderAumUsd'),
            fundedTraders: num(f.fundedTraderCount, 'fundedTraderCount'),
            signups: num(g.signupCountCumulative, 'signupCountCumulative'),
            paidUsers: num(g.paidUserCountCumulative, 'paidUserCountCumulative'),
            fundedUsers: num(g.fundedUserCountCumulative, 'fundedUserCountCumulative'),
            revenueUsd: num(r.revenueUsd, 'revenueUsd')
        };
    });

    const tiers = raw.passRate?.byRisk;
    if (!Array.isArray(tiers)) throw new Error('passRate.byRisk is missing');
    let passed = 0, failed = 0;
    for (const t of tiers) {
        if (t.cohort !== 'paid_evaluation') continue;
        passed += num(t.passedCount, 'passedCount');
        failed += num(t.failedCount, 'failedCount');
    }
    if (passed + failed === 0) throw new Error('no pass-rate data');

    const topMarkets = (raw.topInstruments ?? [])
        .filter((m) => m.cohort === 'paid_evaluation')
        .map((m) => ({ symbol: String(m.symbol ?? m.id), sharePct: num(m.notionalSharePct, 'notionalSharePct') }))
        .sort((a, b) => b.sharePct - a.sharePct)
        .slice(0, 5);
    if (!topMarkets.length) throw new Error('topInstruments is missing');

    const last = dates[dates.length - 1], lg = growth.get(last);
    const out = {
        updatedAt: new Date(raw.asOf).toISOString(),
        days,
        lifetime: {
            payoutsUsd: num(payouts.get(last).cumulativePayoutAmountUsd, 'cumulativePayoutAmountUsd'),
            revenueUsd: num(revenue.get(last).cumulativeRevenueUsd, 'cumulativeRevenueUsd'),
            signups: num(lg.signupCountCumulative, 'signups'),
            paidUsers: num(lg.paidUserCountCumulative, 'paidUsers'),
            fundedUsers: num(lg.fundedUserCountCumulative, 'fundedUsers'),
            payoutRecipients: num(lg.payoutRecipientCountCumulative, 'payoutRecipients')
        },
        passRatePct: Number(((passed / (passed + failed)) * 100).toFixed(1)),
        topMarkets
    };
    if (!isValidHypernova(out)) throw new Error('selected payload failed validation');
    return out;
};

if (require.main === module) {
    runFeed({
        name: 'hypernova.js', outFile: 'hypernova.json',
        load: () => fetchJson(URL),
        select,
        summary: (out) => `${out.days[0].date} → ${out.days[out.days.length - 1].date}, as of ${out.updatedAt}`
    }).catch((e) => { console.error(`hypernova.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidHypernova, WINDOW_DAYS };
