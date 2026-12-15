#!/usr/bin/env node
/**
 * Carrot Funding's public payout list → carrot.json.
 * No API key. https://api.carrotfunding.io/transparency/payouts
 * Days are the last 30 complete UTC days (zeros included) so payouts.js can
 * compare them with on-chain daily buckets, the same way hypernova.json and propr.json work.
 */
'use strict';

const { isNum, isDate, isIso, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://api.carrotfunding.io/transparency/payouts';
const WINDOW_DAYS = 30;
const round2 = (n) => Math.round(n * 100) / 100;

const isValidCarrot = (d) => Boolean(
    d && isIso(d.updatedAt) && d.source === URL &&
    d.listed && isNum(d.listed.payoutUsd) && isNum(d.listed.count) && isNum(d.listed.recipients) &&
    Array.isArray(d.days) && d.days.length === WINDOW_DAYS &&
    d.days.every((x) => x && isDate(x.date) && isNum(x.payoutUsd))
);

/**
 * @param {object[]} raw payout rows from the API
 * @param {Date} [now]
 */
const select = (raw, now = new Date()) => {
    if (!Array.isArray(raw)) throw new Error('payouts response is not an array');
    const today = now.toISOString().slice(0, 10);
    const byDay = new Map();
    let listed = 0;
    const recipients = new Set();
    for (const r of raw) {
        const amount = typeof r?.amount === 'number' ? r.amount : Number(r?.amount);
        if (!Number.isFinite(amount) || amount < 0) throw new Error('payout row has no amount');
        const parsed = Date.parse(r?.approvedAt);
        if (!Number.isFinite(parsed)) throw new Error('payout row has no approvedAt');
        const date = new Date(parsed).toISOString().slice(0, 10);
        listed += amount;
        if (r.receipient) recipients.add(String(r.receipient).toLowerCase());
        if (date < today) byDay.set(date, (byDay.get(date) || 0) + amount);
    }
    const end = Date.parse(`${today}T00:00:00Z`);
    const days = [];
    for (let i = WINDOW_DAYS; i >= 1; i--) {
        const date = new Date(end - i * 86400000).toISOString().slice(0, 10);
        days.push({ date, payoutUsd: round2(byDay.get(date) || 0) });
    }
    return {
        updatedAt: now.toISOString(),
        source: URL,
        listed: { payoutUsd: round2(listed), count: raw.length, recipients: recipients.size },
        days
    };
};

if (require.main === module) {
    runFeed({
        name: 'carrot.js', outFile: 'carrot.json',
        load: () => fetchJson(URL),
        select: (raw) => select(raw, new Date()),
        summary: (out) => `${out.listed.count} listed payouts, $${out.listed.payoutUsd} lifetime, ${out.days[0].date} → ${out.days[out.days.length - 1].date}`
    }).catch((e) => { console.error(`carrot.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidCarrot, URL, WINDOW_DAYS };
