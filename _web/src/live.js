import db from './client/firms.json';
import pay from './client/payouts.json';
import chains from './client/chains.json';
import hyper from './client/hypernova.json';
import dune from './client/dune.json';
import foxify from './client/foxify.json';
import balance from './client/balance.json';
import buyback from './client/buyback.json';
import vanta from './client/vanta.json';
import vault from './client/vault.json';
import recent from './client/recent.json';
import faqLive from './client/faq.json';
import { baseSplit, tracking, factTags } from './facts.js';

const n0 = (n) => Math.round(n).toLocaleString('en-US');
const usd = (n) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}K` : `$${n0(n)}`);
const big = (n) => (n >= 1e3 && n < 1e4 ? `$${(n / 1e3).toFixed(1)}K` : usd(n));
const signed = (n) => (n < 0 ? '−' : '') + usd(Math.abs(n));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (v) => { const d = new Date(v); return { md: `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`, y: d.getUTCFullYear() }; };
const full = (v) => `${day(v).md}, ${day(v).y}`;
const time = (v) => `${full(v)}, ${new Date(v).toISOString().slice(11, 16)} UTC`;
const span = (a, b) => (day(a).y === day(b).y ? `${day(a).md} to ${full(b)}` : `${full(a)} to ${full(b)}`);
const till = pay.generatedAt, from = new Date(Date.parse(till) - 30 * 864e5);
const period = span(from, till);
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const addrUrl = (w) => chains[w.chain].addressUrl.replace('{address}', w.address);
const txUrl = (w, h) => chains[w.chain].txUrl.replace('{hash}', h);
const ext = (h, t) => `<a href="${h}" target="_blank" rel="noopener">${t}</a>`;

const speed = (s = '') => {
  if (/^(instant|~?\d+\s*s|~?seconds)$/i.test(s.trim())) return 'Instant';
  const h = s.match(/(\d+)\s*h\b/i), d = s.match(/(\d+)\s*(business\s+)?days?\b/i);
  const hours = h ? +h[1] : /^weekly$/i.test(s.trim()) ? 168 : d ? d[1] * 24 : null;
  return hours === null ? '' : hours <= 24 ? 'Within 24h' : 'Scheduled';
};
const target = (s) => (!s ? '' : /^none/i.test(s) ? 'None' : `${s.match(/[\d.]+/)?.[0]}%`);
const price = (s) => (/^(no\b|coming soon|tbc|n\/a)/i.test(s || '') ? '' : (s || '').match(/\$[\d,]+/)?.[0] || '');
const split = (s) => {
  const p = [...s.matchAll(/([\d.]+)\s*%/g)].map((m) => +m[1]);
  return p.length ? { split: `${Math.max(...p)}%`, upTo: /up to/i.test(s) || p.length > 1 } : { split: s, upTo: false };
};
const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const row = (cat) => (f) => ({
  name: f.name, ini: initials(f.name), badge: f.discount || '', best: f.bestFor?.label || '', chain: f.chain || '', ...split(f.split),
  price: price(f.price100k), speed: speed(f.payoutSpeed), target: target(f.profitTarget), dd: f.maxDrawdown || '', cat,
  baseSplit: baseSplit(f.split), tracking: tracking(f),
  verified: f.payoutsVerified === 'Yes', url: f.website, max: f.maxAccount, hidden: !!f.hidden, code: f.discountCode || undefined,
});
const all = [...db.propFirms.map(row('onchain')), ...db.cryptoPropFirms.map(row('offchain')), ...db.predictionMarketFirms.map(row('prediction'))];
export const firms = all.filter((f) => !f.hidden);
export const anyFirm = (name) => all.find((f) => f.name === name);

const order = { onchain: 0, prediction: 1, offchain: 2 };
export const codes = firms.filter((f) => f.badge).sort((a, b) => order[a.cat] - order[b.cat]).map((f) => {
  const [, off, note] = f.badge.match(/^(\d+)%\s*(.*)$/);
  return { ...f, off: +off, note: note === 'off' ? undefined : note };
});
const offer = (f) => (f.code ? `${f.badge} with code ${f.code}` : `${f.badge} through our link`);
export const review = (f) => {
  const x = anyFirm(f.name);
  if (!x) return f;
  const raw = [...db.propFirms, ...db.cryptoPropFirms, ...db.predictionMarketFirms].find((r) => r.name === f.name);
  return { ...f, tags: factTags(f.tags, raw), text: f.text.replace('{lifetime}', () => usd(hyper.lifetime.payoutsUsd)), url: x.url, offer: x.badge && (x.code ? `${x.badge} with code` : `${x.badge} through our link`), code: x.code };
};

const paidList = firms.filter((f) => f.verified && pay.firms[f.name]).map((f) => ({ name: f.name, sum: pay.firms[f.name].totals.paidOut['30d'] })).filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
// Vanta's 30 days come from its own ledger, not from a wallet we index, so the row is marked and never the big number.
// Old data leaves the list, or it would stand next to newer figures for the same 30 days
const ledger = Date.parse(till) - Date.parse(vanta.updatedAt) < 3 * 864e5 ? [{ name: 'Vanta Trading', sum: vanta.onchain['30d'].usd, ledger: true }] : [];
export const payouts = [...paidList, ...ledger.filter((x) => firms.some((f) => f.name === x.name) && !paidList.some((p) => p.name === x.name))].sort((a, b) => b.sum - a.sum).map((x) => ({ name: x.name, value: big(x.sum), share: Math.min(1, Math.max(x.sum / paidList[0].sum, 6 / 216)), ledger: x.ledger }));

export const faq = faqLive;
export const updated = new Date(till).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const money = (n) => (n >= 1e6 ? { sum: usd(n), n: +(n / 1e6).toFixed(2), pre: undefined, suf: undefined }
  : n >= 1e4 ? { sum: usd(n), n: Math.round(n / 1e3), pre: '$', suf: 'K' } : { sum: big(n), n: undefined, pre: undefined, suf: undefined });
// the firm with the highest 30-day payouts, for the big number on the homepage card (one firm, not a sum)
export const paidTop = { name: paidList[0].name, ...money(paidList[0].sum) };
const paidOf = (name) => {
  const { totals: t, wallets } = pay.firms[name];
  const ws = wallets.filter((w) => w.role === 'payout' && w.largestPayout30d);
  const top = ws.sort((a, b) => b.largestPayout30d.amount - a.largestPayout30d.amount)[0];
  return { t, top, main: wallets.find((w) => w.role === 'payout') };
};
const withStats = (stats, map) => stats.map((s) => (map[s[0]] ? map[s[0]](s) : s));
const paid = (p) => {
  const { t, top, main } = paidOf(p.name);
  return { ...p.paid, ...money(t.paidOut['30d']), note: `${p.paid.note.split('. ')[0]}. ${period}, updated ${day(till).md}.`, stats: withStats(p.paid.stats, {
    'Lifetime paid': (s) => [s[0], usd(t.paidOut.lifetime)],
    'Payouts, 30 days': (s) => [s[0], n0(t.payoutCount['30d']), `${n0(t.payoutCount.lifetime)} lifetime`],
    'Recipients, 30 days': (s) => [s[0], n0(t.uniqueRecipients['30d']), `${n0(t.uniqueRecipients.lifetime)} lifetime`],
    'Median payout': (s) => [s[0], usd(main.medianPayout30d)],
    'Largest, 30 days': (s) => (top ? [s[0], usd(top.largestPayout30d.amount), ...(s[3] ? ['', txUrl(top, top.largestPayout30d.hash)] : [])] : [s[0], '$0']),
  }) };
};
const pct = (n) => `${Math.abs(n).toFixed(1)}%`;
const agree = (name) => {
  const { selfReport: a, defillama: b } = pay.firms[name].checks || {};
  if (!a) return '';
  const head = `Cross-checked over ${a.days} complete days (${full(a.from)} to ${full(a.to)}): `;
  const who = `${name}’s own payout stats`, plus = name === 'Propr' ? ' (traders plus affiliates)' : '';
  if (a.ok) return `${head}matches ${who}${plus} within ${pct(a.diffPct)}${b?.ok ? ` and DefiLlama${plus} within ${pct(b.diffPct)}` : ''}.`;
  return `${head}differs from ${who} ($${n0(a.reported)} listed, $${n0(a.ours)} onchain, ${a.diffPct > 0 ? '+' : '−'}${pct(a.diffPct)}).`;
};
// Live figures replace review text found by its wording. `found` records which wordings are still there, see firmPage
const found = new Map();
const mark = (t, ok) => { found.set(t, found.get(t) || ok); return ok; };
const inSection = (sections, id, fn) => mark(`section ${id}`, sections.some((s) => s[0] === id)) ? sections.map((s) => (s[0] === id ? [s[0], s[1], s[2].map(fn)] : s)) : sections;
const has = (b, t) => mark(t, !!b.html?.replace(/\u2011/g, '-').includes(t));
const swap = (s, re, to) => { mark(`${re} in "${s.slice(0, 40)}"`, re.test(s)); return s.replace(re, to); };

// the charts on the Hypernova page, all from Hypernova's public stats so fees and payouts share one source
const MARKET = { XYZ100: 'Nasdaq 100 (XYZ100)', GOLD: 'Gold', SILVER: 'Silver', CL: 'Crude oil (CL)' };
const hyperCharts = () => {
  const { days, lifetime, topMarkets } = hyper;
  const sum = (k) => days.reduce((a, d) => a + d[k], 0);
  const top = Math.max(...days.map((d) => d.payoutUsd)), step = [25e3, 5e4, 1e5, 25e4, 5e5, 1e6].find((s) => top / s <= 4) || 5e6;
  const max = Math.ceil(top / step) * step, y = (n) => (n / max).toFixed(4);
  const group = (t, fees, paid) => ({ t, note: `$${(paid / fees).toFixed(2)} paid out for every $1 of fees`,
    rows: [['Fees collected', fees, true], ['Paid to traders', paid]].map(([name, n, isFees]) => ({ t: name, usd: usd(n), fees: isFees, s: (n / Math.max(fees, paid)).toFixed(4) })) });
  return {
    note: `From Hypernova’s own stats, updated ${full(hyper.updatedAt)}.`,
    daily: {
      sum: `${usd(sum('payoutUsd'))} in ${n0(sum('payoutCount'))} payouts over ${days.length} days`,
      ticks: Array.from({ length: max / step + 1 }, (_, i) => ({ y: y(i * step), label: i ? `$${i * step / 1e3}K` : '$0' })),
      bars: days.map((d) => ({ date: day(d.date).md, usd: `$${n0(d.payoutUsd)}`, count: d.payoutCount, y: y(d.payoutUsd) })),
    },
    money: [group(`Last ${days.length} days`, sum('revenueUsd'), sum('payoutUsd')), group('All time', lifetime.revenueUsd, lifetime.payoutsUsd)],
    markets: topMarkets.map((m) => ({ t: MARKET[m.symbol] || m.symbol, pct: `${m.sharePct.toFixed(1)}%`, s: (m.sharePct / 100).toFixed(4) })),
  };
};

const own = {
  Hypernova(p) {
    const w = pay.firms.Hypernova.wallets, box = w.find((x) => x.role === 'payout'), res = w.find((x) => x.role === 'reserve');
    const cash = (x) => Object.values(x.balances).reduce((a, b) => a + b, 0);
    const total = cash(box) + cash(res), rate = pay.firms.Hypernova.totals.paidOut['7d'] / 7, f = dune.funnel, l = hyper.lifetime;
    const share = (a, b, k = 0) => `${(a / b * 100).toFixed(k)}%`;
    return {
      charts: hyperCharts(),
      onchain: { ...p.onchain, note: `Data from Arbitrum, ${time(till)}.`, recent: recent.map(([a, t, v]) => [short(a), t, v]),
        funnel: [
          { t: 'Evaluations bought', n: dune.evalAccounts },
          { t: 'Passed', n: dune.passedEvals, note: `${share(dune.passedEvals, dune.evalAccounts)} of evaluations` },
          { t: 'Paid out', n: f.paidFundedAccounts, note: `${share(f.paidFundedAccounts, dune.evalAccounts, 1)} of evaluations, ${share(f.paidFundedAccounts, dune.passedEvals)} of passed` },
        ],
        foot: `By wallet: <strong>${n0(f.paidWallets)}</strong> of ${n0(f.wallets)} ever paid (${share(f.paidWallets, f.wallets)}) · <strong>${n0(f.upAfterFees)}</strong> (${share(f.upAfterFees, f.wallets)}) got back more than they paid in fees (${n0(f.upAfterListFees)} if free promo accounts count at list price).`,
      },
      sections: inSection(inSection(p.sections, 'overview', (b) => (has(b, 'public stats page shows') ? { html: `Hypernova’s public stats page shows ${usd(l.payoutsUsd)} in lifetime payouts to ${n0(l.payoutRecipients)} traders and ${n0(l.fundedUsers)} funded accounts (as of ${full(hyper.updatedAt)}).` } : b)), 'reserves', (b) => (
        has(b, 'payout reserve') ? { html: `<strong>USDC reserves</strong> <strong>${usd(total)}</strong> (payout reserve ${ext(`https://arbiscan.io/address/${res.address}`, short(res.address))} ${usd(cash(res))}, payout vault ${ext(`https://arbiscan.io/address/${box.address}`, short(box.address))} ${usd(cash(box))})${rate > 0 ? ` · covers <strong>${(total / rate).toFixed(1)} days</strong> of payouts at the 7\u2011day average (${usd(rate)}/day)` : ''}` }
          : has(b, 'Snapshot as of') ? { html: `Snapshot as of ${time(till)}; balances change many times an hour. Reserve wallet, last 30 days: ${usd(res.in30d)} in, ${usd(res.out30d)} out (net ${signed(res.in30d - res.out30d)}). Hypernova tops the vault up from the reserve, so a low vault balance alone does not mean payouts stop.` } : b)),
    };
  },
  Propr(p) {
    return { sections: inSection(p.sections, 'payouts', (b) => (
      has(b, 'Referral and affiliate') ? { html: `Referral and affiliate commissions, ${period}: <strong>${usd(pay.firms.Propr.totals.affiliatePaid['30d'])}</strong>. Not counted as trader payouts.` }
        : has(b, 'Cross-checked') ? { html: agree('Propr') } : b)) };
  },
  'Carrot Funding'(p) {
    const w = pay.firms['Carrot Funding'].wallets.filter((x) => x.role === 'payout');
    const cols = [['0x4aab', 'hyperevm'], ['0x4aab', 'arbitrum'], ['0x77f2', 'hyperevm'], ['0x77f2', 'arbitrum']].map(([a, c]) => w.find((x) => x.chain === c && x.address.startsWith(a)));
    if (cols.some((x) => !x)) return {};
    const line = (t, fn) => [t, ...cols.map(fn)];
    const rows = [
      line('Paid, 30 days', (x) => usd(x.paidOut['30d'])), line('Lifetime', (x) => usd(x.paidOut.lifetime)),
      line('Payouts, 30 days', (x) => n0(x.payoutCount['30d'])), line('Payouts, lifetime', (x) => n0(x.payoutCount.lifetime)),
      line('Recipients, 30 days', (x) => n0(x.uniqueRecipients['30d'])), line('Recipients, lifetime', (x) => n0(x.uniqueRecipients.lifetime)),
      line('Median, 30 days', (x) => usd(x.medianPayout30d)),
      line('Largest, 30 days', (x) => (x.largestPayout30d ? ext(txUrl(x, x.largestPayout30d.hash), usd(x.largestPayout30d.amount)) : '—')),
    ];
    return { sections: inSection(p.sections, 'transparency', (b) => (b.table ? { table: { ...b.table, rows } }
      : has(b, 'Rolling 30 days') ? { html: swap(b.html, /^Rolling 30 days, .*?\. Wallets/, `Rolling 30 days, ${period}. Wallets`) }
        : has(b, 'Cross-checked') ? { html: agree('Carrot Funding') } : b)) };
  },
  'Vanta Trading'(p) {
    const usdExact = (n) => `$${n0(n)}`, neg = (n) => (n < 0 ? '−' : '') + usdExact(Math.abs(n));
    const { onchain: o, allRails } = vanta, t = balance.treasury, acct = (a) => `https://taostats.io/account/${a}`;
    const li = (s) => {
      const at = (t) => mark(t, s.startsWith(t));
      if (at('<strong>Reserve:')) return swap(s, /<\/strong> .*? UTC,/, `</strong> ${usdExact(+balance.totalUsd)}, or ${(+balance.totalTao).toFixed(2)} TAO at $${balance.taoUsd} per TAO. As of ${time(balance.updatedAt)},`);
      if (at('<strong>Onchain payouts:')) return `<strong>Onchain payouts:</strong> ${usdExact(o['7d'].usd)} in 7 days (${n0(o['7d'].count)} payouts), ${usdExact(o['30d'].usd)} in 30 days (${n0(o['30d'].count)}) and ${usdExact(o.lifetime.usd)} since ${full(vanta.firstPayout)} (${n0(o.lifetime.count)}). As of ${time(vanta.updatedAt)}, ${ext('https://www.vantatrading.io/rewards', 'Vanta’s ledger')}`;
      if (at('<strong>With bank payouts:')) return swap(s, /<\/strong> .*?, 20\d\d,/, `</strong> ${usdExact(allRails.usd)} all time as of ${full(vanta.updatedAt)},`);
      if (at('<strong>Lifetime buybacks:')) return swap(s, /<\/strong> .*?, 20\d\d,/, `</strong> ${usdExact(buyback.buybackValueUsd)} as of ${full(buyback.updatedAt)},`);
      if (at('<strong>Vault value:')) return swap(s, /<\/strong> .*?, 20\d\d,/, `</strong> ${usdExact(vault.accountValueUsd)} as of ${full(vault.asOf)},`);
      if (at('<strong>Vault PnL:')) return `<strong>Vault PnL:</strong> ${neg(vault.pnlAllTimeUsd)} all time, ${neg(vault.pnl30dUsd)} in 30 days. Leader commission is ${Math.round(vault.leaderCommission * 100)}%`;
      return s;
    };
    return {
      paid: { ...p.paid, ...money(o['30d'].usd), note: `Payouts from Vanta’s own ledger, ${full(vanta.updatedAt)}. Balances from Taostats, ${full(balance.updatedAt)}, not a payout guarantee.`, stats: withStats(p.paid.stats, {
        'Last 7 days': (s) => [s[0], usd(o['7d'].usd), `${n0(o['7d'].count)} payouts`],
        'All time': (s) => [s[0], usd(o.lifetime.usd), `${n0(o.lifetime.count)} payouts`],
        'With bank payouts': (s) => [s[0], usd(allRails.usd), 'all time'],
        Reserve: (s) => [s[0], usd(+balance.totalUsd), `${n0(+balance.totalTao)} TAO`, s[3]],
        // no treasury figure until the first refresh that reads it
        Treasury: (s) => (t ? [s[0], usd(+t.totalUsd), `${Math.round(t.sn8AlphaUsd / t.totalUsd * 100)}% own token`, s[3]] : ['Lifetime buybacks', usd(buyback.buybackValueUsd), '', 'https://www.vantanetwork.io/tokenomics']),
      }) },
      sections: inSection(inSection(p.sections, 'figures', (b) => (b.ul ? { ul: b.ul.map(li) }
        : has(b, 'owner wallet holds') ? (t ? { html: swap(b.html, /It is not payout cover/, `It held ${usdExact(+t.totalUsd)} on ${full(t.updatedAt)}, ${usdExact(+t.sn8AlphaUsd)} of it in Vanta’s own alpha token. It is not payout cover`) } : b) : b)),
      'payouts', (b) => (has(b, 'Vanta reported') ? { html: swap(b.html, /Vanta reported .*?, 20\d\d/, `Vanta reported ${usd(allRails.usd)} paid as of ${full(vanta.updatedAt)}`) } : b)),
    };
  },
  'FUNDED by FOXIFY'(p) {
    const { month: m, lifetime: l } = foxify;
    const rows = [['Trading volume', usd(m.volumeUsd), usd(l.volumeUsd)], ['Trading fees', usd(m.feesUsd), usd(l.feesUsd)], ['Trades', n0(m.trades), n0(l.trades)], ['Funded journeys', n0(m.journeys), n0(l.journeys)]];
    return { sections: inSection(p.sections, 'activity', (b) => (b.table ? { table: { ...b.table, rows } } : has(b, 'public stats API') ? { html: swap(b.html, /Updated [A-Z][a-z]{2} \d+, \d{4}/, `Updated ${full(foxify.updatedAt)}`) } : b)) };
  },
};

export const firmPage = (p) => {
  const f = anyFirm(p.name);
  if (!f) return p;
  const o = { ...p, small: f.badge ? offer(f) : /^\d+%/.test(p.small || '') ? undefined : p.small };
  if (f.verified && pay.firms[p.name] && p.paid.stats.some((s) => s[0] === 'Lifetime paid')) o.paid = paid(p);
  if (!own[p.name]) return o;
  found.clear();
  const out = { ...o, ...own[p.name](o) };
  const lost = [...found].filter(([, ok]) => !ok).map(([t]) => t);
  if (lost.length) throw new Error(`${p.name}: the review no longer has the text that live figures replace: ${lost.join(' | ')}. Put it back or update src/live.js, or old figures stay on the page`);
  return out;
};
