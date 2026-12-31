#!/usr/bin/env node
/**
 * Cross-file checks of firm and payout figures, for the verify-payout-invariants skill.
 *
 *   node scripts/verify-payout-invariants.mjs [--repo <root>] [--dist <built site>] [--base <git ref>]
 *                                            [--now <ISO time>] [--json <file>] [--no-fail-on-stale]
 *                                            [--payouts-report-only]
 *
 * Reads the data files, the built site (_web/dist, from the strict build) and llms.txt / llms-full.txt.
 * Read-only: it writes nothing in the repo.
 *
 * Per-feed rules (duplicate payout txs, 24h <= 7d <= 30d <= lifetime, pass rate 0-100, lifetime drop,
 * staleness) come from feed-checks.js, added by the phase-1 refresh PR. This script imports it and does
 * not repeat those checks. Without feed-checks.js it still runs the cross-file rules and exits 2.
 *
 * Exit 0 when every rule passes, 1 when a rule fails, 2 when it could not run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);

export const firmSlug = (f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');
export const GROUPS = [['propFirms', 'onchain'], ['predictionMarketFirms', 'prediction'], ['cryptoPropFirms', 'offchain']];

// Same formats as _web/src/live.js (usd, big), so a shown figure can be compared with its source.
const n0 = (n) => Math.round(n).toLocaleString('en-US');
export const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}K` : `$${n0(n)}`);
export const big = (n) => (n >= 1e3 && n < 1e4 ? `$${(n / 1e3).toFixed(1)}K` : usd(n));

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const text = (html) => decode(html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const norm = (s) => String(s ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

const readIf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
const jsonIf = (p) => { const s = readIf(p); return s == null ? null : JSON.parse(s); };

/** Markdown table rows under a heading, as arrays of cells. */
export function tableRows(md, heading) {
  const i = md.indexOf(heading);
  if (i < 0) return null;
  const rest = md.slice(i + heading.length);
  const lines = rest.split('\n');
  const rows = [];
  let started = false;
  for (const line of lines.slice(1)) {
    if (/^\|/.test(line)) { started = true; rows.push(line.split('|').slice(1, -1).map((c) => c.trim())); }
    else if (started) break;
    else if (/^#{1,4} /.test(line)) break;
  }
  return rows.filter((r, i) => i > 0 && !r.every((c) => /^-+$/.test(c)));
}

/** "#### Name" profiles of llms-full.txt, as { name: { field: value } }. */
export function profiles(md) {
  const start = md.indexOf('## Detailed Firm Profiles');
  if (start < 0) return null;
  const end = md.indexOf('\n## ', start + 5);
  const body = md.slice(start, end < 0 ? undefined : end);
  const out = {};
  let cur = null;
  for (const line of body.split('\n')) {
    const h = /^#### (.+)$/.exec(line);
    if (h) { cur = h[1].trim(); out[cur] = {}; continue; }
    const f = /^- ([^:]+): (.*)$/.exec(line);
    if (cur && f) out[cur][f[1].trim()] = f[2].trim();
  }
  return out;
}

export function homeRows(html) {
  return [...html.matchAll(/<li class="firm[^"]*"[\s\S]*?<\/li>/g)].map(([r]) => ({
    name: /data-name="([^"]*)"/.exec(r)?.[1],
    cat: /data-cat="([^"]*)"/.exec(r)?.[1],
    href: /class="f-link" href="([^"]*)"/.exec(r)?.[1],
    dd: text(/class="r c-dd[^"]*">([\s\S]*?)<\/span>/.exec(r)?.[1] ?? ''),
  }));
}

export function paidCard(html) {
  const m = /<div class="paid[^"]*"[\s\S]*?<\/dl>/.exec(html);
  if (!m) return null;
  const label = text(/<p class="paid-lbl">([\s\S]*?)<\/p>/.exec(m[0])?.[1] ?? '');
  const sum = text(/<span class="payout-sum"[^>]*>([^<]*)</.exec(m[0])?.[1] ?? '');
  const stats = {};
  for (const [, dt, dd] of m[0].matchAll(/<dt>([^<]*)<\/dt><dd>([\s\S]*?)<\/dd>/g)) {
    const small = /<small>([\s\S]*?)<\/small>/.exec(dd)?.[1];
    stats[text(dt)] = { value: text(dd.replace(/<small>[\s\S]*?<\/small>/, '')), small: small ? text(small) : null };
  }
  return { label, sum, stats };
}

export function homeBars(html) {
  const m = /<ul class="bars"[\s\S]*?<\/ul>/.exec(html);
  if (!m) return null;
  return [...m[0].matchAll(/<span class="n">([^<]*)<\/span>[\s\S]*?<span class="v[^"]*">([^<]*)<\/span>/g)].map(([, n, v]) => ({ name: text(n), value: text(v) }));
}

/** True when `git rev-parse --verify --quiet <ref>^{commit}` succeeds in repo. */
export function isCommitRef(repo, ref) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return true;
  } catch {
    return false;
  }
}

/** Keys that appear more than once. Empty keys are ignored. */
export function duplicateKeys(keys) {
  const counts = new Map();
  for (const k of keys) {
    if (k == null || k === '') continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n > 1).map(([key, count]) => ({ key, count }));
}

export function checkC1(html, visible) {
  const rows = homeRows(html);
  const problems = [];
  const bySlug = new Map(visible.map((f) => [f.slug, f]));
  const seen = new Set();
  const slugs = [];
  for (const r of rows) {
    const slug = r.href?.replace(/^\/firms\//, '');
    slugs.push(slug);
    const f = bySlug.get(slug);
    if (!f) { problems.push(`homepage row "${r.name}" (${r.href}) is not a visible firm in firms.json`); continue; }
    seen.add(slug);
    if (r.cat !== f.cat) problems.push(`${f.name}: homepage tab "${r.cat}", firms.json category "${f.cat}"`);
    if (norm(r.dd) !== norm(f.maxDrawdown)) problems.push(`${f.name}: homepage max drawdown "${r.dd}", firms.json "${f.maxDrawdown}"`);
  }
  for (const { key, count } of duplicateKeys(slugs)) problems.push(`homepage table lists "${key}" ${count} times`);
  for (const f of visible) if (!seen.has(f.slug)) problems.push(`${f.name}: visible in firms.json but not in the homepage table`);
  return { problems, rows };
}

export function checkC2(llms, visible) {
  const problems = [];
  const sections = [
    ['## Onchain Prop Firm Comparison', 'onchain'],
    ['### Prediction Markets Prop Firms', 'prediction'],
    ['### Crypto (offchain) Prop Firms', 'offchain'],
  ];
  const listed = new Map();
  const names = [];
  for (const [h, cat] of sections) {
    const rows = tableRows(llms, h);
    if (!rows) { problems.push(`llms.txt: section "${h}" missing`); continue; }
    for (const r of rows) {
      names.push(r[0]);
      listed.set(r[0], { cat, split: r[2], max: r[3] });
    }
  }
  for (const { key, count } of duplicateKeys(names)) problems.push(`llms.txt lists "${key}" ${count} times`);
  for (const f of visible) {
    const l = listed.get(f.name);
    if (!l) { problems.push(`${f.name}: visible in firms.json but missing from the llms.txt tables`); continue; }
    if (l.cat !== f.cat) problems.push(`${f.name}: llms.txt lists it under ${l.cat}, firms.json category ${f.cat}`);
    if (norm(l.split) !== norm(f.split)) problems.push(`${f.name}: llms.txt split "${l.split}", firms.json "${f.split}"`);
    if (norm(l.max) !== norm(f.maxAccount)) problems.push(`${f.name}: llms.txt max account "${l.max}", firms.json "${f.maxAccount}"`);
  }
  for (const name of listed.keys()) if (!visible.some((f) => f.name === name)) problems.push(`llms.txt lists "${name}", which is not a visible firm in firms.json`);
  return { problems, rows: listed.size };
}

/** Outer <li class="rev"> cards, including nested <li> tags inside each card. */
export function compareCards(html) {
  const cards = [];
  const open = /<li\b[^>]*\bclass="[^"]*\brev\b[^"]*"[^>]*>/g;
  let m;
  while ((m = open.exec(html))) {
    const start = m.index;
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < html.length && depth > 0) {
      const nextOpen = html.slice(i).search(/<li[\s>]/);
      const nextClose = html.indexOf('</li>', i);
      if (nextClose < 0) break;
      const openAt = nextOpen < 0 ? -1 : i + nextOpen;
      if (openAt >= 0 && openAt < nextClose) {
        depth++;
        i = openAt + 3;
      } else {
        depth--;
        i = nextClose + 5;
      }
    }
    const c = html.slice(start, i);
    cards.push({
      name: text(/<h3 class="h4">([\s\S]*?)<\/h3>/.exec(c)?.[1] ?? ''),
      tags: [...c.matchAll(/<ul class="tags">([\s\S]*?)<\/ul>/g)].flatMap(([, t]) => [...t.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, x]) => text(x))),
    });
    open.lastIndex = i;
  }
  return cards;
}

export function checkC4(compare, visible, hidden = []) {
  const problems = [];
  const cards = compareCards(compare);
  const hiddenNames = new Set(hidden.map((f) => f.name));
  for (const { key, count } of duplicateKeys(cards.map((c) => c.name))) problems.push(`compare guide lists "${key}" ${count} times`);
  for (const c of cards) {
    const f = visible.find((x) => x.name === c.name);
    if (!f) {
      if (!hiddenNames.has(c.name)) problems.push(`compare guide lists "${c.name}", which is not a visible firm in firms.json`);
      continue; // hidden firms are covered by H1
    }
    const pcts = (s) => (norm(s).match(/\d+(?:\.\d+)?%/g) ?? []).join(',');
    const splitTag = c.tags.find((t) => /split/i.test(t))
      ?? c.tags.find((t) => norm(t).toLowerCase().includes(norm(f.split).toLowerCase()));
    if (!splitTag) problems.push(`${f.name}: compare card has no split tag`);
    else if (pcts(f.split) && pcts(splitTag) !== pcts(f.split)) problems.push(`${f.name}: compare tag "${splitTag}", firms.json split "${f.split}"`);
    else if (!pcts(f.split) && !norm(splitTag).toLowerCase().includes(norm(f.split).toLowerCase())) {
      problems.push(`${f.name}: compare tag "${splitTag}", firms.json split "${f.split}"`);
    }
  }
  for (const f of visible) if (!cards.some((c) => c.name === f.name)) problems.push(`${f.name}: visible firm has no card in the compare guide`);
  return { problems, cards };
}

/** Split checkAll feed failures into daily content, stale, and payout/carrot buckets. */
export function classifyFeedFailures(feeds) {
  const content = [], stale = [], payout = [];
  for (const [file, f] of Object.entries(feeds)) {
    if (f.ok) continue;
    const line = `${file}: ${(f.failedChecks || []).join(', ')}: ${f.error}`;
    if (f.reportOnly) payout.push(line);
    else if ((f.failedChecks || []).every((c) => c === 'stale')) stale.push(line);
    else content.push(line);
  }
  return { content, stale, payout };
}

export function flagArg(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return { present: false, value: null };
  const value = args[i + 1];
  if (value == null || value.startsWith('--')) return { present: true, value: null };
  return { present: true, value };
}

/** True when git show failed because the path is not in that ref. */
export function isNewFileAtRef(stderr) {
  return /does not exist in|exists on disk, but not in/.test(String(stderr ?? ''));
}

