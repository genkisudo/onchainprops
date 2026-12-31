#!/usr/bin/env node
/**
 * Daily-feed checks for refresh.yml.
 *
 *   node feed-checks.js                 write feed-status.json and restore a daily feed that failed a content check
 *   node feed-checks.js --report        print the check table for the files in this folder (read-only)
 *   node feed-checks.js --summary       print the Markdown table from feed-status.json
 *   node feed-checks.js --daily-failed  exit 1 when a daily feed is not ok
 *   node feed-checks.js --record <feed.json> -- <cmd> [args...]
 *                                       run one fetch, save exit code and stderr, always exit 0
 *
 * `now` is a parameter of checkAll so tests can freeze the clock. Payouts and carrot
 * are report-only in phase 1: they never restore a file and never fail the daily job.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { isValidBalance } = require('./balance');
const { isValidBuyback } = require('./buyback');
const { isValidDune } = require('./dune');
const { isValidFoxify } = require('./foxify');
const { isValidHypernova } = require('./hypernova');
const { isValidPropr } = require('./propr');
const { isValidVanta } = require('./vanta');
const { isValidVault } = require('./vault');

const ROOT = __dirname;
const STATUS_FILE = 'feed-status.json';
const H = 3600e3;
const FEED_STALE_H = 48;
const WALLET_STALE_H = 36;
const WINDOW_TOL = 0.01;

const DAILY_FEEDS = [
  'balance.json', 'buyback.json', 'dune.json', 'foxify.json',
  'hypernova.json', 'propr.json', 'vanta.json', 'vault.json'
];
const REPORT_FEEDS = ['payouts.json', 'carrot.json'];
const ALL_FEEDS = [...DAILY_FEEDS, ...REPORT_FEEDS];
const CONTENT_CHECKS = new Set(['duplicates', 'lifetimeDrop', 'windowOrder', 'passRate', 'unreadable', 'invalid']);
const CLOCK_SKEW_MS = 10 * 60e3;
const VALIDATORS = {
  'balance.json': isValidBalance,
  'buyback.json': isValidBuyback,
  'dune.json': isValidDune,
  'foxify.json': isValidFoxify,
  'hypernova.json': isValidHypernova,
  'propr.json': isValidPropr,
  'vanta.json': isValidVanta,
  'vault.json': isValidVault
};

const FILE_DATE = {
  'balance.json': 'updatedAt',
  'buyback.json': 'updatedAt',
  'dune.json': 'updatedAt',
  'foxify.json': 'updatedAt',
  'hypernova.json': 'updatedAt',
  'propr.json': 'updatedAt',
  'vanta.json': 'updatedAt',
  'vault.json': 'asOf',
  'carrot.json': 'updatedAt',
  'payouts.json': 'generatedAt'
};

const iso = (ms) => new Date(ms).toISOString();
const parseTime = (v) => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

const resultsDir = () => process.env.FEED_RESULTS
  || (process.env.RUNNER_TEMP ? path.join(process.env.RUNNER_TEMP, 'feed-results') : '');

const readJson = (file, dir = ROOT) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));

const tryReadJson = (file, dir = ROOT) => {
  try { return readJson(file, dir); }
  catch { return null; }
};

const fileDate = (file, data) => {
  if (!data || typeof data !== 'object') return null;
  const field = FILE_DATE[file];
  return field ? data[field] ?? null : null;
};

const rowCount = (file, data, state) => {
  if (!data) return null;
  if (file === 'hypernova.json' || file === 'propr.json' || file === 'carrot.json') {
    return Array.isArray(data.days) ? data.days.length : null;
  }
  if (file === 'payouts.json') {
    const wallets = state?.wallets && typeof state.wallets === 'object' ? Object.values(state.wallets) : [];
    return wallets.reduce((n, w) => n + (Array.isArray(w?.recent) ? w.recent.length : 0), 0);
  }
  if (file === 'vanta.json') return data.onchain?.lifetime?.count ?? null;
  if (file === 'balance.json') return Array.isArray(data.positions) ? data.positions.length : null;
  return 1;
};

/** Same id split as payouts.js: one transfer can arrive with or without a log index. */
const etherscanId = (id) => {
  const m = /^([^:]+):(\d*):([^:]+:[^:]+:\d+)(?:#(\d+))?$/.exec(id);
  return m && { index: m[2], base: `${m[1]}:${m[3]}`, dup: Number(m[4] ?? 0) };
};

const duplicateRecent = (recent) => {
  if (!Array.isArray(recent)) return 'recent is missing';
  const ids = new Set();
  const byBase = new Map();
  for (const row of recent) {
    const id = row?.id;
    if (typeof id !== 'string' || !id) return 'a row has no id';
    if (ids.has(id)) return `duplicate id ${id}`;
    ids.add(id);
    const e = etherscanId(id);
    if (!e) continue;
    const list = byBase.get(e.base) ?? [];
    list.push(e);
    byBase.set(e.base, list);
  }
  for (const [base, list] of byBase) {
    const blank = list.filter((e) => !e.index);
    const indexed = list.filter((e) => e.index);
    if (blank.length && indexed.length) return `same transfer stored twice under ${base}`;
    if (blank.length > 1) {
      const dups = new Set(blank.map((e) => e.dup));
      if (dups.size !== blank.length) return `duplicate blank-index transfer ${base}`;
    }
  }
  return null;
};

const asAmount = (v) => (typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN));
const badAmount = (v) => !Number.isFinite(asAmount(v)) || asAmount(v) < 0;
const droppedUsd = (prev, next) => Number.isFinite(asAmount(prev)) && Number.isFinite(asAmount(next)) && asAmount(next) < asAmount(prev) - 1;
const droppedCount = (prev, next) => Number.isFinite(asAmount(prev)) && Number.isFinite(asAmount(next)) && asAmount(next) < asAmount(prev);

