'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { select, isValidFoxify } = require('./foxify');

const now = new Date('2026-12-22T20:00:00Z');
const raw = () => ({
    volume: { alltime: 1000.6, monthly: 100.4 }, fees: { alltime: 30.2, monthly: 3.4 }, trades: { alltime: 50, monthly: 5 }, journeys: { alltime: 20, monthly: 2 }
});

test('select keeps month and lifetime volume, fees, trades and journeys', () => {
    const out = select({ raw: raw(), now });
    assert.deepEqual(out, {
        updatedAt: '2026-12-22T20:00:00.000Z',
        month: { volumeUsd: 100, feesUsd: 3, trades: 5, journeys: 2 },
        lifetime: { volumeUsd: 1001, feesUsd: 30, trades: 50, journeys: 20 }
    });
    assert.ok(isValidFoxify(out));
});

test('select rejects missing fields and a lifetime below the month', () => {
    const missing = raw(); delete missing.journeys;
    assert.throws(() => select({ raw: missing, now }), /journeys/);
    const low = raw(); low.trades.alltime = 1;
    assert.throws(() => select({ raw: low, now }), /validation/);
});
