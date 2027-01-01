/**
 * Source checks for the Propr review verdict and FAQs.
 * The live page is built from _web/; firms/propr.html is the rollback copy.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = __dirname;
const firms = JSON.parse(fs.readFileSync(path.join(ROOT, 'firms.json'), 'utf8'));
const proprFirm = firms.propFirms.find((f) => f.name === 'Propr');
const loadPropr = () => import(pathToFileURL(path.join(ROOT, '_web/src/firms/propr.js')).href).then((m) => m.default);
const plain = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/[\u00a0\u2011\u2060]/g, (c) => (c === '\u2011' ? '-' : ' ')).replace(/\s+/g, ' ').trim();
const sentences = (s) => plain(s).split(/(?<=[.!?])\s+/).filter(Boolean);
const payoutClaim = /\b(?:un)?verif(?:y|ied|iable|ication|ying)\s+(?:\w+\s+){0,3}payouts?\b|\bpayouts?\s+(?:(?:is|are|were|was|be|been|can|not|yet|aren't|aren’t|independently)\s+)*(?:un)?verif/i;
const staleTotals = /\$5\.19M|\$5\.74M|\$945K|\$834K|1,570|8,876|11,968|1,356|9,192/;

test('Propr review has a 2–3 sentence verdict from existing facts, including API trading', async () => {
    const page = await loadPropr();
    assert.equal(typeof page.verdict, 'string');
    const text = plain(page.verdict);
    const n = sentences(page.verdict).length;
    assert.ok(n >= 2 && n <= 3, `verdict has ${n} sentences`);
    for (const fact of ['80%', '24 hours', 'USDC', '3%', '6%', '$360', 'onchain', 'API', 'bot']) {
        assert.ok(text.includes(fact), `verdict missing ${fact}`);
    }
    assert.equal(payoutClaim.test(text), false, 'verdict calls payouts verified');
    assert.equal(staleTotals.test(text), false, 'verdict states a payout total or count');
    assert.equal(proprFirm.lastVerified, '2026-12-31');
});

test('Propr FAQs are 3–5 unique questions, include API trading, and avoid stale payout totals', async () => {
    const page = await loadPropr();
    const faq = page.sections.flatMap((s) => s[2]).find((b) => b.faq)?.faq;
    assert.ok(faq, 'Propr review has no FAQ block');
    assert.ok(faq.length >= 3 && faq.length <= 5, `FAQ count ${faq.length}`);
    const questions = faq.map(([q]) => plain(q));
    assert.equal(new Set(questions).size, questions.length, 'duplicate FAQ questions');
    for (const q of [
        'Does Propr pay out?',
        'How fast are Propr payouts and in what currency?',
        'What are Propr’s drawdown rules?',
        'How much does a Propr challenge cost?',
        'Does Propr support API or bot trading?',
    ]) {
        assert.ok(questions.includes(q), `missing FAQ: ${q}`);
    }
    for (const [q, answers] of faq) {
        assert.ok(answers.length >= 1 && answers.length <= 3, `${q}: answer is not 1–3 sentences`);
        const text = answers.map(plain).join(' ');
        const n = sentences(text).length;
        assert.ok(n >= 1 && n <= 3, `${q}: ${n} sentences`);
        assert.equal(payoutClaim.test(text), false, `${q}: calls payouts verified`);
        assert.equal(staleTotals.test(text), false, `${q}: states a payout total or count`);
    }
    const api = faq.find(([q]) => /API or bot trading/i.test(q));
    assert.match(plain(api[1].join(' ')), /REST and WebSocket API/);
    assert.match(plain(api[1].join(' ')), /Python and JavaScript SDKs/);
});

test('firm page template shows the verdict with lastVerified and the methodology link', () => {
    const astro = fs.readFileSync(path.join(ROOT, '_web/src/pages/firms/[firm].astro'), 'utf8');
    assert.match(astro, /p\.verdict/);
    assert.match(astro, /f\.lastVerified/);
    assert.match(astro, /Checked <time datetime=\{f\.lastVerified\}>/);
    assert.match(astro, /href="\/about#how-we-check"/);
    assert.match(astro, /how OnchainProps checks firm terms and onchain payout records/);
    const about = fs.readFileSync(path.join(ROOT, '_web/src/pages/about.astro'), 'utf8');
    assert.match(about, /id="how-we-check"/);
    const live = fs.readFileSync(path.join(ROOT, '_web/src/live.js'), 'utf8');
    assert.match(live, /lastVerified: f\.lastVerified/);
});

test('rollback Propr page keeps the same verdict, FAQs and FAQPage JSON-LD', () => {
    const html = fs.readFileSync(path.join(ROOT, 'firms/propr.html'), 'utf8');
    assert.match(html, /Is Propr worth it\?/);
    assert.match(html, /Checked <time datetime="2026-12-31">2026-12-31<\/time>/);
    assert.match(html, /href="\.\.\/about\.html#how-we-check"/);
    const faq = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((m) => JSON.parse(m[1]))
        .find((b) => b['@type'] === 'FAQPage');
    assert.ok(faq, 'FAQPage JSON-LD missing');
    assert.equal(faq.mainEntity.length, 5);
    for (const q of faq.mainEntity) {
        assert.equal(q['@type'], 'Question');
        assert.ok(html.includes(q.name), `question not visible: ${q.name}`);
        assert.ok(html.includes(q.acceptedAnswer.text), `answer not visible: ${q.name}`);
        assert.equal(payoutClaim.test(`${q.name} ${q.acceptedAnswer.text}`), false);
        assert.equal(staleTotals.test(q.acceptedAnswer.text), false);
    }
    assert.ok(faq.mainEntity.some((q) => q.name === 'Does Propr support API or bot trading?'));
});