const windowBreak = (pairs) => {
  for (const [label, a, b] of pairs) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return `${label} is missing`;
    if (a > b + WINDOW_TOL) return `${label}: ${a} > ${b}`;
  }
  return null;
};

const shownFirm = (firm) => firm?.wallets?.some((w) => w.role === 'payout' && w.show !== false);

const hiddenNames = (firms) => {
  const list = Array.isArray(firms) ? firms : Object.values(firms || {}).flat().filter((x) => x && x.name);
  return new Set(list.filter((x) => x.hidden).map((x) => x.name));
};

const fetchFailed = (result) => {
  if (!result) return false;
  if (result.exitCode !== 0) return true;
  const err = String(result.stderr || '');
  return /Keeping the existing /.test(err)
    || /::warning::.+: fetch failed/.test(err)
    || /::warning::.+: unexpected response/.test(err);
};

const fetchErrorText = (result) => {
  if (!result) return null;
  const err = String(result.stderr || '').trim();
  const warn = err.split('\n').map((l) => l.trim()).find((l) => l.includes('::warning::') || /failed:/.test(l));
  if (warn) return warn.replace(/^::warning::/, '');
  if (result.exitCode !== 0) return err || `exit ${result.exitCode}`;
  return null;
};

/**
 * Content checks for one snapshot. `previous` is the last committed file; pass the
 * same object as `data` to assert "no lifetime drop vs itself".
 */
