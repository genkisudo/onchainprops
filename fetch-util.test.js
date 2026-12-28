'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, runFeed } = require('./fetch-util');

const respond = (t, ...statuses) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    const status = statuses[Math.min(mock.mock.callCount(), statuses.length - 1)];
    return new Response('{"a":1}', { status });
  });
  return mock;
};

test('a missing address is named without its query, and is not tried again', async (t) => {
  const mock = respond(t, 404);
  await assert.rejects(fetchJson('https://api.example.com/v1/stats?key=secret'), (e) => {
    assert.equal(e.message, 'HTTP 404 from api.example.com/v1/stats');
    return true;
  });
  assert.equal(mock.mock.callCount(), 1);
});

test('a server error is tried again', async (t) => {
  const mock = respond(t, 500, 200);
  assert.deepEqual(await fetchJson('https://api.example.com/v1/stats', { baseDelayMs: 1 }), { a: 1 });
  assert.equal(mock.mock.callCount(), 2);
});

test('a failed feed warns on the run page and keeps the last good file', async (t) => {
  const lines = [];
  t.mock.method(console, 'error', (line) => lines.push(line));
  const write = t.mock.method(fs, 'writeFileSync', () => {});
  const feed = { name: 'x.js', outFile: 'x.json', summary: () => '' };
  await runFeed({ ...feed, load: async () => { throw new Error('HTTP 404 from api.example.com/v1'); }, select: (r) => r });
  await runFeed({ ...feed, load: async () => ({}), select: () => { throw new Error('payouts is empty'); } });
  assert.deepEqual(lines, [
    '::warning::x.js: fetch failed (HTTP 404 from api.example.com/v1). Keeping the existing x.json.',
    '::warning::x.js: unexpected response (payouts is empty). Keeping the existing x.json.'
  ]);
  assert.equal(write.mock.callCount(), 0);
  assert.equal(fs.existsSync(path.join(__dirname, 'x.json')), false);
});
