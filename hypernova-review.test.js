'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const firms = JSON.parse(fs.readFileSync(path.join(ROOT, 'firms.json'), 'utf8'));
const hypernova = firms.propFirms.find((f) => f.name === 'Hypernova');

const loadPage = async () => (await import('./_web/src/firms/hypernova.js')).default;

const plain = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const sentences = (text) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

test('Hypernova review opens with a verdict, checked date and methodology link', async () => {
    const page = await loadPage();
    assert.equal(page.sections[0][0], 'verdict');
    const html = page.sections[0][2].map((b) => b.html || '').join(' ');
    const text = plain(html);
    assert.match(text, /worth/i);
    assert.match(text, /80%/);
    assert.match(text, /90%/);
    assert.match(text, /5 seconds/);
    assert.match(text, /3%/);
    assert.match(text, /7%/);
    assert.match(text, /\$400/);
    assert.match(text, /track(?:ed)? (?:its )?payouts onchain/);
    assert.match(text, /API/);
    assert.match(html, new RegExp(`Checked ${hypernova.lastVerified}`));
    assert.match(html, /href="\/about\/"/);
    assert.match(text, /how we check firm terms and payout records/);
    const verdict = plain(page.sections[0][2][0].html);
    assert.ok(sentences(verdict).length >= 2 && sentences(verdict).length <= 3, verdict);
});

test('Hypernova FAQs are 3 to 5 factual items, including API trading, and stay off payout-verified wording', async () => {
    const page = await loadPage();
    const faq = page.sections.flatMap((s) => s[2]).find((b) => b.faq)?.faq;
    assert.ok(faq, 'FAQ block missing');
    assert.ok(faq.length >= 3 && faq.length <= 5, `FAQ count ${faq.length}`);
    const questions = faq.map(([q]) => q);
    assert.equal(new Set(questions).size, questions.length);
    assert.ok(questions.some((q) => /API trading/i.test(q)));
    const payoutClaim = /\b(?:un)?verif(?:y|ied|iable|ication|ying)\s+(?:\w+\s+){0,3}payouts?\b|\bpayouts?\s+(?:(?:is|are|were|was|be|been|can|not|yet|aren't|aren’t|independently)\s+)*(?:un)?verif/i;
    for (const [q, answers] of faq) {
        assert.ok(q.trim());
        assert.ok(answers.length >= 1 && answers.length <= 3, q);
        const text = answers.map(plain).join(' ');
        const n = sentences(text).length;
        assert.ok(n >= 1 && n <= 3, `${q}: ${n} sentences`);
        assert.equal(payoutClaim.test(`${q} ${text}`), false, `${q}: ${text}`);
    }
    const api = faq.find(([q]) => /API trading/i.test(q));
    const apiText = api[1].map(plain).join(' ');
    assert.match(apiText, /automated trading/i);
    assert.match(apiText, /Checked 2027-01-02/);
    assert.match(api[1].join(' '), /https:\/\/hypernova\.xyz\/docs\/api\/overview/);
    assert.match(api[1].join(' '), /https:\/\/hypernova\.xyz\/docs\/rulebook/);
});

test('Hypernova review stays near 1,100 words', async () => {
    const page = await loadPage();
    const texts = [];
    const walk = (v) => {
        if (typeof v === 'string') texts.push(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk([page.lead, page.sections, page.terms]);
    const words = plain(texts.join(' ')).split(' ').filter(Boolean);
    assert.ok(words.length <= 1100, `word count ${words.length}`);
});