const contentChecks = (file, data, previous, extra = {}) => {
  const failed = [];
  const errors = [];
  const fail = (name, message) => { failed.push(name); errors.push(message); };

  if (!data || typeof data !== 'object') {
    fail('unreadable', `${file} is unreadable`);
    return { failed, errors };
  }

  const validator = VALIDATORS[file];
  if (validator && !validator(data)) fail('invalid', `${file} failed its snapshot validator`);
  if ((file === 'hypernova.json' || file === 'propr.json') && !(Array.isArray(data.days) && data.days.length > 0)) {
    fail('invalid', `${file} days is empty`);
  }
  if (file === 'balance.json') {
    if (!data.treasury || typeof data.treasury !== 'object') fail('invalid', 'balance.json treasury is missing');
    if (!Array.isArray(data.positions) || data.positions.length === 0) fail('invalid', 'balance.json positions is empty');
    for (const key of ['totalUsd', 'liquidUsd', 'stakedAlphaUsd']) {
      if (data[key] !== undefined && badAmount(data[key])) fail('invalid', `balance.json ${key} is not a non-negative amount`);
    }
  }
  if (file === 'buyback.json' && badAmount(data.buybackValueUsd)) {
    fail('invalid', 'buyback.json buybackValueUsd is not a non-negative amount');
  }
  if (file === 'vault.json' && (badAmount(data.accountValueUsd) || asAmount(data.accountValueUsd) <= 0)) {
    fail('invalid', 'vault.json accountValueUsd is not a positive amount');
  }

  if (file === 'payouts.json') {
    const state = extra.state;
    if (!state?.wallets || typeof state.wallets !== 'object') fail('unreadable', 'payouts-state.json is unreadable');
    else {
      for (const [key, wallet] of Object.entries(state.wallets)) {
        const dup = duplicateRecent(wallet?.recent);
        if (dup) fail('duplicates', `${key}: ${dup}`);
      }
    }
    const hidden = extra.hidden ?? new Set();
    for (const [name, firm] of Object.entries(data.firms || {})) {
      if (hidden.has(name) || !shownFirm(firm)) continue;
      const paid = firm.totals?.paidOut || {};
      const order = windowBreak([
        [`${name} 24h<=7d`, paid['24h'], paid['7d']],
        [`${name} 7d<=30d`, paid['7d'], paid['30d']],
        [`${name} 30d<=lifetime`, paid['30d'], paid.lifetime]
      ]);
      if (order) fail('windowOrder', order);
      const prev = previous?.firms?.[name];
      if (prev && shownFirm(prev)) {
        if (droppedUsd(prev.totals?.paidOut?.lifetime, paid.lifetime)) {
          fail('lifetimeDrop', `${name}: lifetime payouts fell from ${prev.totals.paidOut.lifetime} to ${paid.lifetime}`);
        }
        if (droppedCount(prev.totals?.payoutCount?.lifetime, firm.totals?.payoutCount?.lifetime)) {
          fail('lifetimeDrop', `${name}: lifetime payout count fell from ${prev.totals.payoutCount.lifetime} to ${firm.totals.payoutCount.lifetime}`);
        }
      }
    }
    return { failed: [...new Set(failed)], errors };
  }

  if (file === 'carrot.json') {
    const listed = data.listed || {};
    const prev = previous?.listed;
    if (prev) {
      if (droppedUsd(prev.payoutUsd, listed.payoutUsd)) fail('lifetimeDrop', `carrot listed payouts fell from ${prev.payoutUsd} to ${listed.payoutUsd}`);
      if (droppedCount(prev.count, listed.count)) fail('lifetimeDrop', `carrot listed count fell from ${prev.count} to ${listed.count}`);
    }
    return { failed: [...new Set(failed)], errors };
  }

  if (file === 'vanta.json') {
    const order = windowBreak([
      ['vanta 7d<=30d', data.onchain?.['7d']?.usd, data.onchain?.['30d']?.usd],
      ['vanta 30d<=lifetime', data.onchain?.['30d']?.usd, data.onchain?.lifetime?.usd]
    ]);
    if (order) fail('windowOrder', order);
    if (previous) {
      for (const [label, a, b] of [
        ['onchain', previous.onchain?.lifetime, data.onchain?.lifetime],
        ['allRails', previous.allRails, data.allRails]
      ]) {
        if (droppedUsd(a?.usd, b?.usd)) fail('lifetimeDrop', `vanta ${label} usd fell from ${a.usd} to ${b.usd}`);
        if (droppedCount(a?.count, b?.count)) fail('lifetimeDrop', `vanta ${label} count fell from ${a.count} to ${b.count}`);
      }
    }
  }

  if (file === 'foxify.json') {
    for (const key of ['volumeUsd', 'feesUsd', 'trades', 'journeys']) {
      const order = windowBreak([[`foxify month<=lifetime ${key}`, data.month?.[key], data.lifetime?.[key]]]);
      if (order) fail('windowOrder', order);
    }
    if (previous && droppedUsd(previous.lifetime?.volumeUsd, data.lifetime?.volumeUsd)) {
      fail('lifetimeDrop', `foxify lifetime volume fell from ${previous.lifetime.volumeUsd} to ${data.lifetime.volumeUsd}`);
    }
  }

  if (file === 'propr.json' && previous) {
    if (droppedUsd(previous.lifetime?.payoutsUsd, data.lifetime?.payoutsUsd)) {
      fail('lifetimeDrop', `propr lifetime payouts fell from ${previous.lifetime.payoutsUsd} to ${data.lifetime.payoutsUsd}`);
    }
    if (droppedCount(previous.lifetime?.payoutCount, data.lifetime?.payoutCount)) {
      fail('lifetimeDrop', `propr lifetime payout count fell from ${previous.lifetime.payoutCount} to ${data.lifetime.payoutCount}`);
    }
  }

  if (file === 'hypernova.json') {
    if (!(typeof data.passRatePct === 'number' && data.passRatePct >= 0 && data.passRatePct <= 100)) {
      fail('passRate', `hypernova passRatePct is ${data.passRatePct}`);
    }
    if (previous && droppedUsd(previous.lifetime?.payoutsUsd, data.lifetime?.payoutsUsd)) {
      fail('lifetimeDrop', `hypernova lifetime payouts fell from ${previous.lifetime.payoutsUsd} to ${data.lifetime.payoutsUsd}`);
    }
  }

  if (file === 'dune.json') {
    if (!(typeof data.passRatePct === 'number' && data.passRatePct >= 0 && data.passRatePct <= 100)) {
      fail('passRate', `dune passRatePct is ${data.passRatePct}`);
    }
    if (!(Number.isFinite(data.passedEvals) && Number.isFinite(data.evalAccounts) && data.passedEvals <= data.evalAccounts)) {
      fail('passRate', `dune passedEvals ${data.passedEvals} > evalAccounts ${data.evalAccounts}`);
    }
    if (previous) {
      if (droppedCount(previous.evalAccounts, data.evalAccounts)) fail('lifetimeDrop', `dune evalAccounts fell from ${previous.evalAccounts} to ${data.evalAccounts}`);
      if (droppedCount(previous.passedEvals, data.passedEvals)) fail('lifetimeDrop', `dune passedEvals fell from ${previous.passedEvals} to ${data.passedEvals}`);
    }
  }

  if (file === 'buyback.json' && previous && droppedUsd(previous.buybackValueUsd, data.buybackValueUsd)) {
    fail('lifetimeDrop', `buyback value fell from ${previous.buybackValueUsd} to ${data.buybackValueUsd}`);
  }

  return { failed: [...new Set(failed)], errors };
};

