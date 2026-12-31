'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  checkAll, contentChecks, duplicateRecent, fetchFailed, hiddenNames, DAILY_FEEDS,
  loadResults, loadPrevious, runChecks
} = require('./feed-checks.js');

const NOW = Date.parse('2026-12-31T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const H = 3600e3;
const clone = (v) => JSON.parse(JSON.stringify(v));

const stamp = (file, data, at) => {
  if (file === 'vault.json') data.asOf = at;
  else if (file === 'payouts.json') data.generatedAt = at;
  else data.updatedAt = at;
  if (file === 'balance.json' && data.treasury) data.treasury.updatedAt = at;
  if (file === 'payouts.json') {
    for (const firm of Object.values(data.firms || {})) {
      for (const w of firm.wallets || []) w.lastSuccessAt = at;
    }
  }
  return data;
};

const fresh = (over = {}) => {
  const files = {};
  for (const file of [...DAILY_FEEDS, 'carrot.json', 'payouts.json']) {
    files[file] = stamp(file, clone(require(`./${file}`)), iso(NOW - 6 * H));
  }
  return { ...files, ...over };
};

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
      exitCode: 0,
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
    'buyback.json': { ...fresh()['buyback.json'], updatedAt: '2026-12-01T00:00:00.000Z' },
    'propr.json': { ...fresh()['propr.json'], updatedAt: '2026-12-26T15:43:22.148Z' }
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
    'dune.json': { ...fresh()['dune.json'], updatedAt: '2026-12-01T00:00:00.000Z' }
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
    'carrot.json': { ...previous['carrot.json'], listed: { ...previous['carrot.json'].listed, payoutUsd: 1, count: 1 } },
    'payouts.json': {
      ...previous['payouts.json'],
      firms: {
        ...previous['payouts.json'].firms,
        Hypernova: {
          ...previous['payouts.json'].firms.Hypernova,
          totals: {
            ...previous['payouts.json'].firms.Hypernova.totals,
            paidOut: { ...previous['payouts.json'].firms.Hypernova.totals.paidOut, '24h': 9e12 }
          }
        }
      }
    }
  });
  const out = run({ files, previous, hidden: hiddenNames(require('./firms.json')) });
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
  const previous = fresh();
  const files = fresh();
  const firm = Object.keys(files['payouts.json'].firms).find((name) =>
    files['payouts.json'].firms[name].wallets?.some((w) => w.show !== false));
  files['payouts.json'] = clone(files['payouts.json']);
  files['payouts.json'].firms[firm].wallets = files['payouts.json'].firms[firm].wallets.map((w) =>
    w.show === false ? w : { ...w, error: 'rpc down' });
  const out = run({ files, previous, hidden: hiddenNames(require('./firms.json')) });
  assert.equal(out.status.feeds['payouts.json'].ok, false);
  assert.equal(out.dailyFailed, false);
  assert.equal(out.anyFailed, true);
  assert.deepEqual(out.restores, []);
});

