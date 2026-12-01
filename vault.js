#!/usr/bin/env node
/** Fetches the Vanta Net Exposure Vault from Hyperliquid → vault.json. */
'use strict';

const { isFiniteNum, isIso, num, fetchJson, runFeed } = require('./fetch-util');

const URL = 'https://api.hyperliquid.xyz/info';
const VAULT = '0x5580ac4fc2d0b5e1792edf0b3ede4f97edca57b1';
const NUM_KEYS = ['accountValueUsd', 'pnlAllTimeUsd', 'pnl30dUsd', 'pnl7dUsd', 'pnl24hUsd', 'volumeAllTimeUsd', 'leaderCommission', 'apr'];

const isValidVault = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) &&
    /^0x[0-9a-f]{40}$/.test(d.vaultAddress) && typeof d.name === 'string' &&
    isFiniteNum(d.accountValueUsd) && d.accountValueUsd > 0 &&
    NUM_KEYS.every((k) => d[k] === null || isFiniteNum(d[k])) &&
    Number.isInteger(d.depositors) && d.depositors >= 0 &&
    typeof d.isClosed === 'boolean' && isIso(d.asOf)
);

const select = (raw) => {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.portfolio)) throw new Error('portfolio is missing');
    const port = Object.fromEntries(raw.portfolio);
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

if (require.main === module) {
    runFeed({
        name: 'vault.js', outFile: 'vault.json',
        load: () => fetchJson(URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'vaultDetails', vaultAddress: VAULT }),
            baseDelayMs: 5000
        }),
        select,
        summary: (out) => `$${out.accountValueUsd} as of ${out.asOf}`
    }).catch((e) => { console.error(`vault.js failed: ${e.message}`); process.exit(1); });
}

module.exports = { select, isValidVault };
