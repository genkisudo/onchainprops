/**
 * What the first version of /payouts must do (issue #96). Reviewed by the owner before any code was written, so a
 * task that builds the page must not change this file. Run by scripts/check.sh after the site build.
 *
 * Skipped until _web/src/pages/payouts.astro exists, so other work is not blocked by a page nobody has started.
 *
 * The page marks its parts with data attributes, and is otherwise free in design and wording:
 *   <tr data-payouts-firm="Propr">                one row per firm with tracked payouts
 *     <td data-paid="24h|7d|30d|lifetime">        dollars paid to traders, such as $8,367, $155K or $5.28M
 *     <td data-recipients="30d">                  wallets paid in 30 days
 *     <time data-last-payout datetime="…">        last payout
 *   <time data-updated datetime="…">              when payouts.json was made
 *   <li data-untracked-firm="Breakout">           every other visible firm
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const skip = !fs.existsSync(path.join(ROOT, '_web/src/pages/payouts.astro')) && 'the page does not exist yet';

const db = JSON.parse(read('firms.json')), pay = JSON.parse(read('payouts.json')), chains = JSON.parse(read('chains.json'));
const visible = [...db.propFirms, ...db.cryptoPropFirms, ...db.predictionMarketFirms].filter((f) => !f.hidden).map((f) => f.name);
const wallets = (name) => (pay.firms[name]?.wallets ?? []).filter((w) => w.role === 'payout');
const tracked = visible.filter((n) => wallets(n).some((w) => w.show !== false));
const untracked = visible.filter((n) => !tracked.includes(n));

const unesc = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const text = (s) => unesc(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (s, name) => [...s.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((m) => unesc(m[1]));
/** @returns the page without scripts and styles, so only what a reader without JavaScript gets */
const page = () => read('_web/dist/payouts.html').replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/g, '');
const rows = (html) => html.match(/<tr\b[^>]*data-payouts-firm=[\s\S]*?<\/tr>/g) ?? [];
const rowOf = (html, name) => rows(html).find((r) => attr(r, 'data-payouts-firm')[0] === name) ?? assert.fail(`no row for ${name}`);
const cell = (row, name, key) => row.match(new RegExp(`<(\\w+)\\b[^>]*\\s${name}="${key}"[^>]*>([\\s\\S]*?)</\\1>`))?.[2]
  ?? assert.fail(`no ${name}="${key}" in the row of ${attr(row, 'data-payouts-firm')[0]}`);

/** Whether a shown amount such as $155K is the exact amount, rounded to the digits it shows */
const shows = (shown, exact) => {
  const m = shown.match(/^\$([\d,]+(?:\.(\d+))?)([KMB]?)$/);
  if (!m) return false;
  const unit = { '': 1, K: 1e3, M: 1e6, B: 1e9 }[m[3]];
  return Math.abs(Number(m[1].replace(/,/g, '')) * unit - exact) <= (unit / 10 ** (m[2]?.length ?? 0)) * 0.5001;
};

test('every firm with a tracked payout wallet has one row, ordered by the last 30 days', { skip }, () => {
  const names = rows(page()).map((r) => attr(r, 'data-payouts-firm')[0]);
  const by30 = (n) => pay.firms[n].totals.paidOut['30d'];
  assert.deepEqual(names, [...tracked].sort((a, b) => by30(b) - by30(a)));
});

test('each row shows what payouts.json says', { skip }, () => {
  const html = page();
  for (const name of tracked) {
    const row = rowOf(html, name), t = pay.firms[name].totals;
    for (const p of ['24h', '7d', '30d', 'lifetime']) {
      const shown = text(cell(row, 'data-paid', p));
      assert.ok(shows(shown, t.paidOut[p]), `${name}, ${p}: the page shows "${shown}", payouts.json has ${t.paidOut[p]}`);
    }
    assert.equal(text(cell(row, 'data-recipients', '30d')).replace(/,/g, ''), String(t.uniqueRecipients['30d']), `${name}: recipients in 30 days`);
    assert.ok(/<time\b[^>]*data-last-payout/.test(row) && attr(row, 'datetime').some((d) => Date.parse(d) === Date.parse(t.lastPayout)), `${name}: time of the last payout`);
  }
});

test('a reader can check each firm: its payout wallets link to the block explorer', { skip }, () => {
  const html = page();
  for (const name of tracked) for (const w of wallets(name).filter((x) => x.show !== false)) {
    const url = chains[w.chain].addressUrl.replace('{address}', w.address);
    const link = (html.match(/<a\b[^>]*>/g) ?? []).find((a) => attr(a, 'href')[0] === url);
    assert.ok(link, `${name}: no link to ${url}`);
    assert.match(attr(link, 'rel')[0] ?? '', /\bnoopener\b/, `${name}: rel="noopener" on ${url}`);
  }
});

test('every other visible firm is listed as not tracked, without a payout figure', { skip }, () => {
  const html = page();
  const items = [...html.matchAll(/<(\w+)\b[^>]*\sdata-untracked-firm="([^"]*)"[^>]*>([\s\S]*?)<\/\1>/g)];
  assert.deepEqual(items.map((m) => unesc(m[2])).sort(), [...untracked].sort());
  for (const [, , name, body] of items) assert.doesNotMatch(text(body), /\$\d/, `${unesc(name)} shows an amount`);
});

test('wallets we keep off the site stay off it', { skip }, () => {
  const html = page().toLowerCase();
  const off = Object.entries(pay.firms).flatMap(([name, f]) => f.wallets.filter((w) => w.show === false || !visible.includes(name)).map((w) => [name, w.address]));
  for (const [name, address] of off) assert.ok(!html.includes(address.toLowerCase()), `${name}: ${address} is on the page`);
});

test('the page says when the data is from', { skip }, () => {
  const tag = page().match(/<time\b[^>]*data-updated[^>]*>/)?.[0] ?? assert.fail('no <time data-updated>');
  assert.equal(Date.parse(attr(tag, 'datetime')[0]), Date.parse(pay.generatedAt));
});

test('the wording claims no more than we know', { skip }, () => {
  const html = page();
  const read = [text(html), ...['content', 'alt', 'title', 'aria-label'].flatMap((a) => attr(html, a))].join('\n');
  assert.doesNotMatch(read, /\b(?:un)?verif/i, 'we see transfers leave a wallet, not who receives them');
  assert.doesNotMatch(read, /\bsolven|\brunway\b|\bproof of reserves\b/i, 'a hot wallet balance is not payout cover');
});

test('readers and search engines can find the page', { skip }, () => {
  const html = page(), home = read('_web/dist/index.html');
  assert.match(read('_web/dist/sitemap.xml'), /<loc>https:\/\/onchainprops\.xyz\/payouts<\/loc>/);
  assert.ok(attr(home, 'href').includes('/payouts'), 'the homepage links to /payouts');
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /<link rel="canonical" href="https:\/\/onchainprops\.xyz\/payouts"/);
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  assert.ok(desc.length >= 50 && desc.length <= 160, `the description has ${desc.length} characters, 50 to 160 fit`);
});
