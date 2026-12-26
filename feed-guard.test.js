'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { editedFeeds, FEEDS } = require('./feed-guard.js');

test('edited and deleted data files are reported, new ones and other files are not', () => {
  assert.deepEqual(editedFeeds('M\tpayouts.json\nD\tvault.json\nA\tvanta.json\nM\tfirms.json\nM\tposts/payouts.json\n'), ['payouts.json', 'vault.json']);
  assert.deepEqual(editedFeeds(''), []);
});

test('every data file the scheduled jobs commit is on the list', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '.github/workflows', f), 'utf8');
  const feeds = ['refresh.yml', 'onchain-refresh.yml'].flatMap((f) => /FEEDS="([^"]+)"/.exec(read(f))[1].split(' '));
  assert.deepEqual([...new Set(feeds)].sort(), [...FEEDS].sort());
});
