#!/usr/bin/env node
/**
 * Decides whether freshly indexed payout data can go live without a person looking at it.
 *
 *   node payout-guard.js <published payouts.json>    compares it with payouts.json in this folder
 *
 * Prints one Markdown line per reason to hold the update, nothing when it is safe. Exit 0 both times;
 * any other exit means the check itself broke, which must also stop publishing.
 * Used by onchain-refresh.yml: no reasons -> commit to main, reasons -> a pull request.
 *
 * Holds when, for a firm shown on the site:
 *  - it lost its data, or has data for the first time
 *  - its lifetime total or payout count went down (they can only grow, unless wallets or rules changed)
 *  - it was paid over JUMP times its usual daily amount per day since the published data
 *  - its 30-day total fell by over DROP within a few days
 */
'use strict';
const fs = require('fs');
const path = require('path');

const JUMP = 5;            // times the firm's 30-day daily average
const JUMP_MIN_USD = 10e3; // small firms are lumpy: ignore jumps below this
const DROP = 0.3;
const DROP_MIN_30D = 30;   // payouts in 30 days, so a quiet firm does not trip it
const DROP_DAYS = 3;       // after a longer gap a fall can be real
const DAY = 864e5;

const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

/**
 * @param {object} before published payouts.json
 * @param {object} after new payouts.json
 * @param {Set<string>} [hidden] firm names hidden on the site
 * @returns {string[]} reasons to hold the update
 */
function reasonsToHold(before, after, hidden = new Set()) {
  const out = [];
  const ms = Date.parse(after.generatedAt) - Date.parse(before.generatedAt);
  if (!(ms >= 0)) return [`The new data (${after.generatedAt}) is not newer than the published data (${before.generatedAt})`];
  const days = Math.max(1, ms / DAY);
  const shown = (f) => f?.wallets?.some((w) => w.role === 'payout' && w.show !== false);

  for (const name of new Set([...Object.keys(before.firms), ...Object.keys(after.firms)])) {
    if (hidden.has(name)) continue;
    const a = before.firms[name], b = after.firms[name];
    if (!shown(a) && !shown(b)) continue;
    if (!shown(b)) { out.push(`${name}: its payout data is gone`); continue; }
    if (!shown(a)) { out.push(`${name}: payout data for the first time (${usd(b.totals.paidOut.lifetime)} lifetime)`); continue; }

    const [p, n] = [a.totals, b.totals];
    const nums = [n.paidOut['30d'], n.paidOut.lifetime, n.payoutCount['30d'], n.payoutCount.lifetime];
    if (!nums.every((x) => Number.isFinite(x) && x >= 0)) { out.push(`${name}: a total is missing or not a number`); continue; }
    const more = n.paidOut.lifetime - p.paidOut.lifetime, daily = p.paidOut['30d'] / 30;
    if (more < -1) out.push(`${name}: lifetime payouts fell from ${usd(p.paidOut.lifetime)} to ${usd(n.paidOut.lifetime)}`);
    if (n.payoutCount.lifetime < p.payoutCount.lifetime) out.push(`${name}: the number of payouts fell from ${p.payoutCount.lifetime} to ${n.payoutCount.lifetime}`);
    if (more > Math.max(JUMP_MIN_USD, JUMP * daily * days)) out.push(`${name}: ${usd(more)} in new payouts over ${days.toFixed(1)} days, against a usual ${usd(daily)} a day`);
    if (days <= DROP_DAYS && p.payoutCount['30d'] >= DROP_MIN_30D && n.paidOut['30d'] < (1 - DROP) * p.paidOut['30d'])
      out.push(`${name}: the 30-day total fell from ${usd(p.paidOut['30d'])} to ${usd(n.paidOut['30d'])}`);
  }
  return out;
}

if (require.main === module) {
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const list = Object.values(read(path.join(__dirname, 'firms.json'))).flat().filter((x) => x?.name);
  const hidden = new Set(list.filter((x) => x.hidden).map((x) => x.name));
  for (const r of reasonsToHold(read(process.argv[2]), read(path.join(__dirname, 'payouts.json')), hidden)) console.log(`- ${r}`);
}

module.exports = { reasonsToHold };
