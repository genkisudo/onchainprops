/**
 * Firm pages on the live Astro build show a Related guides block, and the
 * payout-checking guide links to the Propr and Hypernova reviews.
 * Run by scripts/check.sh after the site build.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const DIST = path.join(ROOT, '_web/dist');
const skip = !fs.existsSync(DIST) && 'the site has not been built yet';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const dist = (f) => fs.readFileSync(path.join(DIST, f), 'utf8');

const db = JSON.parse(read('firms.json'));
const visible = [...db.propFirms, ...db.cryptoPropFirms, ...db.predictionMarketFirms].filter((f) => !f.hidden);
const slug = (f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');
const GUIDES = [
  ['how-to-check-onchain-prop-firm-payouts', 'How to Check If an Onchain Prop Firm Is Still Paying Out (Red-Flag Checklist)'],
  ['are-onchain-prop-firms-legit', 'Are Onchain Prop Firms Legit? How to Check a Payout Before You Buy a Challenge'],
];
const anchors = (html) => [...html.matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/gi)].map(([tag]) => {
  const href = /\shref="([^"]*)"/.exec(tag)?.[1] ?? '';
  const text = tag.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return { href, text };
});
const pageFile = (name) => {
  const html = `${name}.html`;
  if (fs.existsSync(path.join(DIST, html))) return html;
  const nested = path.join(name, 'index.html');
  if (fs.existsSync(path.join(DIST, nested))) return nested;
  return html;
};

test('the payout-checking guide links to the Propr and Hypernova reviews', { skip }, () => {
  const html = dist(pageFile('blog/how-to-check-onchain-prop-firm-payouts'));
  const links = anchors(html);
  const propr = links.find((a) => /\/firms\/propr\/?$/.test(a.href));
  const hypernova = links.find((a) => /\/firms\/hypernova\/?$/.test(a.href));
  assert.ok(propr, 'payout-checking guide has no link to /firms/propr');
  assert.ok(hypernova, 'payout-checking guide has no link to /firms/hypernova');
  const plain = (s) => s.replace(/[\u2018\u2019]/g, "'");
  assert.equal(plain(propr.text), "Propr's onchain payout records");
  assert.equal(plain(hypernova.text), "Hypernova's onchain payout records");
});

test('every visible firm page has a Related guides block with two existing guide links', { skip }, () => {
  const problems = [];
  for (const f of visible) {
    const file = pageFile(`firms/${slug(f)}`);
    if (!fs.existsSync(path.join(DIST, file))) {
      problems.push(`${f.name}: missing built page ${file}`);
      continue;
    }
    const html = dist(file);
    const block = /<section\b[^>]*aria-labelledby="guides-h"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0];
    if (!block) {
      problems.push(`${file}: missing Related guides block`);
      continue;
    }
    if (!/>Related guides</.test(block)) problems.push(`${file}: Related guides heading missing`);
    const links = anchors(block);
    if (links.length !== 2) problems.push(`${file}: Related guides has ${links.length} links, expected 2`);
    for (const [guide, title] of GUIDES) {
      const link = links.find((a) => a.href.replace(/\/$/, '').endsWith(`/blog/${guide}`) || a.href.replace(/\/$/, '').endsWith(`/blog/${guide}.html`));
      if (!link) problems.push(`${file}: missing link to /blog/${guide}`);
      else if (link.text.replace(/\u2011/g, '-') !== title) problems.push(`${file}: "${link.text}" is not the title of ${guide}`);
      const guideFile = pageFile(`blog/${guide}`);
      if (!fs.existsSync(path.join(DIST, guideFile))) problems.push(`/blog/${guide} does not exist`);
    }
    if (links.some((a) => /^click here$/i.test(a.text))) problems.push(`${file}: click here anchor`);
  }
  assert.deepEqual(problems, []);
});
