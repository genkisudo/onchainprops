'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { detect, detectStaleFeeds, report, FEEDS } = require('./watch.js');

const H = 3600e3;
const NOW = Date.parse('2026-12-08T07:00:00Z');
const iso = (ms) => new Date(ms).toISOString();

function firm(over = {}) {
  const wallet = { chain: 'arbitrum', address: '0x' + 'a'.repeat(40), role: 'payout', label: 'Vault',
    lastSuccessAt: iso(NOW - H), error: null, balances: { USDC: 50000 }, ...over.wallet };
  return { totals: { paidOut: { '24h': 10000, '7d': 70000 }, payoutCount: { '30d': 300 },
    lastPayout: iso(NOW - 2 * H), reserves: 50000, ...over.totals }, checks: over.checks, wallets: [wallet] };
}
const run = (f, hidden) => detect({ firms: { X: f } }, NOW, hidden).map((a) => a.type);

test('healthy firm has no alerts', () => assert.deepStrictEqual(run(firm()), []));

test('payout_pause respects minimum and usual gap', () => {
  assert.deepStrictEqual(run(firm({ totals: { lastPayout: iso(NOW - 20 * H) } })), []);
  assert.ok(run(firm({ totals: { lastPayout: iso(NOW - 30 * H) } })).includes('payout_pause'));
  // Weekly payer (4 per 30d): usual gap 180h, so 100h is fine
  assert.ok(!run(firm({ totals: { payoutCount: { '30d': 4 }, lastPayout: iso(NOW - 100 * H) } })).includes('payout_pause'));
});

test('pause is measured from index time, stale data flags wallet_stale instead', () => {
  const types = run(firm({ wallet: { lastSuccessAt: iso(NOW - 48 * H) }, totals: { lastPayout: iso(NOW - 50 * H) } }));
  assert.deepStrictEqual(types, ['wallet_stale']);
});

test('wallet error flags wallet_stale', () => assert.deepStrictEqual(run(firm({ wallet: { error: 'rate limited' } })), ['wallet_stale']));

test('payout_drop and hot_balance_low', () => {
  assert.ok(run(firm({ totals: { paidOut: { '24h': 1000, '7d': 70000 } } })).includes('payout_drop'));
  assert.ok(!run(firm({ totals: { paidOut: { '24h': 0, '7d': 65 }, payoutCount: { '30d': 7 } } })).includes('payout_drop'), 'a day without payouts is normal for a firm that pays weekly');
  assert.ok(run(firm({ totals: { reserves: 15000 } })).includes('hot_balance_low'));
  assert.ok(!run(firm({ totals: { reserves: 0 }, wallet: { balances: null } })).includes('hot_balance_low'), 'no balance data is not $0');
});

test('reconciliation_mismatch is high severity and sorted first', () => {
  const a = detect({ firms: { X: firm({ totals: { reserves: 1 }, checks: { selfReport: { ok: false, ours: 1, reported: 2, diffPct: -50, from: 'a', to: 'b' } } }) } }, NOW);
  assert.strictEqual(a[0].type, 'reconciliation_mismatch');
  assert.strictEqual(a[0].severity, 'high');
});

test('hidden firms and show:false wallets are skipped', () => {
  assert.deepStrictEqual(run(firm({ totals: { reserves: 1 } }), new Set(['X'])), []);
  assert.deepStrictEqual(run(firm({ totals: { reserves: 1 }, wallet: { show: false } })), []);
});

test('report renders all clear and escapes pipes', () => {
  assert.match(report([], 'x'), /All clear/);
  assert.match(report([{ firm: 'X', type: 't', severity: 'high', message: 'a|b' }]), /a\\\|b/);
});

test('feed_stale flags old, undated and unreadable snapshots only', () => {
  const at = (h) => (f) => ({ [FEEDS[f]]: iso(NOW - h * H) });
  assert.deepStrictEqual(detectStaleFeeds(at(30), NOW), []);
  assert.strictEqual(detectStaleFeeds(at(49), NOW).length, Object.keys(FEEDS).length);
  const mixed = detectStaleFeeds((f) => {
    if (f === 'dune.json') throw new Error('bad JSON');
    return f === 'vault.json' ? {} : at(1)(f);
  }, NOW);
  assert.deepStrictEqual(mixed.map((a) => a.message), ['dune.json: unreadable: bad JSON', 'vault.json: no valid "asOf"']);
});

test('every feed in FEEDS has its date field in the committed snapshot', () => {
  for (const [f, field] of Object.entries(FEEDS)) assert.ok(Number.isFinite(Date.parse(require(`./${f}`)[field])), f);
});
