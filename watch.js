#!/usr/bin/env node
/**
 * Payout Watch (internal): reads payouts.json and flags anomalies in firms'
 * on-chain payouts. Never shown on the site.
 *
 *   node watch.js            prints a Markdown report, exit 0
 *   node watch.js --json     prints the alerts as JSON
 *
 * In CI (refresh.yml) the report goes to the job summary and to one open
 * GitHub issue labelled `payout-watch`, which is closed when all clear.
 *
 * Checks (deterministic, from payouts.json only):
 *  - wallet_stale: a wallet's last successful index is over STALE_H old, or it errored
 *  - payout_pause: no trader payout for longer than the firm's usual gap allows
 *  - payout_drop:  last 24h paid is under DROP_RATIO of the 7-day daily average
 *  - hot_balance_low: tracked wallets hold under LOW_DAYS days of 7d-average payouts
 *    (hot wallets only; not a solvency measure, cold reserves are not indexed)
 *  - reconciliation_mismatch: a payoutChecks comparison failed (over 3% off)
 */
'use strict';
const fs = require('fs');
const path = require('path');

const STALE_H = 36;
const PAUSE_MIN_H = 24;   // never alert on a pause shorter than this
const PAUSE_GAPS = 4;     // ...or shorter than 4 average gaps between payouts
const DROP_RATIO = 0.25;
const LOW_DAYS = 2;
const H = 3600e3;

const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const hours = (ms) => (ms / H).toFixed(ms < 10 * H ? 1 : 0) + 'h';

/**
 * @param {object} payouts parsed payouts.json
 * @param {number} now ms timestamp
 * @param {Set<string>} [hidden] firm names hidden on the site
 * @returns {{firm:string, type:string, severity:'high'|'medium', message:string}[]}
 */
function detect(payouts, now, hidden = new Set()) {
  const alerts = [];
  for (const [firm, f] of Object.entries(payouts.firms || {})) {
    if (hidden.has(firm)) continue;
    const wallets = (f.wallets || []).filter((w) => w.show !== false);
    if (!wallets.length) continue;
    const add = (type, severity, message) => alerts.push({ firm, type, severity, message });

    for (const w of wallets) {
      const at = Date.parse(w.lastSuccessAt);
      const label = `${w.label || w.role} (${w.chain} ${w.address.slice(0, 8)}…)`;
      if (w.error) add('wallet_stale', 'medium', `${label}: indexer error: ${w.error}`);
      else if (!Number.isFinite(at) || now - at > STALE_H * H)
        add('wallet_stale', 'medium', `${label}: not indexed for ${Number.isFinite(at) ? hours(now - at) : 'ever'}`);
    }

    const payoutWallets = wallets.filter((w) => w.role === 'payout');
    if (!payoutWallets.length) continue;
    const t = f.totals || {};
    const paid = t.paidOut || {};
    const count30 = t.payoutCount?.['30d'] || 0;
    const avg7 = (paid['7d'] || 0) / 7;

    // Measure the pause from when the data was indexed, so a stale file
    // shows up as wallet_stale, not as a payout pause.
    const seen = Math.min(now, ...payoutWallets.map((w) => Date.parse(w.lastSuccessAt)).filter(Number.isFinite));
    const last = Date.parse(t.lastPayout);
    if (count30 > 0 && Number.isFinite(last) && Number.isFinite(seen)) {
      const limit = Math.max(PAUSE_MIN_H * H, PAUSE_GAPS * (30 * 24 * H) / count30);
      if (seen - last > limit)
        add('payout_pause', 'high', `No trader payout for ${hours(seen - last)} (usual gap ${hours((30 * 24 * H) / count30)}, ${count30} payouts in 30d)`);
    }

    if (avg7 > 0 && (paid['24h'] ?? 0) < DROP_RATIO * avg7)
      add('payout_drop', 'medium', `Paid ${usd(paid['24h'] || 0)} in 24h vs ${usd(avg7)}/day 7d average`);

    const hasBalances = wallets.some((w) => w.balances && Object.keys(w.balances).length);
    if (avg7 > 0 && hasBalances && typeof t.reserves === 'number' && t.reserves < LOW_DAYS * avg7)
      add('hot_balance_low', 'medium', `Tracked hot wallets hold ${usd(t.reserves)} = ${(t.reserves / avg7).toFixed(1)} days of 7d-average payouts (cold reserves not indexed)`);

    for (const key of ['selfReport', 'defillama']) {
      const c = f.checks?.[key];
      if (c && c.ok === false)
        add('reconciliation_mismatch', 'high', `${key}: ours ${usd(c.ours)} vs reported ${usd(c.reported)} (${c.diffPct}%) for ${c.from}…${c.to}`);
    }
  }
  return alerts.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
}

function report(alerts, generatedAt) {
  const head = `## Payout Watch\n\nData from payouts.json (generated ${generatedAt || 'unknown'}).\n\n`;
  if (!alerts.length) return head + 'All clear: no anomalies.\n';
  const rows = alerts.map((a) => `| ${a.severity === 'high' ? '🔴' : '🟠'} ${a.severity} | ${a.firm} | \`${a.type}\` | ${a.message.replace(/\|/g, '\\|')} |`);
  return head + `${alerts.length} alert(s).\n\n| Severity | Firm | Check | Detail |\n|---|---|---|---|\n${rows.join('\n')}\n`;
}

if (require.main === module) {
  const dir = __dirname;
  const payouts = JSON.parse(fs.readFileSync(path.join(dir, 'payouts.json'), 'utf8'));
  const firms = JSON.parse(fs.readFileSync(path.join(dir, 'firms.json'), 'utf8'));
  const list = Array.isArray(firms) ? firms : Object.values(firms).flat().filter((x) => x && x.name);
  const hidden = new Set(list.filter((x) => x.hidden).map((x) => x.name));
  const alerts = detect(payouts, Date.now(), hidden);
  process.stdout.write(process.argv.includes('--json') ? JSON.stringify(alerts, null, 2) + '\n' : report(alerts, payouts.generatedAt));
}

module.exports = { detect, report };
