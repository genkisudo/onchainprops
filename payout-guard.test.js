'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reasonsToHold } = require('./payout-guard.js');

const data = (at, over = {}) => ({ generatedAt: at, firms: { Acme: {
  wallets: [{ role: 'payout' }],
  totals: { paidOut: { '30d': 300000, lifetime: 1e6, ...over.paid }, payoutCount: { '30d': 400, lifetime: 1500, ...over.count } },
} } });
const before = data('2026-12-24T00:00:00Z');
const later = (over, at = '2026-12-24T06:00:00Z') => reasonsToHold(before, data(at, over));

test('an ordinary refresh is published', () => {
  assert.deepEqual(later({ paid: { '30d': 298000, lifetime: 1.02e6 }, count: { lifetime: 1510 } }), []);
  assert.deepEqual(later({ paid: { lifetime: 1.09e6 }, count: { lifetime: 1600 } }, '2027-01-01T00:00:00Z'), []);
});

test('totals that fall, jump or are missing are held', () => {
  assert.match(later({ paid: { lifetime: 9e5 } }).join(), /lifetime payouts fell/);
  assert.match(later({ count: { lifetime: 1400 } }).join(), /number of payouts fell/);
  assert.match(later({ paid: { lifetime: 1.06e6 } }).join(), /\$60,000 in new payouts/);
  assert.match(later({ paid: { '30d': 2e5 } }).join(), /30-day total fell/);
  assert.match(later({ paid: { lifetime: NaN } }).join(), /not a number/);
});

test('a firm that appears or disappears is held, unless it is hidden', () => {
  const none = { generatedAt: '2026-12-24T06:00:00Z', firms: {} };
  assert.match(reasonsToHold(before, none).join(), /is gone/);
  assert.match(reasonsToHold({ ...none, generatedAt: '2026-12-23T00:00:00Z' }, before).join(), /first time/);
  assert.deepEqual(reasonsToHold(before, none, new Set(['Acme'])), []);
});

test('data older than the published data is held', () => assert.equal(later({}, '2026-12-23T00:00:00Z').length, 1));
