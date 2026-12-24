'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { select, isValidVanta } = require('./vanta');
const { treasury } = require('./balance');

const NOW = Date.parse('2026-12-24T12:00:00Z');
const row = (daysAgo, usd, more = {}) => ({
    date_paid: new Date(NOW - daysAgo * 864e5).toISOString(), amount_usd: usd, status: 'onchain', network: 'Base',
    tx_hash: `0x${daysAgo}-${usd}`, subaccount_id: '1', ...more
});
const raw = (payouts, counters = {}) => ({
    ok: true, generated_at: new Date(NOW).toISOString(), payouts,
    counters: { paid_to_date_usd: 5000, rewards: 9, verifiable_rewards: payouts.filter((p) => p.status === 'onchain').length, ...counters }
});
const rows = () => [row(1, 100), row(6, 50.5), row(20, 200), row(90, 1000)];

test('sums 7 days, 30 days and lifetime, and keeps bank payouts apart', () => {
    const out = select(raw(rows()), null, NOW);
    assert.equal(isValidVanta(out), true);
    assert.deepEqual(out.onchain, { '7d': { usd: 150.5, count: 2 }, '30d': { usd: 350.5, count: 3 }, lifetime: { usd: 1350.5, count: 4 } });
    assert.deepEqual(out.allRails, { usd: 5000, count: 9 });
});

test('counts one transaction paying two accounts twice, a repeated row once', () => {
    const a = row(1, 100), b = { ...a, subaccount_id: '2' };
    assert.deepEqual(select(raw([a, b, a], { verifiable_rewards: 2 }), null, NOW).onchain.lifetime, { usd: 200, count: 2 });
});

test('leaves out rows without a transaction and the account whose payouts went back to Vanta', () => {
    const out = select(raw([...rows(), row(1, 9999, { subaccount_id: '2753' }), row(1, 777, { status: 'withheld', tx_hash: null })]), null, NOW);
    assert.equal(out.onchain.lifetime.usd, 1350.5);
});

test('stores no accounts or transactions', () => {
    assert.doesNotMatch(JSON.stringify(select(raw(rows()), null, NOW)), /0x|subaccount|tx_hash/);
});

test('rejects partial data, so the last good file stays', () => {
    const prev = select(raw(rows()), null, NOW);
    assert.throws(() => select({ ...raw(rows()), ok: false }, null, NOW), /not ok/);
    assert.throws(() => select(raw(rows(), { verifiable_rewards: 40 }), null, NOW), /Vanta counts 40/);
    assert.throws(() => select(raw(rows().slice(1)), prev, NOW), /lifetime onchain fell/);
    assert.throws(() => select(raw(rows(), { paid_to_date_usd: 4000 }), prev, NOW), /lifetime all payouts fell/);
    assert.throws(() => select(raw(rows(), { paid_to_date_usd: 10 }), null, NOW), /validation/);
});

test('treasury adds free TAO and alpha on every subnet, and keeps the SN8 part', () => {
    const account = { balance_free: '1000000000', balance_reserved: '0', alpha_balances: [
        { netuid: 8, balance: '5', balance_as_tao: '30000000000' }, { netuid: 8, balance: '5', balance_as_tao: '7000000000.4' }, { netuid: 0, balance: '5', balance_as_tao: '2000000000' }] };
    const out = treasury(account, { price: '100' }, '2026-12-24T12:00:00.000Z');
    assert.deepEqual([out.totalTao, out.totalUsd, out.sn8AlphaTao, out.sn8AlphaUsd], ['40.0000', '4000.00', '37.0000', '3700.00']);
    assert.throws(() => treasury({ ...account, alpha_balances: [] }, { price: '100' }), /empty/);
});