const payoutWalletIssues = (payouts, now, hidden) => {
  const issues = [];
  let ok = 0, total = 0;
  const failedKeys = [];
  for (const [name, firm] of Object.entries(payouts?.firms || {})) {
    if (hidden.has(name)) continue;
    for (const w of firm.wallets || []) {
      if (w.show === false) continue;
      total++;
      const key = `${name} ${w.chain} ${w.address}`;
      const at = parseTime(w.lastSuccessAt);
      if (w.error) {
        issues.push(`${key}: ${w.error}`);
        failedKeys.push(key);
      } else if (at == null || now - at > WALLET_STALE_H * H) {
        issues.push(`${key}: last success ${w.lastSuccessAt || 'never'}`);
        failedKeys.push(key);
      } else ok++;
    }
  }
  return { issues, ok, total, failedKeys };
};

/**
 * @param {object} opts
 * @param {number} opts.now ms timestamp
 * @param {Record<string, object|null>} opts.files current snapshots
 * @param {Record<string, object|null>} opts.previous last committed snapshots
 * @param {object|null} opts.state payouts-state.json
 * @param {object|null} opts.previousState last committed payouts-state.json
 * @param {object|null} opts.status previous feed-status.json
 * @param {Record<string, {exitCode:number, stderr:string, attemptedAt?:string}>} opts.results
 * @param {boolean} opts.resultsRequired when true, a missing result is a fetch failure
 * @param {Set<string>} [opts.hidden]
 */
