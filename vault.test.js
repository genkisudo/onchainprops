'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { select, isValidVault } = require('./vault');

const raw = () => ({
    name: 'Vanta Net Exposure Vault',
    leaderCommission: 0.1,
    apr: -0.010632288310951846,
    isClosed: false,
    // Leader plus a fully withdrawn follower. Counting this list overstates depositors.
    followers: [
        { user: '0xleader', vaultEquity: '84888.95' },
        { user: '0xgone', vaultEquity: '0' }
    ],
    portfolio: [
        ['day', { pnlHistory: [[1734134400000, '11.38']] }],
        ['week', { pnlHistory: [[1734134400000, '-433.81']] }],
        ['month', { pnlHistory: [[1734134400000, '-916.46']] }],
        ['allTime', {
            accountValueHistory: [[1734134400000, '84888.95']],
            pnlHistory: [[1734134400000, '-916.46']],
            vlm: '118582.78'
        }]
    ]
});

test('select keeps vault metrics and omits the follower count', () => {
    const out = select(raw());
    assert.equal(isValidVault(out), true);
    assert.equal(Object.hasOwn(out, 'depositors'), false);
    assert.equal(JSON.stringify(out).includes('depositors'), false);
    assert.equal(out.accountValueUsd, 84888.95);
    assert.equal(out.pnlAllTimeUsd, -916.46);
    assert.equal(out.pnl30dUsd, -916.46);
    assert.equal(out.pnl7dUsd, -433.81);
    assert.equal(out.pnl24hUsd, 11.38);
    assert.equal(out.volumeAllTimeUsd, 118582.78);
    assert.equal(out.leaderCommission, 0.1);
    assert.equal(out.apr, -0.010632288310951846);
    assert.equal(out.isClosed, false);
    assert.equal(out.vaultAddress, '0x5580ac4fc2d0b5e1792edf0b3ede4f97edca57b1');
    assert.equal(out.asOf, '2024-12-14T00:00:00.000Z');
});

test('isValidVault does not require a depositor count', () => {
    const out = select(raw());
    assert.equal(isValidVault(out), true);
    assert.equal(isValidVault({ ...out, accountValueUsd: 0 }), false);
    assert.equal(isValidVault({ ...out, isClosed: 'no' }), false);
});

test('committed vault data and the Vanta page do not show a depositor count', () => {
    const data = JSON.parse(fs.readFileSync('vault.json', 'utf8'));
    assert.equal(isValidVault(data), true);
    assert.equal(Object.hasOwn(data, 'depositors'), false);

    const html = fs.readFileSync('firms/vanta-trading.html', 'utf8');
    const block = html.match(/<!-- GEN:BEGIN firm-hl-vault -->([\s\S]*?)<!-- GEN:END firm-hl-vault -->/);
    assert.ok(block, 'missing firm-hl-vault block');
    assert.match(block[1], /Vault value/);
    assert.match(block[1], /PnL all time/);
    assert.match(block[1], /Leader commission/);
    assert.match(block[1], /<tr>/);
    assert.doesNotMatch(block[1], /Depositor/i);

    for (const file of ['llms.txt', 'llms-full.txt']) {
        assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Depositors?:/i, file);
    }
});
