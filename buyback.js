#!/usr/bin/env node
/** Fetches Vanta Network's buyback-wallet endpoint → buyback.json. */
'use strict';

const fs = require('fs');
const path = require('path');
const { isDate, isNum, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://www.vantanetwork.io/api/tokenomics/buyback-wallet';
const BUYBACK_KEYS = ['updatedAt', 'buybackValueUsd', 'valueChangedAt'];

const isValidBuyback = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) &&
    Object.keys(d).length === BUYBACK_KEYS.length &&
    BUYBACK_KEYS.every((k) => Object.prototype.hasOwnProperty.call(d, k)) &&
    isIso(d.updatedAt) && isNum(d.buybackValueUsd) && isDate(d.valueChangedAt)
);

const select = (raw, prev = null) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('response is not an object');
    if (!isIso(raw.last_updated)) throw new Error('last_updated is missing');
    if (!raw.lifetime || typeof raw.lifetime !== 'object' || Array.isArray(raw.lifetime)) throw new Error('lifetime is missing');
    const updatedAt = new Date(raw.last_updated).toISOString();
    const buybackValueUsd = Number(num(raw.lifetime.buyback_value_usd, 'buyback_value_usd').toFixed(2));
    const valueChangedAt = prev && isValidBuyback(prev) && prev.buybackValueUsd === buybackValueUsd
        ? prev.valueChangedAt
        : updatedAt.slice(0, 10);
    const out = { updatedAt, buybackValueUsd, valueChangedAt };
    if (!isValidBuyback(out)) throw new Error('selected payload failed validation');
    return out;
};

const readPrev = (outFile) => {
    try { return JSON.parse(fs.readFileSync(path.join(__dirname, outFile), 'utf8')); }
    catch { return null; }
};

if (require.main === module) {
    const prev = readPrev('buyback.json');
    runFeed({
        name: 'buyback.js', outFile: 'buyback.json',
        load: () => fetchJson(URL, { timeoutMs: 20000 }),
        select: (raw) => select(raw, prev),
        summary: (out) => `$${out.buybackValueUsd} as of ${out.updatedAt} (value changed ${out.valueChangedAt})`
    }).catch((e) => { console.error(`buyback.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidBuyback };
