'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  checkAll, contentChecks, duplicateRecent, fetchFailed, hiddenNames, DAILY_FEEDS
} = require('./feed-checks.js');

const NOW = Date.parse('2026-12-31T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const H = 3600e3;

const fresh = (over = {}) => ({
  'balance.json': {
    updatedAt: iso(NOW - 6 * H),
    positions: [{}, {}],
    treasury: { updatedAt: iso(NOW - 6 * H) }
  },
  'buyback.json': { updatedAt: iso(NOW - 20 * H), buybackValueUsd: 100 },
  'dune.json': { updatedAt: iso(NOW - 10 * H), evalAccounts: 100, passedEvals: 20, passRatePct: 20 },
  'foxify.json': {
    updatedAt: iso(NOW - 6 * H),
    month: { volumeUsd: 10, feesUsd: 1, trades: 2, journeys: 1 },
    lifetime: { volumeUsd: 100, feesUsd: 10, trades: 20, journeys: 5 }
  },
  'hypernova.json': {
    updatedAt: iso(NOW - 12 * H),
    days: Array.from({ length: 30 }, () => ({})),
    lifetime: { payoutsUsd: 50 },
    passRatePct: 21
  },
  'propr.json': {
    updatedAt: iso(NOW - 6 * H),
    days: Array.from({ length: 30 }, () => ({})),
    lifetime: { payoutsUsd: 80, payoutCount: 9 }
  },
  'vanta.json': {
    updatedAt: iso(NOW - 6 * H),
    onchain: { '7d': { usd: 10, count: 1 }, '30d': { usd: 20, count: 2 }, lifetime: { usd: 30, count: 3 } },
    allRails: { usd: 40, count: 4 }
  },
  'vault.json': { asOf: iso(NOW - 6 * H), accountValueUsd: 1 },
  'carrot.json': {
    updatedAt: iso(NOW - 6 * H),
    days: Array.from({ length: 30 }, () => ({})),
    listed: { payoutUsd: 10, count: 2 }
  },
  'payouts.json': {
    generatedAt: iso(NOW - 6 * H),
    firms: {
      Acme: {
        totals: { paidOut: { '24h': 1, '7d': 7, '30d': 30, lifetime: 100 }, payoutCount: { lifetime: 10 } },
        wallets: [{ chain: 'arbitrum', address: '0x' + 'a'.repeat(40), role: 'payout', lastSuccessAt: iso(NOW - 2 * H), error: null }]
      }
    }
  },
  ...over
});

const state = (recent = [{ id: '0xabc:1:0xfrom:0xto:1' }]) => ({
  wallets: { 'arbitrum:0x1': { recent } }
});

const priorStatus = (files, lastSuccessAt) => ({
  updatedAt: iso(NOW - H),
  feeds: Object.fromEntries(Object.keys(files).filter((f) => f.endsWith('.json') && f !== 'payouts-state.json').map((file) => [file, {
    lastSuccessAt: lastSuccessAt ?? iso(NOW - 6 * H),
    lastAttemptAt: iso(NOW - 6 * H),
    ok: true,
    failedChecks: []
  }]))
});

const run = (over = {}) => {
  const files = over.files ?? fresh();
  return checkAll({
    now: NOW,
    files,
    previous: over.previous ?? files,
    state: over.state ?? state(),
    previousState: over.previousState ?? state(),
    status: over.status === undefined ? priorStatus(files) : over.status,
    results: over.results ?? {},
    resultsRequired: over.resultsRequired ?? false,
    hidden: over.hidden ?? new Set()
  });
};

test('healthy fixtures pass every check at a fixed now', () => {
  const out = run();
  assert.equal(out.dailyFailed, false);
  assert.equal(out.anyFailed, false);
  assert.deepEqual(out.restores, []);
  for (const file of DAILY_FEEDS) assert.equal(out.status.feeds[file].ok, true, file);
});

test('a fetch failure keeps lastSuccessAt and marks the daily feed failed', () => {
  const files = fresh();
  const out = run({
    files,
    resultsRequired: true,
    results: Object.fromEntries(DAILY_FEEDS.map((file) => [file, {
      exitCode: file === 'propr.json' ? 0 : 0,
      attemptedAt: iso(NOW),
      stderr: file === 'propr.json'
        ? '::warning::propr.js: fetch failed (HTTP 404 from www.propr.xyz/gateway/v1/stats/payouts). Keeping the existing propr.json.\n'
        : ''
    }]))
  });
  assert.equal(out.status.feeds['propr.json'].ok, false);
  assert.ok(out.status.feeds['propr.json'].failedChecks.includes('fetch'));
  assert.equal(out.status.feeds['propr.json'].lastSuccessAt, iso(NOW - 6 * H));
  assert.equal(out.status.feeds['buyback.json'].ok, true);
  assert.equal(out.status.feeds['buyback.json'].lastSuccessAt, iso(NOW));
  assert.equal(out.dailyFailed, true);
  assert.deepEqual(out.restores, []);
});

test('bootstrap with no prior status uses now after a successful fetch, and the file date after a failure', () => {
  const files = fresh({
    'buyback.json': { updatedAt: '2026-12-01T00:00:00.000Z', buybackValueUsd: 100 },
    'propr.json': {
      updatedAt: '2026-12-26T15:43:22.148Z',
      days: Array.from({ length: 30 }, () => ({})),
      lifetime: { payoutsUsd: 80, payoutCount: 9 }
    }
  });
  const results = Object.fromEntries(DAILY_FEEDS.map((file) => [file, {
    exitCode: 0,
    attemptedAt: iso(NOW),
    stderr: file === 'propr.json'
      ? '::warning::propr.js: fetch failed (HTTP 404). Keeping the existing propr.json.\n'
      : ''
  }]));
  const out = run({ files, status: null, results, resultsRequired: true });
  assert.equal(out.status.feeds['buyback.json'].lastSuccessAt, iso(NOW));
  assert.equal(out.status.feeds['buyback.json'].ok, true);
  assert.equal(out.status.feeds['propr.json'].lastSuccessAt, '2026-12-26T15:43:22.148Z');
  assert.ok(out.status.feeds['propr.json'].failedChecks.includes('fetch'));
  assert.ok(out.status.feeds['propr.json'].failedChecks.includes('stale'));
});

test('a successful fetch does not seed lastSuccessAt from a source date', () => {
  const files = fresh({
    'dune.json': { updatedAt: '2026-12-01T00:00:00.000Z', evalAccounts: 100, passedEvals: 20, passRatePct: 20 }
  });
  const results = Object.fromEntries(DAILY_FEEDS.map((file) => [file, { exitCode: 0, attemptedAt: iso(NOW), stderr: '' }]));
  const out = run({ files, status: null, results, resultsRequired: true });
  assert.equal(out.status.feeds['dune.json'].lastSuccessAt, iso(NOW));
  assert.equal(out.status.feeds['dune.json'].ok, true);
});

test('content failures restore only the daily feed, never payouts or carrot', () => {
  const previous = fresh();
  const files = fresh({
    'hypernova.json': { ...previous['hypernova.json'], passRatePct: 140 },
    'carrot.json': { ...previous['carrot.json'], listed: { payoutUsd: 1, count: 1 } },
    'payouts.json': {
      ...previous['payouts.json'],
      firms: {
        Acme: {
          ...previous['payouts.json'].firms.Acme,
          totals: { paidOut: { '24h': 9, '7d': 7, '30d': 30, lifetime: 100 }, payoutCount: { lifetime: 10 } }
        }
      }
    }
  });
  const out = run({ files, previous });
  assert.deepEqual(out.restores, ['hypernova.json']);
  assert.equal(out.status.feeds['hypernova.json'].ok, false);
  assert.ok(out.status.feeds['hypernova.json'].failedChecks.includes('passRate'));
  assert.equal(out.status.feeds['carrot.json'].ok, false);
  assert.equal(out.status.feeds['carrot.json'].reportOnly, true);
  assert.equal(out.status.feeds['payouts.json'].ok, false);
  assert.equal(out.status.feeds['payouts.json'].reportOnly, true);
  assert.equal(out.dailyFailed, true);
});

test('payout and carrot failures are report-only and do not fail the daily job', () => {
  const files = fresh();
  files['payouts.json'] = {
    ...files['payouts.json'],
    firms: {
      Acme: {
        ...files['payouts.json'].firms.Acme,
        wallets: [{ ...files['payouts.json'].firms.Acme.wallets[0], error: 'rpc down' }]
      }
    }
  };
  const out = run({ files, previous: fresh() });
  assert.equal(out.status.feeds['payouts.json'].ok, false);
  assert.equal(out.dailyFailed, false);
  assert.equal(out.anyFailed, true);
  assert.deepEqual(out.restores, []);
});

test('lifetime drop, window order, pass rate and duplicates are detected on fixtures', () => {
  assert.ok(contentChecks('buyback.json', { buybackValueUsd: 90 }, { buybackValueUsd: 100 }).failed.includes('lifetimeDrop'));
  assert.equal(contentChecks('buyback.json', { buybackValueUsd: 100 }, { buybackValueUsd: 100 }).failed.length, 0);
  assert.ok(contentChecks('foxify.json', {
    month: { volumeUsd: 11, feesUsd: 1, trades: 2, journeys: 1 },
    lifetime: { volumeUsd: 10, feesUsd: 10, trades: 20, journeys: 5 }
  }, null).failed.includes('windowOrder'));
  assert.ok(contentChecks('dune.json', { passRatePct: 20, evalAccounts: 10, passedEvals: 11 }, null).failed.includes('passRate'));
  assert.ok(contentChecks('vanta.json', {
    onchain: { '7d': { usd: 9, count: 1 }, '30d': { usd: 8, count: 1 }, lifetime: { usd: 10, count: 2 } },
    allRails: { usd: 10, count: 2 }
  }, null).failed.includes('windowOrder'));
  assert.equal(duplicateRecent([{ id: 'a' }, { id: 'a' }]), 'duplicate id a');
  assert.match(
    duplicateRecent([
      { id: '0xabc:5:0xfrom:0xto:1' },
      { id: '0xabc::0xfrom:0xto:1' }
    ]),
    /same transfer stored twice/
  );
  assert.equal(duplicateRecent([{ id: '0xabc:5:0xfrom:0xto:1' }, { id: '0xabc:6:0xfrom:0xto:1' }]), null);
});

test('stale uses lastSuccessAt against the given now, not the wall clock', () => {
  const files = fresh();
  const status = priorStatus(files, iso(NOW - 49 * H));
  const out = run({ files, status });
  assert.equal(out.status.feeds['vault.json'].ok, false);
  assert.ok(out.status.feeds['vault.json'].failedChecks.includes('stale'));
  const later = checkAll({
    now: NOW - 10 * H,
    files,
    previous: files,
    state: state(),
    previousState: state(),
    status,
    results: {},
    resultsRequired: false,
    hidden: new Set()
  });
  assert.equal(later.status.feeds['vault.json'].ok, true);
});

test('runFeed warnings count as a fetch failure even when the exit code is 0', () => {
  assert.equal(fetchFailed({ exitCode: 0, stderr: '::warning::dune.js: fetch failed (timed out). Keeping the existing dune.json.\n' }), true);
  assert.equal(fetchFailed({ exitCode: 1, stderr: 'balance.js failed: no key' }), true);
  assert.equal(fetchFailed({ exitCode: 0, stderr: '::warning::treasury not updated: timeout\n' }), false);
  assert.equal(fetchFailed({ exitCode: 0, stderr: '' }), false);
});

test('committed snapshots pass content invariants and are not checked for staleness', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
  const hidden = hiddenNames(read('firms.json'));
  const files = [
    'balance.json', 'buyback.json', 'dune.json', 'foxify.json',
    'hypernova.json', 'propr.json', 'vanta.json', 'vault.json',
    'carrot.json', 'payouts.json'
  ];
  for (const file of files) {
    const data = read(file);
    const extra = file === 'payouts.json' ? { state: read('payouts-state.json'), hidden } : {};
    const result = contentChecks(file, data, data, extra);
    assert.deepEqual(result.failed, [], `${file}: ${result.errors.join('; ')}`);
  }
});
