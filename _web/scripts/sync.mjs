// Reads the data files in the repository root and writes a checked copy to src/client, which the pages import.
// Runs before every build (npm run build). A file that fails a check stops the build, so the live site keeps its last good version.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { factProblems } from '../src/facts.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '../..'), OUT = path.join(HERE, '../src/client');
const JSONS = ['firms', 'payouts', 'chains', 'hypernova', 'dune', 'propr', 'foxify', 'balance', 'buyback', 'vanta', 'vault'];
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const slugOf = (n) => n.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');

// plain text with curly quotes, non-breaking hyphens and spaces
const ent = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;|&rsquo;/g, "'").replace(/&nbsp;/g, ' ').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const plain = (s) => {
  let open = true;
  return ent(s.replace(/<!--[\s\S]*?-->|<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    .replace(/'/g, '’').replace(/"/g, () => ((open = !open) ? '”' : '“'))
    .replace(/(?<![\w\u2011-])([A-Za-z0-9]{1,3})-(?=\w)/g, '$1\u2011')
    .replace(/(?<![\w’])(a|A|an) (?=\S)/g, '$1\u00a0');
};
const text = (s) => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Questions come from faq.json by way of the generated index.html: build.js fills in the answers that depend on firms.json
const readFaq = (html) => {
  const q = [...html.matchAll(/<details[^>]*>([\s\S]*?)<\/details>/g)].map(([, d]) => {
    const t = d.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
    return t && [plain(t[1]), [...d.slice(t.index + t[0].length).matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => text(m[1])).filter(Boolean)];
  }).filter(Boolean);
  must(q.length >= 5 && q.every(([a, b]) => a && b.length), 'index.html: could not read the FAQ');
  return q;
};
// Latest Hypernova payouts exist only in the generated page
const readRecent = (html) => {
  const a = html.indexOf('Latest trader payouts'), z = html.indexOf('hn-funnel');
  const list = [...html.slice(Math.max(0, a - 600), z).matchAll(/(\$[\d.,KM]+)<[^$]{0,900}?\/address\/(0x[0-9a-fA-F]{40})[^$]{0,900}?\/tx\/0x[0-9a-f]+[^$]{0,200}?([A-Z][a-z]{2} \d+, \d\d:\d\d UTC)/g)].map((m) => [m[2], m[3], m[1]]);
  must(a > 0 && list.length >= 5, 'firms/hypernova.html: could not read the latest payouts');
  return list.slice(0, 8);
};

const check = (d) => {
  const list = [...d.firms.propFirms, ...d.firms.cryptoPropFirms, ...d.firms.predictionMarketFirms], shown = list.filter((f) => !f.hidden);
  must(shown.length >= 8, `firms.json: only ${shown.length} visible firms`);
  must(new Set(list.map((f) => slugOf(f.name))).size === list.length, 'firms.json: the same firm twice');
  for (const f of shown) {
    must(f.name && f.split && f.bestFor?.label, `${f.name}: "split" or "bestFor.label" is missing`);
    must(/^https:\/\//.test(f.website || ''), `${f.name}: "website" must start with https://`);
    must(!f.discount || /^\d+%/.test(f.discount), `${f.name}: "discount" must start with a percentage`);
    must(!f.discountCode || /^[\w-]+$/.test(f.discountCode), `${f.name}: unexpected characters in "discountCode"`);
  }
  must(!Number.isNaN(Date.parse(d.payouts.generatedAt)), 'payouts.json: no "generatedAt"');
  for (const f of shown.filter((x) => x.payoutsVerified === 'Yes')) {
    const p = d.payouts.firms[f.name];
    if (!p) { console.warn(`! ${f.name}: payoutsVerified is "Yes", but payouts.json has no data yet`); continue; }
    must(num(p.totals.paidOut['30d']) && num(p.totals.paidOut.lifetime) && num(p.totals.payoutCount['30d']) && num(p.totals.uniqueRecipients['30d']), `${f.name}: payouts.json has no totals`);
    for (const w of p.wallets) must(/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(w.address) && d.chains[w.chain], `${f.name}: unexpected wallet address or chain`);
  }
  must([d.dune.evalAccounts, d.dune.passedEvals, d.dune.funnel.paidFundedAccounts, d.hypernova.lifetime.payoutsUsd, d.foxify.month.volumeUsd, +d.balance.totalUsd, d.buyback.buybackValueUsd, d.vault.accountValueUsd,
    ...['7d', '30d', 'lifetime'].map((w) => d.vanta.onchain[w].usd), d.vanta.allRails.usd, ...(d.balance.treasury ? [+d.balance.treasury.totalUsd, +d.balance.treasury.sn8AlphaUsd] : [])].every(num), 'a stats snapshot has something other than numbers');
  return shown;
};

try {
  const d = Object.fromEntries(JSONS.map((n) => { try { return [n, JSON.parse(read(n + '.json'))]; } catch (e) { throw new Error(`${n}.json: ${e.message}`); } }));
  const shown = check(d);
  // a review that disagrees with firms.json stops a pull request (STRICT=1), but never holds back a payout update
  const wrong = [];
  for (const f of shown) {
    const file = path.join(HERE, `../src/firms/${slugOf(f.name)}.js`);
    if (fs.existsSync(file)) {
      const page = (await import(pathToFileURL(file))).default;
      wrong.push(...factProblems(f, page));
      // a verdict link with a typographic hyphen or space leads to a different address than the firm's website
      const typo = /[\u2010-\u2015\u00a0\u2060]/;
      const ascii = (u) => String(u).replace(/[\u2010-\u2015]/g, '-').replace(/[\u00a0\u2060]/g, '');
      for (const b of (page.sections || []).flatMap((sec) => sec[2] || [])) {
        const u = b.verdict?.url;
        if (typeof u !== 'string') continue;
        if (typo.test(u)) wrong.push(`${f.name}: the verdict link "${u}" contains a typographic character`);
        else if (u !== f.website && ascii(u) === ascii(f.website)) wrong.push(`${f.name}: the verdict link "${u}" differs from firms.json website "${f.website}"`);
      }
    }
  }
  for (const w of wrong) console.warn(`! ${w}`);
  must(!process.env.STRICT || !wrong.length, `${wrong.length} terms differ between firms.json and the reviews, see above. Check the firm's own site, then correct the wrong side`);
  d.faq = readFaq(read('index.html'));
  d.recent = readRecent(read('firms/hypernova.html'));
  fs.mkdirSync(OUT, { recursive: true });
  for (const [n, v] of Object.entries(d)) fs.writeFileSync(path.join(OUT, n + '.json'), JSON.stringify(v, null, 1) + '\n');
  console.log(`Data: ${shown.length} firms, payouts as of ${d.payouts.generatedAt.slice(0, 16).replace('T', ' ')} UTC`);
  for (const f of shown) {
    const s = slugOf(f.name);
    if (!fs.existsSync(path.join(HERE, `../src/firms/${s}.js`))) console.log(`  ${f.name}: no review in src/firms/${s}.js, the page shows the facts from firms.json`);
    if (!['webp', 'png', 'svg', 'jpg'].some((x) => fs.existsSync(path.join(HERE, `../public/img/firms-bw/${s}.${x}`)))) console.log(`  ${f.name}: no logo in public/img/firms-bw/${s}.webp, the site shows initials`);
  }
} catch (e) { console.error(`Data check failed. ${e.message}`); process.exit(1); }