test('lifetime drop, window order, pass rate and duplicates are detected on fixtures', () => {
  const buyback = fresh()['buyback.json'];
  assert.ok(contentChecks('buyback.json', { ...buyback, buybackValueUsd: buyback.buybackValueUsd - 10 }, buyback).failed.includes('lifetimeDrop'));
  assert.equal(contentChecks('buyback.json', buyback, buyback).failed.length, 0);
  const foxify = fresh()['foxify.json'];
  assert.ok(contentChecks('foxify.json', {
    ...foxify,
    month: { ...foxify.month, volumeUsd: foxify.lifetime.volumeUsd + 1 }
  }, null).failed.length > 0);
  const dune = fresh()['dune.json'];
  assert.ok(contentChecks('dune.json', { ...dune, passRatePct: 140 }, null).failed.includes('passRate'));
  const vanta = fresh()['vanta.json'];
  assert.ok(contentChecks('vanta.json', {
    ...vanta,
    onchain: { ...vanta.onchain, '7d': { ...vanta.onchain['7d'], usd: vanta.onchain['30d'].usd + 1 } }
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

test('malformed daily feeds fail content checks', () => {
  const base = fresh();
  const fails = (file, data) => {
    const result = contentChecks(file, data, base[file]);
    assert.ok(result.failed.length > 0, `${file} should fail: ${JSON.stringify(data)}`);
  };
  fails('vault.json', {});
  fails('vault.json', { ...base['vault.json'], accountValueUsd: -1 });
  fails('hypernova.json', { ...base['hypernova.json'], days: [] });
  fails('propr.json', { ...base['propr.json'], days: [] });
  fails('balance.json', { ...base['balance.json'], positions: [] });
  const noTreasury = { ...base['balance.json'] };
  delete noTreasury.treasury;
  fails('balance.json', noTreasury);
  fails('buyback.json', { ...base['buyback.json'], buybackValueUsd: String(base['buyback.json'].buybackValueUsd) });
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

test('a lastSuccessAt more than 10 minutes ahead of now fails', () => {
  const files = fresh();
  const status = priorStatus(files, iso(NOW + 11 * 60e3));
  const out = run({ files, status });
  assert.equal(out.status.feeds['vault.json'].ok, false);
  assert.ok(out.status.feeds['vault.json'].failedChecks.includes('clockSkew'));
  const ok = run({ files, status: priorStatus(files, iso(NOW + 9 * 60e3)) });
  assert.equal(ok.status.feeds['vault.json'].failedChecks.includes('clockSkew'), false);
});

test('runFeed warnings count as a fetch failure even when the exit code is 0', () => {
  assert.equal(fetchFailed({ exitCode: 0, stderr: '::warning::dune.js: fetch failed (timed out). Keeping the existing dune.json.\n' }), true);
  assert.equal(fetchFailed({ exitCode: 1, stderr: 'balance.js failed: no key' }), true);
  assert.equal(fetchFailed({ exitCode: 0, stderr: '::warning::treasury not updated: timeout\n' }), false);
  assert.equal(fetchFailed({ exitCode: 0, stderr: '' }), false);
});

test('a missing feed-results folder is a fetch failure only when ci is set', () => {
  const missing = path.join(os.tmpdir(), `feed-results-missing-${process.pid}`);
  assert.equal(fs.existsSync(missing), false);
  assert.deepEqual(loadResults(missing, { ci: false }), { results: {}, resultsRequired: false });
  assert.deepEqual(loadResults(missing, { ci: true }), { results: {}, resultsRequired: true });
  const files = fresh();
  const out = checkAll({
    now: NOW,
    files,
    previous: files,
    state: state(),
    previousState: state(),
    status: priorStatus(files),
    results: {},
    resultsRequired: true,
    hidden: new Set()
  });
  for (const file of DAILY_FEEDS) {
    assert.equal(out.status.feeds[file].ok, false, file);
    assert.ok(out.status.feeds[file].failedChecks.includes('fetch'), file);
  }
});

test('report mode loads the previous snapshot from HEAD', () => {
  const head = JSON.parse(execFileSync('git', ['show', 'HEAD:buyback.json'], { encoding: 'utf8' }));
  assert.deepEqual(loadPrevious('buyback.json'), head);
  assert.equal(loadPrevious('no-such-feed.json'), null);

  const file = path.join(__dirname, 'buyback.json');
  const original = fs.readFileSync(file, 'utf8');
  try {
    const dropped = JSON.parse(original);
    dropped.buybackValueUsd = Math.max(0, dropped.buybackValueUsd - 10);
    fs.writeFileSync(file, JSON.stringify(dropped, null, 2) + '\n');
    const outcome = runChecks({ now: NOW, write: false, restore: false, report: true });
    assert.equal(outcome.status.feeds['buyback.json'].ok, false);
    assert.ok(outcome.status.feeds['buyback.json'].failedChecks.includes('lifetimeDrop'));
  } finally {
    fs.writeFileSync(file, original);
  }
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
