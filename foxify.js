#!/usr/bin/env node
/** Fetches Foxify's public platform stats (volume, fees, trades, funded journeys) → foxify.json. */
'use strict';

const { isNum, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://api.foxify.trade/FoxifyStats';
const KEYS = ['volumeUsd', 'feesUsd', 'trades', 'journeys'];

const isValidFoxify = (d) => Boolean(
    d && isIso(d.updatedAt) && ['month', 'lifetime'].every((p) => d[p] && KEYS.every((k) => isNum(d[p][k]))) &&
    KEYS.every((k) => d.lifetime[k] >= d.month[k]) && d.lifetime.volumeUsd > 0
);

const select = ({ raw, now }) => {
    const period = (key) => ({
        volumeUsd: Math.round(num(raw?.volume?.[key], `volume.${key}`)),
        feesUsd: Math.round(num(raw?.fees?.[key], `fees.${key}`)),
        trades: num(raw?.trades?.[key], `trades.${key}`),
        journeys: num(raw?.journeys?.[key], `journeys.${key}`)
    });
    const out = { updatedAt: now.toISOString(), month: period('monthly'), lifetime: period('alltime') };
    if (!isValidFoxify(out)) throw new Error('selected payload failed validation');
    return out;
};

if (require.main === module) {
    runFeed({
        name: 'foxify.js', outFile: 'foxify.json',
        load: async () => ({ raw: await fetchJson(URL), now: new Date() }),
        select,
        summary: (out) => `as of ${out.updatedAt}`
    }).catch((e) => { console.error(`foxify.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidFoxify };
