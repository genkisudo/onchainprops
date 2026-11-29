#!/usr/bin/env node
/**
 * @file vault.js
 * @description Fetches the Vanta Net Exposure Vault from Hyperliquid's public
 * info API (`vaultDetails`) and writes vault.json. build.js renders it on
 * firms/vanta-trading.html. Zero dependencies (Node 18+ global fetch).
 *
 *   node vault.js
 *
 * JavaScript port of fetch_hl_vault() in the vanta_grok_dune sync
 * (sync_dune.py). Same fields, minus the Dune-only ones (leader, leader
 * fraction, synced_at). Refreshed daily by .github/workflows/vault.yml.
 *
 * If the API is down or the response shape changes, vault.json is left
 * untouched (last good data) and the script exits 0. build.js hides the
 * section when the file is missing or invalid.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const URL = 'https://api.hyperliquid.xyz/info';
const VAULT = '0x5580ac4fc2d0b5e1792edf0b3ede4f97edca57b1'; // Vanta Net Exposure Vault
const OUT = path.join(__dirname, 'vault.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Number from a number or numeric string, or null. */
const num = (v) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) ? n : null;
};

const NUM_KEYS = ['accountValueUsd', 'pnlAllTimeUsd', 'pnl30dUsd', 'pnl7dUsd', 'pnl24hUsd', 'volumeAllTimeUsd', 'leaderCommission', 'apr'];

/**
 * vault.json is valid when it holds a vault address, a positive account value,
 * finite (or null) numbers and a parseable as-of date.
 * @param {object} d
 * @returns {boolean}
 */
const isValidVault = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) &&
    /^0x[0-9a-f]{40}$/.test(d.vaultAddress) &&
    typeof d.name === 'string' &&
    isFiniteNum(d.accountValueUsd) && d.accountValueUsd > 0 &&
    NUM_KEYS.every((k) => d[k] === null || isFiniteNum(d[k])) &&
    Number.isInteger(d.depositors) && d.depositors >= 0 &&
    typeof d.isClosed === 'boolean' &&
    typeof d.asOf === 'string' && !Number.isNaN(Date.parse(d.asOf))
);

/**
 * Keep only the figures the firm page shows.
 * @param {object} raw - parsed vaultDetails response
 * @returns {object} vault.json payload
 */
const select = (raw) => {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.portfolio)) throw new Error('portfolio is missing');
    const port = Object.fromEntries(raw.portfolio);
    /** Last [timestampMs, value] point of one history series. */
    const last = (period, key) => {
        const h = port[period]?.[key];
        return Array.isArray(h) && h.length ? [h[h.length - 1][0], num(h[h.length - 1][1])] : [null, null];
    };
    const [asOfMs, value] = last('allTime', 'accountValueHistory');
    if (!value) throw new Error('no account value');
    const round2 = (n) => (n === null ? null : Number(n.toFixed(2)));
    const out = {
        vaultAddress: VAULT,
        name: String(raw.name ?? 'Vanta Net Exposure Vault'),
        accountValueUsd: round2(value),
        pnlAllTimeUsd: round2(last('allTime', 'pnlHistory')[1]),
        pnl30dUsd: round2(last('month', 'pnlHistory')[1]),
        pnl7dUsd: round2(last('week', 'pnlHistory')[1]),
        pnl24hUsd: round2(last('day', 'pnlHistory')[1]),
        volumeAllTimeUsd: round2(num(port.allTime?.vlm)),
        leaderCommission: num(raw.leaderCommission),
        apr: num(raw.apr),
        depositors: Array.isArray(raw.followers) ? raw.followers.length : 0,
        isClosed: Boolean(raw.isClosed),
        asOf: new Date(asOfMs).toISOString()
    };
    if (!isValidVault(out)) throw new Error('selected payload failed validation');
    return out;
};

/** POST vaultDetails, retrying timeouts and 429/5xx (like the Python version). */
const fetchJson = async () => {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 30000);
        try {
            const res = await fetch(URL, {
                method: 'POST',
                signal: ctrl.signal,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: 'vaultDetails', vaultAddress: VAULT })
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } catch (e) {
            lastErr = e.name === 'AbortError' ? new Error('timed out') : e;
            if (/HTTP 4(?!29)/.test(lastErr.message)) break;
            if (attempt < 3) await sleep(5000 * attempt);
        } finally {
            clearTimeout(timer);
        }
    }
    throw lastErr;
};

const main = async () => {
    let out;
    try {
        out = select(await fetchJson());
    } catch (e) {
        console.error(`vault.js: ${e.message}. Keeping the existing vault.json.`);
        return;
    }
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
    console.log(`vault.json: $${out.accountValueUsd} as of ${out.asOf}`);
};

if (require.main === module) {
    main().catch((e) => { console.error(`vault.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidVault };
