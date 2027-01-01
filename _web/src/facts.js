// Terms that appear both in firms.json and in the text we write by hand. firms.json is the only source:
// tags and "Compare alternatives" cards are built from it, and factProblems() finds reviews that say something else
const nums = (s) => [...String(s ?? '').matchAll(/(\d[\d.]*)\s*%/g)].map((m) => +m[1]);
const range = (s) => [...String(s ?? '').matchAll(/([\d.]+)(?=\s*%|\s*[-–]\s*[\d.]+\s*%)/g)].map((m) => +m[1]);
const same = (s) => String(s).replace(/[\u2010-\u2015]/g, '-').replace(/\u2060/g, '').replace(/\u00a0/g, ' ').trim().toLowerCase();
const money = (s) => +String(s).replace(/[$,]/g, '').replace(/([\d.]+)K$/i, (_, n) => n * 1e3).replace(/([\d.]+)M$/i, (_, n) => n * 1e6);

// "80% (90% add-on)" -> "80%", "Up to 95%" -> "Up to 95%": what a trader gets without paying for an extra
export const baseSplit = (s) => (/^up to/i.test(s) || !nums(s).length ? s : `${nums(s)[0]}%`);
export const tracking = (f) => ({ Yes: 'Live', 'Work in progress': 'In progress' }[f.payoutsVerified] || 'None yet');
// "Max $300,000 funded" keeps its last word, the split and the amount come from firms.json
export const factTags = (tags, f) => tags.map((t) => {
  if (/%.*split/.test(t)) return f.split.replace(/^(up to )?([\d.]+%)/i, '$1$2 split').replace('add-on', 'add\u2011on');
  return t.replace(/^(Max|Up to) \$[\d.,]+[KM]?/, () => `Max ${f.maxAccount}`);
});

const texts = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);
const COLS = [[/target/i, 'profitTarget'], [/^daily loss/i, 'dailyDrawdown'], [/max (loss|drawdown)|^drawdown/i, 'maxDrawdown']];
// plans that firms.json leaves out on purpose: limited releases next to the regular ones
const SIDE_PLANS = { Breakout: ['Spark'] };

/** What a review says differently from the firm's entry in firms.json. @returns {string[]} */
export const factProblems = (f, page) => {
  const out = [], say = (field, text) => out.push(`${f.name}: ${field} is "${f[field]}" in firms.json, but ${text}`);
  const all = same(texts([page.title, page.desc, page.lead, page.verdict, page.paid, page.terms, page.sections]).join(' ')).replace(/<[^>]+>/g, '');
  const says = (n, unit) => new RegExp(`(^|[^\\d.])${String(n).replace('.', '\\.')}(\\s*-\\s*[\\d.]+)?${unit}`).test(all);

  const amounts = [...all.matchAll(/\$[\d.,]*\d[km]?/g)].map((m) => money(m[0]));
  if (!amounts.includes(money(f.maxAccount))) say('maxAccount', 'the review never says that amount');
  const price = f.price100k?.match(/\$[\d,]+/)?.[0];
  if (price && !amounts.includes(money(price))) say('price100k', 'the review never says that price');

  for (const t of page.terms) {
    if (/profit split/.test(t.t) && !nums(f.split).includes(nums(t.v)[0])) say('split', `the key terms say ${t.v}`);
    if (/^max (account|total funding|funded|allocation|demo capital)/.test(t.t) && money(t.v) !== money(f.maxAccount)) say('maxAccount', `the key terms say ${t.v}`);
    if (t.t === 'payout time') {
      const [, n, u] = t.v.match(/(\d+)\s*([a-z])/i), [, m, w] = f.payoutSpeed.match(/(\d+)\s*([a-z])/i) || [];
      if (n !== m || u !== w) say('payoutSpeed', `the key terms say ${t.v}`);
    }
  }
  for (const [k, v] of page.paid.stats) {
    const field = { 'Payout speed': 'payoutSpeed', 'Rules onchain': 'rulesOnchain' }[k];
    if (field && same(v) !== same(f[field])) say(field, `the card at the top says ${v}`);
  }

  // every plan in a table of rules must be inside the range that firms.json gives, and the ends of that range must be in the table
  const seen = {};
  const cell = (field, plan, v) => {
    const n = nums(v), r = range(f[field]);
    if (!n.length || SIDE_PLANS[f.name]?.includes(plan)) return;
    (seen[field] ||= []).push(...range(same(v)));
    if (Math.max(...n) > Math.max(...r) || Math.max(...n) < Math.min(...r)) say(field, `the table says ${v} for ${plan}`);
  };
  for (const b of page.sections.flatMap((s) => s[2])) {
    const { head, rows } = b.table || b;
    if (!head || !rows) continue;
    head.forEach((h, i) => { const c = i && COLS.find(([re]) => re.test(h)); if (c) rows.forEach((r) => cell(c[1], r[0], r[i])); });
    rows.forEach((r) => { const c = !head[0] && COLS.find(([re]) => re.test(r[0])); if (c) r.slice(1).forEach((v, i) => cell(c[1], head[i + 1], v)); });
  }
  for (const k of ['split', 'profitTarget', 'dailyDrawdown', 'maxDrawdown']) {
    for (const n of range(f[k])) {
      if (seen[k] ? !seen[k].includes(n) : !says(n, '\\s*%')) say(k, seen[k] ? `no plan in the table has ${n}%` : `the review never says ${n}%`);
    }
  }
  return out;
};