const checkAll = ({
  now, files, previous, state, previousState, status, results = {}, resultsRequired = false, hidden = new Set()
}) => {
  const feeds = {};
  const restores = [];

  const prior = (file) => status?.feeds?.[file] ?? null;

  for (const file of ALL_FEEDS) {
    const daily = DAILY_FEEDS.includes(file);
    const data = files[file] ?? null;
    const prev = previous[file] ?? null;
    const result = results[file] ?? null;
    const failedChecks = [];
    const errors = [];
    const attemptedAt = result?.attemptedAt || iso(now);

    const missingResult = daily && resultsRequired && !result;
    const failedFetch = daily && (missingResult || fetchFailed(result));
    if (failedFetch) {
      failedChecks.push('fetch');
      errors.push(missingResult ? 'no fetch result recorded' : (fetchErrorText(result) || 'fetch failed'));
    }

    const extra = file === 'payouts.json' ? { state, hidden } : {};
    const content = contentChecks(file, data, prev, extra);
    failedChecks.push(...content.failed);
    errors.push(...content.errors);

    if (file === 'payouts.json') {
      const wallets = payoutWalletIssues(data, now, hidden);
      if (wallets.issues.length) {
        failedChecks.push('stale');
        errors.push(...wallets.issues);
      }
    }

    const attempted = Boolean(result) || (daily && resultsRequired);
    let lastSuccessAt = prior(file)?.lastSuccessAt ?? null;
    if (daily && attempted) {
      // Fetch succeeded: our clock is now. Never seed from buyback/hypernova/dune source dates.
      if (!failedFetch && content.failed.length === 0 && data) lastSuccessAt = iso(now);
      else if (!lastSuccessAt) lastSuccessAt = fileDate(file, data) || fileDate(file, prev);
    } else if (!lastSuccessAt) {
      lastSuccessAt = fileDate(file, data);
    }

    const successMs = parseTime(lastSuccessAt);
    const staleLimit = file === 'payouts.json' ? null : FEED_STALE_H;
    if (successMs != null && successMs - now > CLOCK_SKEW_MS) {
      failedChecks.push('clockSkew');
      errors.push(`${file}: last success ${lastSuccessAt} is more than 10 minutes ahead of now`);
    }
    if (staleLimit != null && (successMs == null || now - successMs > staleLimit * H)) {
      failedChecks.push('stale');
      errors.push(`${file}: last success ${lastSuccessAt || 'unknown'} is more than ${staleLimit}h ago`);
    }
    if (file === 'balance.json' && data?.treasury) {
      const t = parseTime(data.treasury.updatedAt);
      if (t == null || now - t > FEED_STALE_H * H) {
        failedChecks.push('stale');
        errors.push(`balance.json treasury: last update ${data.treasury.updatedAt || 'unknown'} is more than ${FEED_STALE_H}h ago`);
      }
    }

    const uniqueFailed = [...new Set(failedChecks)];
    const reportOnly = !daily;
    const ok = uniqueFailed.length === 0;
    const restore = daily && content.failed.some((c) => CONTENT_CHECKS.has(c)) && prev;
    if (restore) restores.push(file);

    const snapshot = restore ? prev : data;
    feeds[file] = {
      workflow: daily ? 'daily' : 'onchain',
      reportOnly,
      lastAttemptAt: attemptedAt,
      lastSuccessAt,
      ok,
      error: errors.length ? errors.join('; ') : null,
      rowCount: rowCount(file, snapshot, file === 'payouts.json' ? (restore ? previousState : state) : null),
      failedChecks: uniqueFailed
    };
  }

  return {
    status: { updatedAt: iso(now), feeds },
    restores,
    dailyFailed: DAILY_FEEDS.some((f) => !feeds[f].ok),
    anyFailed: ALL_FEEDS.some((f) => !feeds[f].ok)
  };
};

