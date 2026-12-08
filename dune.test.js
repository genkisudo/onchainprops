'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { select, isValidDune } = require('./dune');

const raw = () => ({
    asOf: '2026-12-08T12:00:00.000Z',
    reserves: [
        { wallet: '🏛️ Treasury (0x43c5...da07)', symbol: 'USDC', balance: 160180.2 },
        { wallet: '🏦 Vault (0x9209...4c67)', symbol: 'USDC', balance: 22209.1 }
    ],
    evalStats: [{ eval_accounts: 15011, funded_accounts: 2955, pass_rate_pct: 19.69 }],
    traders: [{ day: '2026-12-08', cumulative_eval_accounts: 15011, cumulative_unique_traders: 2558 }],
    revenue: [{ total_revenue_usdc: 4927355.52 }]
});

test('select builds a valid dune.json payload', () => {
    const out = select(raw());
    assert.ok(isValidDune(out));
    assert.deepEqual(out.reserves, { treasuryUsd: 160180, vaultUsd: 22209 });
    assert.equal(out.passRatePct, 20);
    assert.equal(out.uniqueTraders, 2558);
    assert.equal(out.revenueUsd, 4927356);
});

test('select rejects missing wallets and empty results', () => {
    const r = raw(); r.reserves.pop();
    assert.throws(() => select(r), /Vault balance is missing/);
    const e = raw(); e.revenue = [];
    assert.throws(() => select(e), /no rows/);
});

test('isValidDune rejects more passes than evaluations', () => {
    const out = select(raw());
    assert.equal(isValidDune({ ...out, passedEvals: out.evalAccounts + 1 }), false);
});

test('dune-sync maps every query file to an id, and dune.js queries are in the repo', () => {
    const fs = require('node:fs');
    const { queryId } = require('./dune-sync');
    const { QUERIES } = require('./dune');
    const ids = fs.readdirSync('dune/queries').filter((f) => f.endsWith('.sql')).map(queryId);
    assert.ok(ids.length && ids.every(Number.isInteger));
    for (const id of [...Object.values(QUERIES), 9266599]) assert.ok(ids.includes(id), `dune/queries is missing query ${id}`);
    assert.equal(queryId('notes.sql'), null);
});
