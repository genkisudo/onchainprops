import test from 'node:test';
import assert from 'node:assert/strict';
import { readView, writeView, CLEAN } from '../src/scripts/table-url.js';

const offered = { cats: ['all', 'onchain', 'offchain', 'prediction'], flags: ['tracked', 'instant', '100k'], sorts: ['order', 'split', 'price', 'name'] };
const read = (s) => readView(s, offered);

test('a table view survives the trip through the address', () => {
  const view = { cat: 'onchain', flags: ['tracked', '100k'], sort: 'price', q: 'o2 turbo & co' };
  assert.deepEqual(read(writeView('', view)), view);
  assert.equal(writeView('', { ...view, q: '' }), '?type=onchain&filter=tracked,100k&sort=price');
});

test('the default view leaves no parameters, and other parameters stay', () => {
  assert.equal(writeView('?type=onchain&sort=price&filter=instant&q=x', CLEAN), '');
  assert.equal(writeView('?utm_source=x&sort=price', CLEAN), '?utm_source=x');
});

test('links with the old name of the payouts filter still work', () => {
  assert.deepEqual(read('?filter=verified'), { ...CLEAN, flags: ['tracked'] });
  assert.deepEqual(read('?filter=verified,tracked,instant'), { ...CLEAN, flags: ['tracked', 'instant'] });
});

test('unknown and repeated values are ignored', () => {
  assert.deepEqual(read(''), CLEAN);
  assert.deepEqual(read('?type=nope&filter=bad,instant,instant,&sort=%3Cb%3E'), { ...CLEAN, flags: ['instant'] });
});
