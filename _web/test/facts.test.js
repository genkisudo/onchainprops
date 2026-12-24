import test from 'node:test';
import assert from 'node:assert/strict';
import { baseSplit, factProblems, factTags, tracking } from '../src/facts.js';

const firm = { name: 'Acme', split: '80% (90% add-on)', maxAccount: '$200,000', price100k: 'From $400', profitTarget: '9-10%', dailyDrawdown: '3-4%', maxDrawdown: '3-7%', payoutSpeed: '~5s', rulesOnchain: 'No' };
const page = () => ({
  title: 'Acme review', desc: '', lead: 'Keep 80%, or 90% with the add\u2011on.',
  paid: { stats: [['Rules onchain', 'No']] },
  terms: [{ v: '80%', t: 'profit split' }, { v: '$200K', t: 'max account' }, { v: '~5 sec', t: 'payout time' }],
  sections: [['rules', 'Rules', [{ html: 'A $100K account costs <strong>$400</strong>.' },
    { head: ['Tier', 'Profit target', 'Daily loss', 'Max drawdown'], rows: [['Tight', '9%', '3%', '3% static'], ['Medium', '5%, then 10%', '4%', '7% static']] }]]],
});

test('a review that agrees with firms.json has no problems', () => assert.deepEqual(factProblems(firm, page()), []));

test('each changed term is reported', () => {
  for (const [field, value] of Object.entries({ split: '85%', maxAccount: '$300,000', price100k: 'From $450', profitTarget: '8-10%', dailyDrawdown: '3-5%', maxDrawdown: '3-6%', payoutSpeed: '~6s', rulesOnchain: 'Yes' })) {
    const found = factProblems({ ...firm, [field]: value }, page());
    assert.ok(found.length && found.every((p) => p.startsWith(`Acme: ${field} is`)), `${field}: ${found}`);
  }
});

test('tables with plans in columns are read too', () => {
  const p = page();
  p.sections[0][2].push({ table: { head: ['', 'Standard', 'Elite'], rows: [['Daily loss', '3%', '6%']] } });
  assert.match(factProblems(firm, p).join(), /the table says 6% for Elite/);
});

test('cards and tags are built from firms.json', () => {
  assert.deepEqual(['80% (90% add-on)', 'Up to 95%', 'Fixed payout'].map(baseSplit), ['80%', 'Up to 95%', 'Fixed payout']);
  assert.deepEqual(['Yes', 'Work in progress', 'No'].map((payoutsVerified) => tracking({ payoutsVerified })), ['Live', 'In progress', 'None yet']);
  assert.deepEqual(factTags(['70% split', 'Max $1,000 total', 'Fixed payout up to $6K', 'Fuel'], firm), ['80% split (90% add\u2011on)', 'Max $200,000 total', 'Fixed payout up to $6K', 'Fuel']);
});
