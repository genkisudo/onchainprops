#!/usr/bin/env node
/**
 * Fetches trading fees and staked tokens from DefiLlama → defillama.json, for every firm with a
 * `defillamaFees` slug in firms.json. A firm that fails keeps its last good figures.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isFiniteNum, isNum, isDate, isIso, fetchJson, runFeed } = require('./fetch-util');

const API = 'https://api.llama.fi';
const OUT_FILE = 'defillama.json';
const WINDOW_DAYS = 30, DAY_MS = 86400e3;

const isStaked = (s) => Boolean(s && isNum(s.usd) && isNum(s.amount) && /^[A-Za-z0-9]{1,12}$/.test(s.symbol) && isDate(s.date));
const isTotals = (t) => Boolean(t && isNum(t.feesUsd));
const isValidFirm = (f) => Boolean(
    f && typeof f.slug === 'string' && f.slug && [f.since, f.from, f.to].every(isDate) &&
    isTotals(f.last30d) && isTotals(f.lifetime) && isStaked(f.staked)
);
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

/** Trading fees (last 30 complete days, and since the first day) and the latest staked-token balance. */
const selectFirm = ({ slug, fees, protocol, now }) => {
    const days = byDay(fees, now.toISOString().slice(0, 10), 'fees');
    const dates = [...days.keys()].sort(), to = dates[dates.length - 1];
    if (!to) throw new Error('no complete days');
    const window = Array.from({ length: WINDOW_DAYS }, (_, i) =>
        new Date(Date.parse(to) - (WINDOW_DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10));
    const missing = window.find((d) => !days.has(d));
    if (missing) throw new Error(`day ${missing} is missing`);
    const total = (list) => ({ feesUsd: Math.round(list.reduce((s, d) => s + days.get(d), 0)) });

    const staking = protocol?.chainTvls?.staking;
    const usd = staking?.tvl?.at(-1), tokens = Object.entries(staking?.tokens?.at(-1)?.tokens ?? {});
    if (!usd || tokens.length !== 1) throw new Error('no single staked token');
    const [symbol, amount] = tokens[0];
    const out = {
        slug, since: dates[0], from: window[0], to, last30d: total(window), lifetime: total(dates),
        staked: { symbol, amount: Math.round(amount), usd: usd.totalLiquidityUSD, date: new Date(usd.date * 1000).toISOString().slice(0, 10) }
    };
    if (!isValidFirm(out)) throw new Error('selected figures failed validation');
    return out;
};

const load = async () => {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'firms.json'), 'utf8'));
    let prior = {};
    try { prior = JSON.parse(fs.readFileSync(path.join(__dirname, OUT_FILE), 'utf8')).firms ?? {}; } catch { /* first run */ }
    const now = new Date(), firms = {};
    let fresh = 0;
    for (const { name, defillamaFees: slug } of [...data.propFirms, ...data.predictionMarketFirms, ...data.cryptoPropFirms]) {
        if (!slug) continue;
        try {
            const id = encodeURIComponent(slug);
            const [fees, protocol] = await Promise.all([
                fetchJson(`${API}/summary/fees/${id}?dataType=dailyFees`),
                fetchJson(`${API}/protocol/${id}`)
            ]);
            firms[name] = selectFirm({ slug, fees, protocol, now });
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

module.exports = { selectFirm, isValidDefillama, WINDOW_DAYS };
