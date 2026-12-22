'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { selectFirm, selectFeesOnly, isValidDefillama } = require('./defillama');

const now = new Date('2026-12-22T20:00:00Z');
/** `n` daily points ending today (a partial day). */
const chart = (n, usd) => ({
    totalDataChart: Array.from({ length: n }, (_, i) => [Date.UTC(2026, 11, 22 - (n - 1 - i)) / 1000, usd])
});

test('selectFirm: last 30 complete days and lifetime, without the partial day', () => {
    const out = selectFirm({ slug: 'x', fees: chart(41, 100), payouts: chart(41, 150), now });
    assert.deepEqual(out, {
        slug: 'x', since: '2026-11-12', from: '2026-11-22', to: '2026-12-21',
        last30d: { feesUsd: 3000, payoutsUsd: 4500 },
        lifetime: { feesUsd: 4000, payoutsUsd: 6000 }
    });
    assert.ok(isValidDefillama({ updatedAt: now.toISOString(), firms: { X: out } }));
});

test('selectFirm: a gap in the window or a missing chart throws', () => {
    const gap = chart(41, 100);
    gap.totalDataChart.splice(30, 1);
    assert.throws(() => selectFirm({ slug: 'x', fees: gap, payouts: chart(41, 1), now }), /is missing/);
    assert.throws(() => selectFirm({ slug: 'x', fees: {}, payouts: chart(41, 1), now }), /no totalDataChart/);
});

test('selectFeesOnly: fees and staked token, never payouts', () => {
    const protocol = { chainTvls: { staking: { tvl: [{ date: 1797969839, totalLiquidityUSD: 1206164 }], tokens: [{ date: 1797969839, tokens: { FOX: 9653792.4 } }] } } };
    const out = selectFeesOnly({ slug: 'x', fees: chart(41, 10), protocol, now });
    assert.deepEqual(out.last30d, { feesUsd: 300 });
    assert.deepEqual(out.lifetime, { feesUsd: 400 });
    assert.deepEqual(out.staked, { symbol: 'FOX', amount: 9653792, usd: 1206164, date: '2026-12-22' });
    assert.ok(isValidDefillama({ updatedAt: now.toISOString(), firms: { X: out } }));
    assert.throws(() => selectFeesOnly({ slug: 'x', fees: chart(41, 10), protocol: {}, now }), /staked token/);
});

test('isValidDefillama rejects empty and malformed payloads', () => {
    assert.equal(isValidDefillama(null), false);
    assert.equal(isValidDefillama({ updatedAt: now.toISOString(), firms: {} }), false);
    assert.equal(isValidDefillama({ updatedAt: now.toISOString(), firms: { X: { slug: 'x' } } }), false);
});