const formatReport = (status) => {
  const rows = ALL_FEEDS.map((file) => {
    const f = status.feeds[file] || {};
    const checks = (f.failedChecks || []).join(', ') || '—';
    const err = (f.error || '—').replace(/\|/g, '\\|');
    const flag = f.ok ? 'ok' : (f.reportOnly ? 'report' : 'FAIL');
    return `| ${flag} | \`${file}\` | ${f.workflow || ''} | ${checks} | ${f.lastSuccessAt || '—'} | ${f.rowCount ?? '—'} | ${err} |`;
  });
  const dailyBad = DAILY_FEEDS.filter((f) => status.feeds[f] && !status.feeds[f].ok);
  const reportBad = REPORT_FEEDS.filter((f) => status.feeds[f] && !status.feeds[f].ok);
  const head = dailyBad.length
    ? `${dailyBad.length} daily feed(s) failed.`
    : 'All daily feeds ok.';
  const extra = reportBad.length ? ` ${reportBad.length} report-only feed(s) need a look.` : '';
  return [
    '## Feed status',
    '',
    `${head}${extra}`,
    '',
    '| Status | Feed | Workflow | Failed checks | Last success | Rows | Detail |',
    '|---|---|---|---|---|---|---|',
    ...rows,
    ''
  ].join('\n');
};

const loadResults = (dir, { ci = false } = {}) => {
  const out = {};
  if (!dir || !fs.existsSync(dir)) return { results: out, resultsRequired: Boolean(ci) };
  for (const file of DAILY_FEEDS) {
    const p = path.join(dir, file.replace(/\.json$/, '') + '.json');
    const alt = path.join(dir, file);
    const chosen = fs.existsSync(p) ? p : (fs.existsSync(alt) ? alt : null);
    if (!chosen) continue;
    try { out[file] = JSON.parse(fs.readFileSync(chosen, 'utf8')); }
    catch { out[file] = { exitCode: 1, stderr: `unreadable result ${chosen}` }; }
  }
  return { results: out, resultsRequired: true };
};

