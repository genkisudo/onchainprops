/**
 * @file carrot.test.js
 * Carrot's public payout list → daily self-report. No network.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { select, isValidCarrot, URL, WINDOW_DAYS } = require('./carrot');

const row = (approvedAt, amount, receipient = '0xabc') => ({ approvedAt, amount, receipient, network: 'ARBITRUM' });

test('select keeps the last 30 complete UTC days, including zeros, and drops today', () => {
    const now = new Date('2026-12-14T21:00:00Z');
    const out = select([
        row('2026-12-14T01:00:00Z', 100),
        row('2026-12-11T15:27:15Z', 800.7144838, '0x05D3c19E492F2D302eFb3414b2438Ce11A13D1e8'),
        row('2026-12-01T14:20:00Z', 50, '0x1111111111111111111111111111111111111111'),
        row('2025-12-15T18:06:15Z', 184.2)
    ], now);
    assert.equal(isValidCarrot(out), true);
    assert.equal(out.source, URL);
    assert.equal(out.days.length, WINDOW_DAYS);
    assert.equal(out.days[0].date, '2026-11-14');
    assert.equal(out.days[out.days.length - 1].date, '2026-12-13');
    assert.equal(out.days.find((d) => d.date === '2026-12-14'), undefined);
    assert.equal(out.days.find((d) => d.date === '2026-12-11').payoutUsd, 800.71);
    assert.equal(out.days.find((d) => d.date === '2026-12-01').payoutUsd, 50);
    assert.equal(out.days.find((d) => d.date === '2026-11-14').payoutUsd, 0);
    assert.equal(out.listed.payoutUsd, 1134.91);
    assert.equal(out.listed.count, 4);
    assert.equal(out.listed.recipients, 3);
});

test('select rejects a response that is not a payout list', () => {
    assert.throws(() => select({ payouts: [] }), /not an array/);
    assert.throws(() => select([{ approvedAt: 'nope', amount: 1 }]), /approvedAt/);
});
