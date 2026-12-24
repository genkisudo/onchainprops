import test from 'node:test';
import assert from 'node:assert/strict';
import { readNumber } from '../src/scripts/ev-input.js';
import { estimatePassRate } from '../src/scripts/ev-solver.js';

test('dollar amounts accept thousands separators', () => {
  const cases = { 500: 500, '1,000': 1000, '10,000': 10000, '1,000,000': 1e6, '1,234.50': 1234.5, '1.234,50': 1234.5, '1.000.000': 1e6, '49,99': 49.99, '49.99': 49.99, '1,5': 1.5, '500,': 500 };
  for (const [typed, value] of Object.entries(cases)) assert.equal(readNumber(typed, true), value, typed);
});

test('percentages and ratios keep the comma as a decimal point', () => {
  assert.equal(readNumber('1,5'), 1.5);
  assert.equal(readNumber('1,375'), 1.375);
  assert.equal(readNumber('40'), 40);
  for (const empty of ['', ' ', '.', '1.2.3']) assert.equal(readNumber(empty), null, `"${empty}"`);
});

test('pass rate matches the closed form for even bets (gambler\'s ruin)', () => {
  const ruin = (p, lose, win) => (p === 0.5 ? lose / (lose + win) : (1 - ((1 - p) / p) ** lose) / (1 - ((1 - p) / p) ** (lose + win)));
  // risk 10% of a 10% drawdown = 10 losses to fail, 8 wins to reach 8%
  for (const win of [45, 50, 55, 60]) {
    const e = estimatePassRate(win, 1, 10, 8, 10, 'static');
    assert.ok(!e.approx && Math.abs(e.prob - ruin(win / 100, 10, 8)) < 1e-9, `${win}%: ${e.prob}`);
  }
});

test('a trailing drawdown is harder to pass than a static one', () => {
  for (const [win, rr, risk, target, dd] of [[40, 1.5, 50, 6, 4], [50, 1, 10, 8, 10], [35, 2, 25, 10, 5]]) {
    const [s, t] = ['static', 'trailing'].map((k) => estimatePassRate(win, rr, risk, target, dd, k).prob);
    assert.ok(t > 0 && t < s && s < 1, `static ${s}, trailing ${t}`);
  }
});

test('pass rate edge cases', () => {
  assert.equal(estimatePassRate(0, 1, 10, 8, 10, 'static').prob, 0);
  assert.equal(estimatePassRate(100, 1, 10, 8, 10, 'static').prob, 1);
  assert.equal(estimatePassRate(50, null, 10, 8, 10, 'static').prob, null);
  assert.equal(estimatePassRate(50, 1, 0, 8, 10, 'static').prob, null);
});
