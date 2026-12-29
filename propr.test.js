'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { select, isValidPropr, WINDOW_DAYS } = require('./propr');

const now = new Date('2026-12-29T15:00:00Z');
const day = (i) => new Date(now.getTime() - i * 864e5).toISOString().slice(0, 10);
const payout = (daysAgo, over = {}) => ({ payoutId: `p${daysAgo}`, status: 'processed', processedAt: `${day(daysAgo)}T10:00:00Z`, amount: '100', user: { profile: { username: 'a' } }, ...over });
const funded = { totalFundedTraders: 40, history: Array.from({ length: WINDOW_DAYS + 5 }, (_, i) => ({ date: day(i), totalFundedTraders: 40 - i })) };
const raw = (payouts, over = {}) => ({ payouts, total: payouts.length, funded, now, ...over });

test('covers the last 30 complete UTC days, without today', () => {
  const out = select(raw([payout(0), payout(1), payout(30), payout(31)]));
  assert.equal(out.days.length, WINDOW_DAYS);
  assert.equal(out.days[0].date, '2026-11-29');
  assert.equal(out.days.at(-1).date, '2026-12-28');
  assert.equal(out.days.reduce((s, d) => s + d.payoutCount, 0), 2);
  assert.equal(out.lifetime.payoutCount, 4);
  assert.ok(isValidPropr(out));
});

test('counts the trader share of processed payouts only', () => {
  const out = select(raw([payout(1), payout(2, { userAmount: '70', user: { profile: { username: 'b' } } }), payout(3, { status: 'pending' })]));
  assert.equal(out.lifetime.payoutsUsd, 150);
  assert.equal(out.lifetime.payoutCount, 2);
  assert.equal(out.uniqueTraders, 2);
});

test('refuses incomplete data', () => {
  assert.throws(() => select(raw([payout(1)], { total: 10 })), /incomplete/);
  assert.throws(() => select(raw([payout(1)], { funded: {} })), /funded-traders history is missing/);
  assert.throws(() => select(raw([payout(1)], { funded: { ...funded, history: funded.history.slice(3) } })), /missing from funded-traders/);
});