export function readBaseFile(repo, baseRef, file) {
  try {
    const raw = execFileSync('git', ['show', `${baseRef}:${file}`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 'ok', data: JSON.parse(raw) };
  } catch (e) {
    const stderr = `${e.stderr ?? ''} ${e.message ?? ''}`;
    if (isNewFileAtRef(stderr)) return { status: 'new' };
    return { status: 'error', error: stderr.trim() || String(e) };
  }
}

export function missingPayoutCountProblems(name, card, totals) {
  const problems = [];
  if (!card.stats['Payouts, 30 days']) problems.push(`${name}: firm page has no "Payouts, 30 days" count`);
  else if (totals?.payoutCount?.lifetime != null && card.stats['Payouts, 30 days'].small == null) {
    problems.push(`${name}: firm page has no lifetime payout count`);
  }
  return problems;
}

/** Per-wallet plans table that lists recipient counts, or null. */
export function walletPlansTable(html) {
  const tables = [...String(html ?? '').matchAll(/<table\b[^>]*class="[^"]*\btt-plans\b[^"]*"[\s\S]*?<\/table>/g)].map(([t]) => t);
  return tables.find((t) => /Recipients, 30 days/.test(t) && /Recipients, lifetime/.test(t)) ?? null;
}

export function walletTableColumns(tableHtml) {
  return [...tableHtml.matchAll(/<th\b[^>]*role="columnheader"[^>]*>([\s\S]*?)<\/th>/g)].map(([, h]) => text(h)).slice(1);
}

export function walletTableRow(tableHtml, label) {
  const re = new RegExp(`<tr\\b[^>]*>\\s*<th\\b[^>]*role="rowheader"[^>]*>${label}</th>([\\s\\S]*?)</tr>`);
  const m = re.exec(tableHtml);
  if (!m) return null;
  return [...m[1].matchAll(/<td\b[^>]*role="cell"[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span>/g)].map(([, c]) => text(c));
}

/** Match a table header such as "0x4aab, HyperEVM" to a payout wallet, as live.js does. */
export function payoutWalletForHeader(wallets, chains, header) {
  const m = /^(0x[0-9a-fA-F]+),\s*(.+)$/.exec(String(header ?? '').trim());
  if (!m) return null;
  const prefix = m[1].toLowerCase();
  const chainLabel = m[2].trim();
  return (wallets ?? []).find((w) => w.role === 'payout' && w.show !== false
    && String(w.address).toLowerCase().startsWith(prefix)
    && ((chains?.[w.chain]?.name ?? w.chain) === chainLabel || w.chain === chainLabel.toLowerCase())) ?? null;
}

export function recipientCountProblems(name, card, html, firm, chains) {
  const problems = [];
  if (!firm?.totals?.uniqueRecipients) return problems;
  const rc = card.stats['Recipients, 30 days'];
  if (rc) {
    if (rc.small == null) problems.push(`${name}: firm page has no lifetime recipient count`);
    return problems;
  }
  const table = walletPlansTable(html);
  if (!table) {
    problems.push(`${name}: firm page has no "Recipients, 30 days" count`);
    return problems;
  }
  const cols = walletTableColumns(table);
  const d30 = walletTableRow(table, 'Recipients, 30 days');
  const life = walletTableRow(table, 'Recipients, lifetime');
  if (!cols.length || !d30 || !life) {
    problems.push(`${name}: per-wallet table is missing recipient rows`);
    return problems;
  }
  if (d30.length !== cols.length || life.length !== cols.length) {
    problems.push(`${name}: per-wallet recipient cells do not match the table columns`);
  }
  for (let i = 0; i < cols.length; i++) {
    const w = payoutWalletForHeader(firm.wallets, chains, cols[i]);
    if (!w?.uniqueRecipients) {
      problems.push(`${name}: no payout wallet matches column "${cols[i]}"`);
      continue;
    }
    const want30 = n0(w.uniqueRecipients['30d']);
    const wantLife = n0(w.uniqueRecipients.lifetime);
    if (d30[i] !== want30) problems.push(`${name}: ${cols[i]} Recipients, 30 days shows "${d30[i]}", snapshot gives "${want30}"`);
    if (life[i] !== wantLife) problems.push(`${name}: ${cols[i]} Recipients, lifetime shows "${life[i]}", snapshot gives "${wantLife}"`);
  }
  return problems;
}

export function hiddenFirmLinkProblem(rel, html, firm) {
  if (rel === `/firms/${firm.slug}.html`) return null;
  const links = [...html.matchAll(new RegExp(`href="/firms/${firm.slug}(?:\\.html)?(?:#[^"]*)?"`, 'g'))].length;
  if (!links) return null;
  const inCompareCard = rel === '/compare.html' && compareCards(html).some((c) => c.name === firm.name);
  return `${firm.name}: hidden, but ${rel} links to /firms/${firm.slug} ${links} time(s)${inCompareCard ? ' from its own card in the firm-by-firm list' : ''}`;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
  const repo = path.resolve(opt('--repo', path.join(import.meta.dirname, '..')));
  const dist = path.resolve(opt('--dist', path.join(repo, '_web/dist')));
  const baseFlag = flagArg(args, '--base');
  if (baseFlag.present && baseFlag.value == null) { console.error('--base needs a git ref'); process.exit(2); }
  const baseRef = baseFlag.value;
  const nowFlag = flagArg(args, '--now');
  if (nowFlag.present && nowFlag.value == null) { console.error('--now needs an ISO time'); process.exit(2); }
  const nowArg = nowFlag.value;
  let now = Date.now();
  if (nowArg) {
    now = Date.parse(nowArg);
    if (!Number.isFinite(now)) { console.error(`--now ${nowArg} is not a valid ISO time`); process.exit(2); }
  }
  const jsonOut = opt('--json', null);
  const staleIsFailure = !args.includes('--no-fail-on-stale');
  const payoutsReportOnly = args.includes('--payouts-report-only');

  const results = [];
  const rule = (id, title, status, details = [], extra = {}) => results.push({ id, title, status, details, ...extra });

  if (!fs.existsSync(dist)) { console.error(`No built site at ${dist}. Run: cd _web && STRICT=1 npm run build`); process.exit(2); }
  if (baseRef && !isCommitRef(repo, baseRef)) { console.error(`--base ${baseRef} is not a commit`); process.exit(2); }
  const firmsJson = jsonIf(path.join(repo, 'firms.json'));
  const all = GROUPS.flatMap(([k, cat]) => (firmsJson[k] ?? []).map((f) => ({ ...f, cat, slug: firmSlug(f) })));
  const visible = all.filter((f) => !f.hidden);
  const hidden = all.filter((f) => f.hidden);
  const payouts = jsonIf(path.join(repo, 'payouts.json'));
  const vanta = jsonIf(path.join(repo, 'vanta.json'));
  const dune = jsonIf(path.join(repo, 'dune.json'));
  const chains = jsonIf(path.join(repo, 'chains.json')) ?? jsonIf(path.join(repo, '_web/src/client/chains.json'));

  // ---- Per-feed rules, from feed-checks.js
  let feedChecksMissing = false;
  const fcPath = path.join(repo, 'feed-checks.js');
  if (!fs.existsSync(fcPath)) {
    feedChecksMissing = true;
    rule('F0', 'Per-feed rules from feed-checks.js', 'skip', ['feed-checks.js is not in this checkout. It comes with the phase-1 refresh PR; stack this check on it.']);
  } else {
    const fc = require(fcPath);
    const files = {};
    for (const f of fc.ALL_FEEDS) files[f] = jsonIf(path.join(repo, f));
    const state = jsonIf(path.join(repo, 'payouts-state.json'));
    const status = jsonIf(path.join(repo, 'feed-status.json'));
    const previous = {};
    for (const f of fc.ALL_FEEDS) {
      previous[f] = files[f];
      if (baseRef) {
        const prev = readBaseFile(repo, baseRef, f);
        if (prev.status === 'error') { console.error(`Could not read ${f} at --base ${baseRef}: ${prev.error}`); process.exit(2); }
        if (prev.status === 'ok') previous[f] = prev.data;
      }
    }
    const outcome = fc.checkAll({
      now, files, previous, state, previousState: state, status, results: {}, resultsRequired: false,
      hidden: fc.hiddenNames(firmsJson),
    });
    const { content, stale, payout } = classifyFeedFailures(outcome.status.feeds);
    rule('F1', `Daily feed content rules (feed-checks.js checkAll: window order, pass rate, clockSkew, lifetime drop, snapshot validity${baseRef ? ' vs ' + baseRef : ''})`,
      content.length ? 'fail' : 'pass', content, { checkedAt: new Date(now).toISOString() });
    rule('F2', 'Daily feed freshness (feed-checks.js: 48h per daily feed)',
      stale.length ? (staleIsFailure ? 'fail' : 'warn') : 'pass', stale, { checkedAt: new Date(now).toISOString() });
    rule('F3', payoutsReportOnly
      ? 'Payouts and carrot feed checks (report-only: --payouts-report-only)'
      : 'Payouts and carrot feed checks (duplicates, window order, lifetime drop, shown-wallet freshness)',
      payout.length ? (payoutsReportOnly ? 'warn' : 'fail') : 'pass', payout);
    results.push({ id: 'F-table', title: 'feed-checks.js report', status: 'info', details: fc.formatReport(outcome.status).split('\n') });
  }

  // ---- Cross-file rules
  const distPage = (p) => readIf(path.join(dist, p));
  const home = distPage('index.html') ?? '';
  const compare = distPage('compare.html') ?? '';

  // C1 homepage table lists exactly the visible firms, in the right category, with the max drawdown from firms.json
  {
    const { problems, rows } = checkC1(home, visible);
    rule('C1', 'Homepage table: every visible firm once, same category and max drawdown as firms.json', problems.length ? 'fail' : 'pass', problems, { rows: rows.length });
  }

  // C2 llms.txt comparison tables. Built copies only: a missing file is a failure, not a fallback to the repo root.
  const llms = readIf(path.join(dist, 'llms.txt'));
  const llmsFull = readIf(path.join(dist, 'llms-full.txt'));
  {
    const problems = [];
    if (llms == null) problems.push(`built llms.txt missing at ${path.join(dist, 'llms.txt')}`);
    const checked = checkC2(llms ?? '', visible);
    problems.push(...checked.problems);
    rule('C2', 'llms.txt tables: every visible firm once, same category, split and max account as firms.json', problems.length ? 'fail' : 'pass', problems, { rows: checked.rows });
  }

  // C3 llms-full.txt profiles: terms
  {
    const problems = [];
    if (llmsFull == null) problems.push(`built llms-full.txt missing at ${path.join(dist, 'llms-full.txt')}`);
    const p = profiles(llmsFull ?? '');
    if (!p) problems.push('llms-full.txt: "Detailed Firm Profiles" section missing');
    else {
      const fields = [['Profit split', 'split'], ['Max account', 'maxAccount'], ['Profit target', 'profitTarget'], ['Daily drawdown', 'dailyDrawdown'], ['Max drawdown', 'maxDrawdown']];
      for (const f of visible) {
        const prof = p[f.name];
        if (!prof) { problems.push(`${f.name}: no profile in llms-full.txt`); continue; }
        for (const [label, key] of fields) {
          if (f[key] == null) continue;
          if (prof[label] == null) { problems.push(`${f.name}: profile has no "${label}"`); continue; }
          if (norm(prof[label]) !== norm(f[key])) problems.push(`${f.name}: llms-full ${label} "${prof[label]}", firms.json "${f[key]}"`);
        }
      }
      for (const name of Object.keys(p)) if (!visible.some((f) => f.name === name)) problems.push(`llms-full.txt has a profile for "${name}", which is not a visible firm`);
    }
    rule('C3', 'llms-full.txt profiles: split, max account, profit target and drawdowns match firms.json', problems.length ? 'fail' : 'pass', problems);
  }

  // C4 compare guide cards: split tag and max account tag agree with firms.json
  {
    const { problems, cards } = checkC4(compare, visible, hidden);
    rule('C4', 'Compare guide: every visible firm has a card with a split tag that matches firms.json', problems.length ? 'fail' : 'pass', problems, { cards: cards.length });
  }

  // C5 payout figures on firm pages and the homepage match the snapshots
  {
    const problems = [];
    const checked = [];
    const shownPayout = (name) => {
      const f = payouts?.firms?.[name];
      return f && f.wallets?.some((w) => w.role === 'payout' && w.show !== false) ? f : null;
    };
    for (const f of visible) {
      const html = distPage(`firms/${f.slug}.html`);
      if (!html) { problems.push(`${f.name}: no built page at firms/${f.slug}.html`); continue; }
      const card = paidCard(html);
      if (!card) { problems.push(`${f.name}: firm page has no payout card`); continue; }
      const expect = [];
      if (f.name === 'Vanta Trading' && vanta) {
        expect.push(['30 days', card.sum, usd(vanta.onchain['30d'].usd)]);
        expect.push(['7 days', card.stats['Last 7 days']?.value, usd(vanta.onchain['7d'].usd)]);
        expect.push(['7 days count', card.stats['Last 7 days']?.small, `${n0(vanta.onchain['7d'].count)} payouts`]);
        expect.push(['all time', card.stats['All time']?.value, usd(vanta.onchain.lifetime.usd)]);
        expect.push(['all time count', card.stats['All time']?.small, `${n0(vanta.onchain.lifetime.count)} payouts`]);
        expect.push(['with bank payouts', card.stats['With bank payouts']?.value, usd(vanta.allRails.usd)]);
      } else if (shownPayout(f.name)) {
        const t = shownPayout(f.name).totals;
        expect.push(['30 days', card.sum, big(t.paidOut['30d'])]);
        expect.push(['lifetime paid', card.stats['Lifetime paid']?.value, usd(t.paidOut.lifetime)]);
        problems.push(...missingPayoutCountProblems(f.name, card, t));
        problems.push(...recipientCountProblems(f.name, card, html, shownPayout(f.name), chains));
        const pc = card.stats['Payouts, 30 days'];
        if (pc) {
          expect.push(['payouts 30 days', pc.value, n0(t.payoutCount['30d'])]);
          if (t.payoutCount.lifetime != null) expect.push(['payouts lifetime', pc.small, `${n0(t.payoutCount.lifetime)} lifetime`]);
        }
        const rc = card.stats['Recipients, 30 days'];
        if (rc && t.uniqueRecipients) {
          expect.push(['recipients 30 days', rc.value, n0(t.uniqueRecipients['30d'])]);
          expect.push(['recipients lifetime', rc.small, `${n0(t.uniqueRecipients.lifetime)} lifetime`]);
        }
      } else {
        if (!/none yet/i.test(card.sum)) problems.push(`${f.name}: no tracked payout data, but the card shows "${card.sum}" instead of "None yet"`);
        checked.push(`${f.name}: not tracked, card says "${card.sum}"`);
        continue;
      }
      for (const [what, got, want] of expect) {
        if (got !== want) problems.push(`${f.name}: firm page ${what} shows "${got}", snapshot gives "${want}"`);
      }
      checked.push(`${f.name}: ${expect.length} figures`);
    }
    // homepage payout card
    const bars = homeBars(home);
    if (!bars) problems.push('homepage: payout card bars not found');
    else if (bars.length === 0) problems.push('homepage: payout card bars are empty');
    else for (const b of bars) {
      let want = null;
      if (b.name === 'Vanta Trading' && vanta) want = usd(vanta.onchain['30d'].usd);
      else if (shownPayout(b.name)) want = big(shownPayout(b.name).totals.paidOut['30d']);
      if (want == null) problems.push(`homepage payout card lists "${b.name}", which has no tracked 30-day payouts`);
      else if (b.value !== want) problems.push(`homepage payout card: ${b.name} shows "${b.value}", snapshot gives "${want}"`);
      if (!visible.some((f) => f.name === b.name)) problems.push(`homepage payout card lists "${b.name}", which is not a visible firm`);
    }
    rule('C5', 'Payout totals and counts on firm pages and the homepage payout card match payouts.json / vanta.json', problems.length ? 'fail' : 'pass', problems, { checked, bars });
  }

  // C6 pass rate on the Hypernova page matches dune.json
  {
    const problems = [];
    const html = distPage('firms/hypernova.html') ?? '';
    const m = /([\d.]+)% of evaluations/.exec(text(html));
    const want = dune && dune.evalAccounts ? (dune.passedEvals / dune.evalAccounts) * 100 : null;
    if (!m) problems.push('Hypernova page: "N% of evaluations" not found');
    else if (want == null) problems.push('dune.json: evalAccounts missing');
    else {
      const shown = m[1];
      const decimals = (shown.split('.')[1] ?? '').length;
      if (Number(shown) !== Number(want.toFixed(decimals))) problems.push(`Hypernova page shows "${shown}% of evaluations", dune.json gives ${want.toFixed(2)}%`);
    }
    rule('C6', 'Pass rate on the Hypernova page matches dune.json passedEvals / evalAccounts', problems.length ? 'fail' : 'pass', problems);
  }

  // H1 hidden firms do not leak into lists
  {
    const problems = [];
    const pages = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.html')) pages.push(p); } };
    walk(dist);
    const homeSlugs = homeRows(home).map((r) => r.href?.replace(/^\/firms\//, ''));
    // llms tables and profiles
    const llmsNames = ['## Onchain Prop Firm Comparison', '### Prediction Markets Prop Firms', '### Crypto (offchain) Prop Firms'].flatMap((h) => (tableRows(llms ?? '', h) ?? []).map((r) => r[0]));
    const prof = profiles(llmsFull ?? '') ?? {};
    for (const f of hidden) {
      if (homeSlugs.includes(f.slug)) problems.push(`${f.name}: hidden, but listed in the homepage table`);
      if (llmsNames.includes(f.name)) problems.push(`${f.name}: hidden, but listed in an llms.txt table`);
      if (prof[f.name]) problems.push(`${f.name}: hidden, but has a profile in llms-full.txt`);
      const sm = readIf(path.join(dist, 'sitemap.xml')) ?? '';
      if (sm.includes(`/firms/${f.slug}<`)) problems.push(`${f.name}: hidden, but /firms/${f.slug} is in sitemap.xml`);
      const discount = distPage('discount-codes.html') ?? '';
      if (discount.includes(`href="/firms/${f.slug}"`)) problems.push(`${f.name}: hidden, but linked from /discount-codes`);
      const pub = jsonIf(path.join(dist, 'firms.json'));
      if (pub) {
        const pf = GROUPS.flatMap(([k]) => pub[k] ?? []).find((x) => x.name === f.name);
        if (pf && !pf.hidden) problems.push(`${f.name}: hidden in firms.json, but the published firms.json does not mark it hidden`);
      }
      for (const p of pages) {
        const rel = '/' + path.relative(dist, p);
        const html = fs.readFileSync(p, 'utf8');
        const problem = hiddenFirmLinkProblem(rel, html, f);
        if (problem) problems.push(problem);
      }
      const cards = compareCards(compare);
      if (cards.some((c) => c.name === f.name) && !problems.some((x) => x.startsWith(`${f.name}: hidden, but /compare.html`))) problems.push(`${f.name}: hidden, but has a card in the compare guide's firm-by-firm list`);
    }
    rule('H1', 'Hidden firms stay out of the homepage table, llms.txt, llms-full.txt profiles, sitemap, discount page, compare guide and other pages', problems.length ? 'fail' : 'pass', problems, { hidden: hidden.map((f) => f.name) });
  }

  const failed = results.filter((r) => r.status === 'fail');
  const report = { repo, dist, baseRef, now: new Date(now).toISOString(), results, failed: failed.length, ok: failed.length === 0 && !feedChecksMissing };
  if (jsonOut) fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(report, null, 2) + '\n');
  for (const r of results) {
    if (r.status === 'info') { console.log(r.details.join('\n')); continue; }
    console.log(`${r.status.toUpperCase().padEnd(4)} ${r.id} ${r.title}`);
    for (const d of r.details) console.log(`       - ${d}`);
    for (const d of r.notes ?? []) console.log(`       note: ${d}`);
  }
  console.log(failed.length ? `${failed.length} rule(s) failed.` : 'All rules passed.');
  process.exit(feedChecksMissing ? 2 : failed.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((e) => { console.error(e); process.exit(2); });
}
