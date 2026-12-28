'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const json = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const data = () => ({ db: json('firms.json'), pay: json('payouts.json'), chains: json('chains.json'), vanta: json('vanta.json') });

let mod;
before(async () => { mod = await import('./_web/src/all-firms.js'); });

test('lists every visible crypto firm and the extra firms once', () => {
    const d = data();
    const names = mod.allFirms(d).map((f) => f.name);
    const visible = [...d.db.propFirms, ...d.db.cryptoPropFirms].filter((f) => !f.hidden).map((f) => f.name);
    assert.deepEqual([...names].sort(), [...new Set([...visible, ...mod.MORE.map((f) => f.name)])].sort());
});

test('links never go through an affiliate address', () => {
    const d = data();
    const affiliate = new Set([...d.db.propFirms, ...d.db.cryptoPropFirms].filter((f) => f.isAffiliate).map((f) => f.website));
    for (const f of mod.allFirms(d)) {
        for (const u of [f.site, f.record].filter(Boolean)) {
            assert.match(u, /^https:\/\//, f.name);
            assert.ok(!affiliate.has(u) && !/[?&]ref=|\/r\//.test(u), `${f.name}: ${u}`);
        }
    }
});

test('a wallet kept off the site does not make a firm tracked', () => {
    const d = data();
    const tracked = (x) => mod.allFirms(x).filter((f) => f.status === 'tracked').map((f) => f.name);
    assert.ok(tracked(d).includes('Propr'));
    d.pay.firms['Vest Capital'] = structuredClone(d.pay.firms.Propr);
    assert.ok(tracked(d).includes('Vest Capital'));
    for (const w of d.pay.firms['Vest Capital'].wallets) w.show = false;
    assert.ok(!tracked(d).includes('Vest Capital'));
});

test('a published record has a link, and only an unchecked firm has no date', () => {
    for (const f of mod.allFirms(data())) {
        assert.equal(f.status === 'published', Boolean(f.record), f.name);
        assert.equal(f.status === 'unchecked', !f.checked, f.name);
        assert.ok(mod.EVIDENCE[f.status], f.name);
    }
});

test('a check is due after 60 days', () => {
    const d = data();
    const due = (days) => {
        d.pay.generatedAt = new Date(Date.parse('2026-12-28') + days * 864e5).toISOString();
        return mod.allFirms(d).find((f) => f.name === 'Upscale').due;
    };
    assert.equal(due(60), false);
    assert.equal(due(61), true);
});

test('a new visible firm without a payout check stops the build', () => {
    const d = data();
    d.db.propFirms.push({ name: 'New Firm', website: 'https://example.com/' });
    assert.throws(() => mod.allFirms(d), /New Firm/);
});
