#!/usr/bin/env node
/** Fetches Vanta's Bittensor reserve and treasury wallets from Taostats → balance.json. */
'use strict';

const fs = require('fs');
const path = require('path');
const { fetchJson, isIso } = require('./fetch-util');

const isAmount = (v) => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) && n >= 0;
};

const isValidBalance = (d) => Boolean(
    d && typeof d === 'object' && !Array.isArray(d) &&
    typeof d.address === 'string' && isIso(d.updatedAt) &&
    Array.isArray(d.positions) && d.positions.length > 0 &&
    d.treasury && typeof d.treasury === 'object' && !Array.isArray(d.treasury) && isIso(d.treasury.updatedAt) &&
    ['taoUsd', 'liquidTao', 'liquidUsd', 'reservedTao', 'stakedAlphaTao', 'stakedAlphaUsd', 'totalTao', 'totalUsd'].every((k) => isAmount(d[k])) &&
    isAmount(d.treasury.totalTao) && isAmount(d.treasury.totalUsd) &&
    isAmount(d.treasury.sn8AlphaTao) && isAmount(d.treasury.sn8AlphaUsd)
);

const ADDRESS = '5EBzTWPQxHR1f4fYMTvz1ohtworfFJvYgd5YXZofiQrEmuYn';
// SN8 owner wallet. Kept apart from the reserve: most of it is Vanta's own alpha token
const TREASURY = '5F6tnxzAAxbhaWRmeUmB63JEM3VXBNSmqb3AwYJVDStQjw8y';
const SN8 = 8;
const API = 'https://api.taostats.io/v1';
const OUT = path.join(__dirname, 'balance.json');
const RAO = 1_000_000_000n;
const PRICE_SCALE = 18;
const SCALE_UNIT = 10n ** BigInt(PRICE_SCALE);