const gitShow = (file) => {
  try {
    return execFileSync('git', ['show', `HEAD:${file}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    return null;
  }
};

const loadPrevious = (file) => {
  const raw = gitShow(file);
  if (raw == null) return tryReadJson(file);
  try { return JSON.parse(raw); }
  catch { return null; }
};

const restoreHead = (file) => {
  const raw = gitShow(file);
  if (raw == null) throw new Error(`cannot restore ${file}: not in HEAD`);
  fs.writeFileSync(path.join(ROOT, file), raw);
};

const loadWorking = () => {
  const files = {};
  for (const file of ALL_FEEDS) files[file] = tryReadJson(file);
  return {
    files,
    state: tryReadJson('payouts-state.json'),
    status: tryReadJson(STATUS_FILE),
    hidden: hiddenNames(tryReadJson('firms.json'))
  };
};

const runChecks = ({ now = Date.now(), write = false, restore = false, report = false, ci = false } = {}) => {
  const working = loadWorking();
  const fromHead = write || restore || report;
  const previous = {};
  for (const file of ALL_FEEDS) previous[file] = fromHead ? loadPrevious(file) : working.files[file];
  const previousState = fromHead ? loadPrevious('payouts-state.json') : working.state;
  const { results, resultsRequired } = write ? loadResults(resultsDir(), { ci }) : { results: {}, resultsRequired: false };
  const outcome = checkAll({
    now,
    files: working.files,
    previous,
    state: working.state,
    previousState,
    status: working.status,
    results,
    resultsRequired,
    hidden: working.hidden
  });
  if (restore) {
    for (const file of outcome.restores) restoreHead(file);
    if (outcome.restores.length) {
      const again = loadWorking();
      const refreshed = checkAll({
        now,
        files: { ...again.files },
        previous,
        state: again.state,
        previousState,
        status: working.status,
        results,
        resultsRequired,
        hidden: working.hidden
      });
      // Keep the failure recorded even after the file is back to HEAD.
      for (const file of outcome.restores) {
        refreshed.status.feeds[file] = {
          ...outcome.status.feeds[file],
          rowCount: rowCount(file, again.files[file], null)
        };
      }
      if (write) fs.writeFileSync(path.join(ROOT, STATUS_FILE), JSON.stringify(refreshed.status, null, 2) + '\n');
      return refreshed;
    }
  }
  if (write) fs.writeFileSync(path.join(ROOT, STATUS_FILE), JSON.stringify(outcome.status, null, 2) + '\n');
  return outcome;
};

const recordFetch = (feedFile, cmd, args) => {
  const dir = resultsDir() || path.join(require('os').tmpdir(), 'feed-results');
  fs.mkdirSync(dir, { recursive: true });
  const attemptedAt = iso(Date.now());
  const run = spawnSync(cmd, args, { encoding: 'utf8', env: process.env });
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  const exitCode = run.status == null ? 1 : run.status;
  const stderr = `${run.stderr || ''}${run.error ? run.error.message : ''}`;
  const base = feedFile.replace(/\.json$/, '');
  fs.writeFileSync(path.join(dir, `${base}.json`), JSON.stringify({
    feed: feedFile, attemptedAt, exitCode, stderr
  }, null, 2) + '\n');
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv[0] === '--record') {
    const feed = argv[1];
    const sep = argv.indexOf('--');
    if (!feed || sep < 0 || !argv[sep + 1]) {
      console.error('Usage: node feed-checks.js --record <feed.json> -- <cmd> [args...]');
      process.exit(2);
    }
    recordFetch(feed, argv[sep + 1], argv.slice(sep + 2));
    process.exit(0);
  }
  if (argv[0] === '--summary') {
    const status = tryReadJson(STATUS_FILE);
    if (!status) { console.error('feed-status.json is missing'); process.exit(1); }
    process.stdout.write(formatReport(status));
    process.exit(0);
  }
  if (argv[0] === '--daily-failed') {
    const status = tryReadJson(STATUS_FILE);
    if (!status) { console.error('feed-status.json is missing'); process.exit(1); }
    process.exit(DAILY_FEEDS.some((f) => !status.feeds?.[f]?.ok) ? 1 : 0);
  }
  if (argv[0] === '--any-failed') {
    const status = tryReadJson(STATUS_FILE);
    if (!status) { console.error('feed-status.json is missing'); process.exit(1); }
    process.exit(ALL_FEEDS.some((f) => !status.feeds?.[f]?.ok) ? 1 : 0);
  }
  if (argv[0] === '--report') {
    const outcome = runChecks({ write: false, restore: false, report: true });
    process.stdout.write(formatReport(outcome.status));
    process.exit(0);
  }
  const outcome = runChecks({
    write: true,
    restore: true,
    ci: Boolean(process.env.CI || process.env.GITHUB_ACTIONS)
  });
  process.stdout.write(formatReport(outcome.status));
}

module.exports = {
  DAILY_FEEDS, REPORT_FEEDS, ALL_FEEDS, STATUS_FILE,
  checkAll, contentChecks, formatReport, duplicateRecent, fetchFailed,
  hiddenNames, rowCount, runChecks, recordFetch, loadResults, loadPrevious
};
