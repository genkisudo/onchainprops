/**
 * Built-site checks for the Propr review verdict and FAQPage JSON-LD.
 * Run by scripts/check.sh after the strict Astro build.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(ROOT, '_web/dist/firms/propr.html'), 'utf8');
const about = fs.readFileSync(path.join(ROOT, '_web/dist/about.html'), 'utf8');
const firms = JSON.parse(fs.readFileSync(path.join(ROOT, 'firms.json'), 'utf8'));
const lastVerified = firms.propFirms.find((f) => f.name === 'Propr').lastVerified;
const unesc = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const text = (s) => unesc(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const payoutClaim = /\b(?:un)?verif(?:y|ied|iable|ication|ying)\s+(?:\w+\s+){0,3}payouts?\b|\bpayouts?\s+(?:(?:is|are|were|was|be|been|can|not|yet|aren't|aren’t|independently)\s+)*(?:un)?verif/i;

test('built Propr page shows the verdict, Checked lastVerified date and methodology link', () => {
  assert.match(main, /id="verdict"/);
  assert.match(text(main), /Is Propr worth it\?/);
  assert.match(text(main), /Propr is worth it for traders who want a Hyperliquid perps challenge/);
  assert.match(main, new RegExp(`Checked <time datetime="${lastVerified}">${lastVerified}</time>`));
  assert.match(main, /href="\/about(?:\.html)?#how-we-check"/);
  assert.match(text(main), /how OnchainProps checks firm terms and onchain payout records/);
  assert.match(about, /id="how-we-check"/);
  const verdict = text(main.match(/id="verdict"[\s\S]*?<\/section>/)?.[0] ?? '');
  assert.equal(payoutClaim.test(verdict), false);
  assert.doesNotMatch(verdict, /\$5\.19M|\$5\.74M|\$945K|1,570|11,968/);
});

test('built Propr FAQ questions are visible and match FAQPage JSON-LD', () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const faq = blocks.find((b) => b['@type'] === 'FAQPage');
  assert.ok(faq, 'FAQPage JSON-LD missing');
  assert.equal(blocks.filter((b) => b['@type'] === 'FAQPage').length, 1);
  assert.ok(faq.mainEntity.length >= 3 && faq.mainEntity.length <= 5);
  const mainText = text(main).toLowerCase();
  const names = faq.mainEntity.map((q) => q.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes('Does Propr support API or bot trading?'));
  for (const q of faq.mainEntity) {
    assert.equal(q['@type'], 'Question');
    assert.equal(q.acceptedAnswer['@type'], 'Answer');
    assert.ok(q.acceptedAnswer.text.trim());
    assert.ok(mainText.includes(q.name.replace(/\s+/g, ' ').trim().toLowerCase()), `question not visible: ${q.name}`);
    assert.equal(payoutClaim.test(`${q.name} ${q.acceptedAnswer.text}`), false);
    assert.doesNotMatch(q.acceptedAnswer.text, /\$5\.19M|\$5\.74M|\$945K|1,570|11,968/);
  }
});