const toScaled = (value, scale) => {
    const s = String(value ?? '').trim();
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Not a decimal number: ${JSON.stringify(value)}`);
    const [int, frac = ''] = s.split('.');
    return BigInt(int + frac.padEnd(scale, '0').slice(0, scale));
};

const toRao = (value) => {
    const s = String(value ?? '').trim();
    if (!/^\d+$/.test(s)) throw new Error(`Not an integer RAO amount: ${JSON.stringify(value)}`);
    return BigInt(s);
};

const fmt = (n, scale, decimals) => {
    const unit = 10n ** BigInt(scale - decimals);
    const s = ((n + unit / 2n) / unit).toString().padStart(decimals + 1, '0');
    return decimals ? `${s.slice(0, -decimals)}.${s.slice(-decimals)}` : s;
};

const get = (route, params = {}) => {
    const qs = Object.keys(params).length ? '?' + new URLSearchParams(params) : '';
    return fetchJson(`${API}${route}${qs}`, {
        headers: { Authorization: process.env.TAOSTATS_API_KEY, Accept: 'application/json' },
        retries: 5, baseDelayMs: 10000, paceMs: 1200, includeErrBody: true
    }).catch((e) => { throw new Error(`${route}: ${e.message}`); });
};

const compute = (account, positions, prices, tao) => {
    const taoUsd = toScaled(tao.price, PRICE_SCALE);
    if (taoUsd <= 0n) throw new Error('TAO price is zero');
    const liquid = toRao(account.balance_free);
    const reserved = toRao(account.balance_reserved);
    const usd = (rao) => fmt((rao * taoUsd) / SCALE_UNIT, 9, 2);

    const rows = [];
    let alphaTao = 0n;
    for (const p of positions) {
        const alpha = toRao(p.balance);
        if (alpha === 0n) continue;
        const priceTao = toScaled(prices.get(p.netuid), PRICE_SCALE);
        const taoRao = (alpha * priceTao) / SCALE_UNIT;
        alphaTao += taoRao;
        rows.push({
            netuid: p.netuid, hotkey: p.hotkey,
            alpha: fmt(alpha, 9, 4), priceTao: fmt(priceTao, PRICE_SCALE, 6),
            tao: fmt(taoRao, 9, 4), usd: usd(taoRao), _taoRao: taoRao
        });
    }
    rows.sort((a, b) => (b._taoRao > a._taoRao ? 1 : b._taoRao < a._taoRao ? -1 : 0));
    rows.forEach((r) => delete r._taoRao);

    const staked = toRao(account.balance_staked);
    const gap = alphaTao > staked ? alphaTao - staked : staked - alphaTao;
    if (gap * 100n > staked && gap > RAO / 100n) {
        throw new Error(`Staked mismatch: positions ${fmt(alphaTao, 9, 4)} TAO vs account.balance_staked ${fmt(staked, 9, 4)} TAO`);
    }
    const totalTao = liquid + reserved + alphaTao;
    return {
        address: ADDRESS, updatedAt: new Date().toISOString(), block: account.block_number,
        taoUsd: fmt(taoUsd, PRICE_SCALE, 2), taoUsdAt: tao.timestamp,
        liquidTao: fmt(liquid, 9, 4), liquidUsd: usd(liquid), reservedTao: fmt(reserved, 9, 4),
        stakedAlphaTao: fmt(alphaTao, 9, 4), stakedAlphaUsd: usd(alphaTao),
        totalTao: fmt(totalTao, 9, 4), totalUsd: usd(totalTao), positions: rows
    };
};

/** Taostats values each alpha balance in TAO itself, so this needs no pool price per subnet. */
const treasury = (account, tao, updatedAt = new Date().toISOString()) => {
    const taoUsd = toScaled(tao.price, PRICE_SCALE);
    if (!Array.isArray(account?.alpha_balances) || !account.alpha_balances.length) throw new Error('alpha_balances are empty');
    const worth = (list) => list.reduce((sum, p) => sum + toRao(String(p.balance_as_tao).split('.')[0]), 0n);
    const sn8 = worth(account.alpha_balances.filter((p) => p.netuid === SN8));
    const total = toRao(account.balance_free) + toRao(account.balance_reserved ?? 0) + worth(account.alpha_balances);
    if (total === 0n) throw new Error('balance is zero');
    const usd = (rao) => fmt((rao * taoUsd) / SCALE_UNIT, 9, 2);
    return {
        address: TREASURY, updatedAt, totalTao: fmt(total, 9, 4), totalUsd: usd(total),
        sn8AlphaTao: fmt(sn8, 9, 4), sn8AlphaUsd: usd(sn8)
    };
};

const main = async () => {
    if (!process.env.TAOSTATS_API_KEY) { console.error('TAOSTATS_API_KEY is not set.'); process.exit(1); }
    const account = (await get(`/accounts/${ADDRESS}`))?.data?.[0];
    const tao = (await get('/price/simple'))?.data?.[0];
    if (!account || !tao) throw new Error('Unexpected Taostats response shape');
    if (!Array.isArray(account.alpha_balances)) throw new Error('alpha_balances unavailable (live chain read failed)');
    const prices = new Map([[0, '1']]);
    for (const netuid of new Set(account.alpha_balances.map((p) => p.netuid))) {
        if (prices.has(netuid)) continue;
        const pool = (await get('/subnets/pools', { netuid: String(netuid) }))?.data?.[0];
        if (!pool?.price) throw new Error(`No pool price for subnet ${netuid}`);
        prices.set(netuid, pool.price);
    }
    const out = compute(account, account.alpha_balances, prices, tao);
    // The treasury must not hold back the reserve: on failure keep its last good values, which carry their own date
    try { out.treasury = treasury((await get(`/accounts/${TREASURY}`))?.data?.[0], tao); }
    catch (e) {
        console.error(`::warning::treasury not updated: ${e.message}`);
        try { out.treasury = JSON.parse(fs.readFileSync(OUT, 'utf8')).treasury; } catch { /* no earlier file */ }
    }
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
    console.log(`balance.json: ${out.totalTao} TAO = $${out.totalUsd} (TAO $${out.taoUsd}, ${out.positions.length} alpha positions), treasury $${out.treasury?.totalUsd ?? 'n/a'}`);
};

if (require.main === module) main().catch((e) => { console.error(`balance.js failed: ${e.message}`); process.exit(1); });
module.exports = { compute, treasury, toScaled, fmt, isValidBalance };
