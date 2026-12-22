'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { selectFirm, isValidDefillama } = require('./defillama');

const now = new Date('2026-12-22T20:00:00Z');
/** `n` daily points ending today (a partial day). */
const chart = (n, usd) => ({
    totalDataChart: Array.from({ length: n }, (_, i) => [Date.UTC(2026, 11, 22 - (n - 1 - i)) / 1000, usd])
});

const protocol = { chainTvls: { staking: { tvl: [{ date: 1797969839, totalLiquidityUSD: 1206164 }], tokens: [{ date: 1797969839, tokens: { FOX: 9653792.4 } }] } } };

test('selectFirm: fees without the partial day, and the staked token', () => {
    const out = selectFirm({ slug: 'x', fees: chart(41, 10), protocol, now });
    assert.deepEqual(out, {
        slug: 'x', since: '2026-11-12', from: '2026-11-22', to: '2026-12-21',
        last30d: { feesUsd: 300 }, lifetime: { feesUsd: 400 },
        staked: { symbol: 'FOX', amount: 9653792, usd: 1206164, date: '2026-12-22' }
    });
    assert.ok(isValidDefillama({ updatedAt: now.toISOString(), firms: { X: out } }));
});

test('selectFirm: a gap in the window, a missing chart or no staked token throws', () => {
    const gap = chart(41, 100);
    gap.totalDataChart.splice(30, 1);
    assert.throws(() => selectFirm({ slug: 'x', fees: gap, protocol, now }), /is missing/);
    assert.throws(() => selectFirm({ slug: 'x', fees: {}, protocol, now }), /no totalDataChart/);
    assert.throws(() => selectFirm({ slug: 'x', fees: chart(41, 10), protocol: {}, now }), /staked token/);
});

test('isValidDefillama rejects empty and malformed payloads', () => {
    assert.equal(isValidDefillama(null), false);
    assert.equal(isValidDefillama({ updatedAt: now.toISOString(), firms: {} }), false);
    assert.equal(isValidDefillama({ updatedAt: now.toISOString(), firms: { X: { slug: 'x' } } }), false);
});
