#!/usr/bin/env node
/**
 * Fetches DefiLlama figures → defillama.json: daily fees and payouts for every firm with a
 * `payoutChecks.defillama` slug in firms.json, or trading fees and staked tokens for a firm with a
 * `defillamaFees` slug (no payout data). A firm that fails keeps its last good figures.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isFiniteNum, isNum, isDate, isIso, fetchJson, runFeed } = require('./fetch-util');

const API = 'https://api.llama.fi';
const BASE = `${API}/summary/fees`;
const OUT_FILE = 'defillama.json';
const WINDOW_DAYS = 30, DAY_MS = 86400e3;

const isStaked = (s) => Boolean(s && isNum(s.usd) && isNum(s.amount) && /^[A-Za-z0-9]{1,12}$/.test(s.symbol) && isDate(s.date));
const isValidFirm = (f) => {
    const isTotals = (t) => Boolean(t && isNum(t.feesUsd) && (f.staked || isNum(t.payoutsUsd)));
    return Boolean(
        f && typeof f.slug === 'string' && f.slug && [f.since, f.from, f.to].every(isDate) &&
        isTotals(f.last30d) && isTotals(f.lifetime) && (!f.staked || isStaked(f.staked))
    );
};
const isValidDefillama = (d) => Boolean(
    d && isIso(d.updatedAt) && d.firms && typeof d.firms === 'object' && !Array.isArray(d.firms) &&
    Object.keys(d.firms).length && Object.values(d.firms).every(isValidFirm)
);

/** Chart points ([unix seconds, usd]) → Map of complete UTC days. DefiLlama also lists today's partial day. */
const byDay = (body, today, what) => {
    if (!Array.isArray(body?.totalDataChart)) throw new Error(`${what}: no totalDataChart`);
    const days = new Map();
    for (const [ts, usd] of body.totalDataChart) {
        if (!isFiniteNum(ts) || !isFiniteNum(usd)) throw new Error(`${what}: invalid chart point`);
        const date = new Date(ts * 1000).toISOString().slice(0, 10);
        if (date < today) days.set(date, usd);
    }
    return days;
};

/** Totals per key of `charts` over the same last 30 complete days, and since the first common day. */
const windowTotals = (charts, now) => {
    const today = now.toISOString().slice(0, 10);
    const maps = Object.entries(charts).map(([key, body]) => [key, byDay(body, today, key)]);
    const inAll = (d) => maps.every(([, m]) => m.has(d));
    const common = [...maps[0][1].keys()].filter(inAll).sort();
    const to = common[common.length - 1];
    if (!to) throw new Error('no complete days');
    const window = Array.from({ length: WINDOW_DAYS }, (_, i) =>
        new Date(Date.parse(to) - (WINDOW_DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10));
    const missing = window.find((d) => !inAll(d));
    if (missing) throw new Error(`day ${missing} is missing`);
    const totals = (days) => Object.fromEntries(maps.map(([key, m]) => [`${key}Usd`, Math.round(days.reduce((s, d) => s + m.get(d), 0))]));
    return { since: common[0], from: window[0], to, last30d: totals(window), lifetime: totals(common) };
};

const checked = (out) => {
    if (!isValidFirm(out)) throw new Error('selected figures failed validation');
    return out;
};

/** Fees and payouts (supply-side revenue). */
const selectFirm = ({ slug, fees, payouts, now }) => checked({ slug, ...windowTotals({ fees, payouts }, now) });

/** Trading fees and the latest staked-token balance, for a firm whose adapter has no payout data. */
const selectFeesOnly = ({ slug, fees, protocol, now }) => {
    const staking = protocol?.chainTvls?.staking;
    const usd = staking?.tvl?.at(-1), tokens = Object.entries(staking?.tokens?.at(-1)?.tokens ?? {});
    if (!usd || tokens.length !== 1) throw new Error('no single staked token');
    const [symbol, amount] = tokens[0];
    const staked = { symbol, amount: Math.round(amount), usd: usd.totalLiquidityUSD, date: new Date(usd.date * 1000).toISOString().slice(0, 10) };
    return checked({ slug, ...windowTotals({ fees }, now), staked });
};

const load = async () => {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'firms.json'), 'utf8'));
    let prior = {};
    try { prior = JSON.parse(fs.readFileSync(path.join(__dirname, OUT_FILE), 'utf8')).firms ?? {}; } catch { /* first run */ }
    const now = new Date(), firms = {};
    let fresh = 0;
    for (const { name, payoutChecks, defillamaFees } of [...data.propFirms, ...data.predictionMarketFirms, ...data.cryptoPropFirms]) {
        const slug = payoutChecks?.defillama ?? defillamaFees;
        if (!slug) continue;
        try {
            const url = `${BASE}/${encodeURIComponent(slug)}?dataType=`;
            const [fees, second] = await Promise.all([
                fetchJson(`${url}dailyFees`),
                fetchJson(payoutChecks?.defillama ? `${url}dailySupplySideRevenue` : `${API}/protocol/${encodeURIComponent(slug)}`)
            ]);
            firms[name] = payoutChecks?.defillama
                ? selectFirm({ slug, fees, payouts: second, now })
                : selectFeesOnly({ slug, fees, protocol: second, now });
            fresh++;
        } catch (e) {
            console.error(`defillama.js: ${name} failed (${e.message}). Keeping its last good figures.`);
            if (prior[name]?.slug === slug) firms[name] = prior[name];
        }
    }
    if (!fresh) throw new Error('no firm could be fetched');
    return { updatedAt: now.toISOString(), firms };
};

if (require.main === module) {
    runFeed({
        name: 'defillama.js', outFile: OUT_FILE, load,
        select: (out) => {
            if (!isValidDefillama(out)) throw new Error('payload failed validation');
            return out;
        },
        summary: (out) => Object.entries(out.firms).map(([n, f]) => `${n} to ${f.to}`).join(', ')
    }).catch((e) => { console.error(`defillama.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { selectFirm, selectFeesOnly, isValidDefillama, WINDOW_DAYS };
