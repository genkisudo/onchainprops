/**
 * @file build.test.js
 * Runs build.js on a temporary copy of the site and checks the result:
 * committed output is current, the build is idempotent, GEN markers pair up,
 * JSON-LD parses, internal links resolve, affiliate links carry
 * rel="sponsored", and every firm in firms.json reaches the generated files.
 * No network calls, no dependencies. Run with `node --test`.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('node:vm');
const { execFileSync } = require('child_process');
const { PAYOUT_FREQUENCY } = require('./_lib/config');
const { parseFrontmatter } = require('./_lib/blog');

const ROOT = __dirname;
const SITE = 'https://onchainprops.xyz';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', '.astro', 'onchainprops', 'onchainprops-1']);
// Files build.js reads or writes, compared before and after a build.
const OUTPUT_EXT = /\.(html|js|txt|xml|json)$/;

let tmp;

/** Every file under `dir` (relative paths, sorted), skipping SKIP_DIRS. */
const walk = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
    .flatMap((e) => {
        const p = path.join(rel, e.name);
        if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : walk(dir, p);
        return [p];
    })
    .sort();

/** { relativePath: contents } for every output-type file under `dir`. */
const snapshot = (dir) => Object.fromEntries(
    walk(dir).filter((f) => OUTPUT_EXT.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])
);

const runBuild = (dir) => execFileSync(process.execPath, ['build.js'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });

/** Files that differ between two snapshots, including added and removed ones. */
const changedFiles = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((f) => a[f] !== b[f])
    .sort();

const htmlFiles = () => walk(tmp).filter((f) => f.endsWith('.html'));
const readTmp = (f) => fs.readFileSync(path.join(tmp, f), 'utf8');

const decodeEntities = (s) => s
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** All <a> tags in an HTML string, with decoded href/rel/target. */
const anchors = (html) => [...html.matchAll(/<a\s[^>]*>/gi)].map(([tag]) => {
    const attr = (name) => {
        const m = new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag);
        return m ? decodeEntities(m[1]) : null;
    };
    return { tag, href: attr('href'), rel: (attr('rel') ?? '').split(/\s+/).filter(Boolean), target: attr('target') };
});

const firmsData = () => JSON.parse(readTmp('firms.json'));
const allFirms = () => {
    const d = firmsData();
    return [...d.propFirms, ...d.predictionMarketFirms, ...d.cryptoPropFirms];
};
// Same rule as firmSlug() in build.js.
const firmSlug = (f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');

before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-build-'));
    fs.cpSync(ROOT, tmp, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
});

after(() => {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

test('committed generated files match a fresh build', () => {
    const before = snapshot(tmp);
    runBuild(tmp);
    const stale = changedFiles(before, snapshot(tmp));
    assert.deepEqual(stale, [],
        `These files are out of date with firms.json / faq.json / posts. Run \`node build.js\` and commit:\n  ${stale.join('\n  ')}`);
});

test('build is idempotent', () => {
    const first = snapshot(tmp);
    runBuild(tmp);
    const changed = changedFiles(first, snapshot(tmp));
    assert.deepEqual(changed, [], `A second build changed:\n  ${changed.join('\n  ')}`);
});

test('GEN markers are paired, unique and not nested', () => {
    const files = [...htmlFiles(), 'script.js'];
    const problems = [];
    for (const f of files) {
        const text = readTmp(f);
        const markers = [...text.matchAll(/(?:<!--|\/\/)\s*GEN:(BEGIN|END)\s+([a-z0-9-]+)/g)];
        const seen = new Set();
        let open = null;
        for (const [, kind, key] of markers) {
            if (kind === 'BEGIN') {
                if (open) problems.push(`${f}: ${key} begins inside ${open}`);
                if (seen.has(key)) problems.push(`${f}: ${key} appears twice`);
                seen.add(key);
                open = key;
            } else {
                if (open !== key) problems.push(`${f}: END ${key} without matching BEGIN (open: ${open ?? 'none'})`);
                open = null;
            }
        }
        if (open) problems.push(`${f}: ${open} is never closed`);
    }
    assert.deepEqual(problems, []);
});

test('every JSON-LD block parses', () => {
    const problems = [];
    for (const f of htmlFiles()) {
        const blocks = readTmp(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
        for (const [, json] of blocks) {
            try {
                JSON.parse(json);
            } catch (err) {
                problems.push(`${f}: ${err.message}`);
            }
        }
    }
    assert.deepEqual(problems, []);
});

/**
 * Resolves a site URL to a file the way GitHub Pages serves it:
 * exact file, then "<path>.html", then "<path>/index.html".
 */
const resolvesToFile = (urlPath) => {
    const p = decodeURIComponent(urlPath).replace(/^\/+/, '');
    const candidates = p === '' || p.endsWith('/')
        ? [path.join(p, 'index.html')]
        : [p, `${p}.html`, path.join(p, 'index.html')];
    return candidates.some((c) => fs.existsSync(path.join(tmp, c)) && fs.statSync(path.join(tmp, c)).isFile());
};

test('internal links and site URLs point to files that exist', () => {
    const broken = [];
    for (const f of htmlFiles()) {
        const html = readTmp(f);
        const pageUrl = new URL(f.split(path.sep).join('/'), `${SITE}/`);
        const refs = [...html.matchAll(/\s(?:href|src)\s*=\s*"([^"]*)"/gi)].map((m) => decodeEntities(m[1]));
        for (const ref of refs) {
            if (!ref || ref.startsWith('#') || /^(mailto|tel|data|javascript):/i.test(ref) || ref.includes('${')) continue;
            let url;
            try { url = new URL(ref, pageUrl); } catch { continue; }
            if (url.origin !== SITE) continue;
            if (!resolvesToFile(url.pathname)) broken.push(`${f}: ${ref}`);
        }
    }
    assert.deepEqual(broken, []);
});

test('footer nav links About and Disclaimer, and the disclaimer block keeps its closing indent', () => {
    const missing = [];
    for (const f of htmlFiles()) {
        const html = readTmp(f);
        const nav = /<div class="footer-links">([\s\S]*?)<\/div>/.exec(html)?.[1];
        if (nav) {
            if (!/href="[^"]*about\.html">About Us<\/a>/.test(nav)) missing.push(`${f}: About Us`);
            if (!/href="[^"]*disclaimer\.html">Disclaimer<\/a>/.test(nav)) missing.push(`${f}: Disclaimer`);
        }
        if (/<!-- GEN:END footer-disclaimer -->\n<\/div>/.test(html)) missing.push(`${f}: footer container close lost its indent`);
    }
    assert.deepEqual(missing, []);
});

test('about, disclaimer and privacy sitemap dates stay on the page edit, not the data refresh', () => {
    const lastmodOf = (xml) => {
        const lastmod = new Map();
        for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
            const loc = /<loc>([^<]+)<\/loc>/.exec(block[1])?.[1];
            const day = /<lastmod>([^<]+)<\/lastmod>/.exec(block[1])?.[1];
            if (loc) lastmod.set(loc, day ?? null);
        }
        return lastmod;
    };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-lastmod-'));
    try {
        fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
        const firmsPath = path.join(dir, 'firms.json');
        const firms = JSON.parse(fs.readFileSync(firmsPath, 'utf8'));
        firms.lastUpdated = '2099-01-01';
        fs.writeFileSync(firmsPath, JSON.stringify(firms, null, 2) + '\n');
        runBuild(dir);
        const lastmod = lastmodOf(fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8'));
        assert.equal(lastmod.get(`${SITE}/`), '2099-01-01');
        assert.equal(lastmod.get(`${SITE}/about.html`), '2026-12-29');
        assert.equal(lastmod.get(`${SITE}/disclaimer.html`), '2026-12-05');
        assert.equal(lastmod.get(`${SITE}/privacy.html`), '2026-12-13');
        assert.equal(lastmod.get(`${SITE}/compare.html`), '2099-01-01');
        assert.equal(lastmod.get(`${SITE}/discount-codes`), '2099-01-01');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('sitemap dates for hand-edited pages are not older than their last edit', () => {
    const sitemap = readTmp('sitemap.xml');
    const lastmodOf = (loc) => new RegExp(`<loc>${loc.replace(/[.]/g, '\\.')}</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(sitemap)?.[1];
    // Floors, not exact dates: bump the constants in build.js when you edit these pages by hand.
    assert.ok(lastmodOf(`${SITE}/about.html`) >= '2026-12-29', 'about.html lastmod predates the growth-page rewrite');
    assert.ok(lastmodOf(`${SITE}/ev-calculator.html`) >= '2026-12-24', 'ev-calculator.html lastmod predates the page');
    assert.ok(lastmodOf(`${SITE}/tools/glitch`) >= '2026-12-23', 'tools/glitch lastmod predates the payout wording edit');
    assert.ok(lastmodOf(`${SITE}/resources`) >= '2026-12-09', 'resources lastmod predates the Trading Tools move');
    assert.ok(lastmodOf(`${SITE}/compare.html`) >= '2026-12-31', 'compare.html lastmod predates the DojiFunded card removal');
    assert.ok(lastmodOf(`${SITE}/discount-codes`) >= '2026-12-22', 'discount-codes lastmod predates the Carrot Funding code');
    assert.ok(lastmodOf(`${SITE}/firms/breakout`) >= '2026-12-20', 'breakout lastmod predates its discount badge');
    assert.ok(lastmodOf(`${SITE}/firms/funding-predicts`) >= '2026-12-22', 'funding-predicts lastmod predates the rules fix');
    assert.ok(lastmodOf(`${SITE}/firms/hyrotrader`) >= '2026-12-22', 'hyrotrader lastmod predates the payout minimum fix');
    assert.ok(lastmodOf(`${SITE}/firms/carrot-funding`) >= '2026-12-31', 'carrot-funding lastmod predates the payout minimum and daily limit edit');
    assert.ok(lastmodOf(`${SITE}/firms/vest-capital`) >= '2026-12-31', 'vest-capital lastmod predates the funding round sentence');
    const newestPost = [...sitemap.matchAll(/\/blog\/[^<]+<\/loc>\s*<lastmod>([^<]+)/g)].map((m) => m[1]).sort().pop();
    assert.ok(newestPost && lastmodOf(`${SITE}/blog.html`) >= newestPost, `blog.html lastmod predates its newest post (${newestPost})`);
});

test('post-merge health-check corrections stay in source and generated copies', () => {
    const readRoot = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
    const catalyst = /<!-- Firm card: Catalyst -->[\s\S]*?<!-- GEN:BEGIN compare-cta-catalyst -->/.exec(readRoot('compare.html'))?.[0] ?? '';
    assert.match(catalyst, /Fixed payout up to \$6K/);
    assert.match(catalyst, />Max \$100,000</);
    assert.match(catalyst, />Kalshi \/ Polymarket</);
    assert.doesNotMatch(catalyst, /\$3K|Max \$50,000/);

    const privacy = readRoot('privacy.html');
    assert.equal((privacy.match(/chat widget/gi) ?? []).length, 0);
    assert.match(privacy, /<h2>Email<\/h2>/);
    assert.doesNotMatch(privacy, /Email and chat/);
    assert.match(privacy, /Amplitude analytics and an optional newsletter email/);

    const firms = JSON.parse(readRoot('firms.json'));
    assert.equal(firms.lastUpdated, '2026-12-01');
    for (const [name, updated] of [['Funding Predicts', '2026-12-22'], ['Catalyst', '2026-12-12']]) {
        const firm = firms.predictionMarketFirms.find((f) => f.name === name);
        assert.ok(firm.updated >= updated, name);
    }

    const section = /### Funding Predicts\n([\s\S]*?)\n### PolyFundr/.exec(readRoot('posts/polymarket-prop-firms.md'))?.[1] ?? '';
    assert.match(section, /no minimum trading days/);
    assert.match(section, /5 trading days per 7-day cycle/);
    assert.match(section, /entries at or below 85¢/);
    assert.match(section, /Elite accounts \(\$10K–\$100K\)/);
    assert.match(section, /\$10K–\$150K Standard/);
    assert.doesNotMatch(section, /5 minimum trading days|7-day wait|\$5K–\$100K|10–90¢/);

    for (const f of ['blog/polymarket-prop-firms.html', 'llms-full.txt']) {
        const text = readRoot(f);
        assert.match(text, /no minimum trading days/);
        assert.match(text, /5 trading days per 7-day cycle/);
        assert.match(text, /entries at or below 85¢|at or below 85¢/);
        assert.doesNotMatch(text, /5 minimum trading days|7-day wait before the first payout|Elite Challenge accounts \(\$5K–\$100K\)|10–90¢ entry band/);
    }

    const readme = readRoot('README.md');
    assert.match(readme, /\| \[Funding Predicts\]\([^)]+\) \| Polymarket traders \| Polymarket \| Up to 90% \| \$359 \| Scheduled \| 6% \| 3\.7-5% \|/);
    assert.match(readme, /\| \[Catalyst\]\([^)]+\) \| Low-cost entry \| Kalshi \/ Polymarket \| Fixed payout \| \$389 \| — \| 12% \| 4-5% trailing \|/);

    const carrot = readRoot('firms/carrot-funding.html');
    assert.doesNotMatch(carrot, /<\/a>,\./);
    assert.doesNotMatch(carrot, /transparency page<\/a>,\./);
});

test('llms files list the EV calculator under Trading Tools', () => {
    for (const f of ['llms.txt', 'llms-full.txt']) {
        const tools = /## Trading Tools\n([\s\S]*?)\n\n/.exec(readTmp(f))?.[1] ?? '';
        assert.ok(tools.includes(`[Prop Firm EV Calculator](${SITE}/ev-calculator.html)`), `${f}: EV calculator missing from Trading Tools`);
    }
});

test('sitemap URLs point to files that exist', () => {
    const locs = [...readTmp('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.ok(locs.length > 0, 'sitemap.xml has no <loc> entries');
    const missing = locs.filter((loc) => !loc.startsWith(SITE) || !resolvesToFile(new URL(loc).pathname));
    assert.deepEqual(missing, []);
});

test('affiliate links carry rel="sponsored"; new-tab links carry noopener', () => {
    const affiliateUrls = new Set(allFirms().filter((f) => f.isAffiliate).map((f) => f.website));
    const problems = [];
    for (const f of htmlFiles()) {
        for (const a of anchors(readTmp(f))) {
            if (a.href && affiliateUrls.has(a.href) && !a.rel.includes('sponsored')) {
                problems.push(`${f}: affiliate link without rel="sponsored": ${a.href}`);
            }
            if (a.target === '_blank' && !a.rel.includes('noopener') && !a.rel.includes('noreferrer')) {
                problems.push(`${f}: target="_blank" without rel="noopener": ${a.href}`);
            }
        }
    }
    assert.deepEqual(problems, []);
});

/** Real UTC calendar day, same rule as isRealIsoDay in build.js. */
const isRealIsoDay = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

/** First HTML file a sitemap path resolves to, or null for non-HTML URLs. */
const htmlFileForPath = (urlPath) => {
    const p = decodeURIComponent(urlPath).replace(/^\/+/, '');
    const candidates = p === '' || p.endsWith('/')
        ? [path.join(p, 'index.html')]
        : [p, `${p}.html`, path.join(p, 'index.html')];
    return candidates.find((c) => c.endsWith('.html')
        && fs.existsSync(path.join(tmp, c))
        && fs.statSync(path.join(tmp, c)).isFile()) ?? null;
};

test('firm updated dates are real, not in the future, and absent on hidden firms', () => {
    const today = new Date().toISOString().slice(0, 10);
    const problems = [];
    for (const f of allFirms()) {
        if (f.updated == null) continue;
        if (!isRealIsoDay(f.updated)) problems.push(`${f.name}: updated is not a real YYYY-MM-DD date`);
        else if (f.updated > today) problems.push(`${f.name}: updated ${f.updated} is in the future`);
        if (f.hidden) problems.push(`${f.name}: hidden firm must not set updated`);
    }
    assert.deepEqual(problems, []);
});

test('firm WebPage dateModified matches that URL sitemap lastmod', () => {
    const daily = new Set(['Hypernova', 'Propr', 'Vanta Trading']);
    const lastmod = new Map();
    for (const block of readTmp('sitemap.xml').matchAll(/<url>([\s\S]*?)<\/url>/g)) {
        const loc = /<loc>([^<]+)<\/loc>/.exec(block[1])?.[1];
        const day = /<lastmod>([^<]+)<\/lastmod>/.exec(block[1])?.[1];
        if (loc) lastmod.set(loc, day ?? null);
    }
    const problems = [];
    for (const f of allFirms()) {
        const page = `firms/${firmSlug(f)}.html`;
        if (!fs.existsSync(path.join(tmp, page))) continue;
        const html = readTmp(page);
        const has = html.includes('<!-- GEN:BEGIN firm-webpage -->');
        const expect = !f.hidden && (daily.has(f.name) || f.updated != null);
        if (has !== expect) {
            problems.push(`${f.name}: WebPage block ${has ? 'present' : 'missing'}`);
            if (!has) continue;
        }
        if (!has) continue;
        let web = null;
        for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
            const data = JSON.parse(json);
            if (data['@type'] === 'WebPage') web = data;
        }
        const mod = lastmod.get(`${SITE}/firms/${firmSlug(f)}`);
        if (!web) problems.push(`${f.name}: no WebPage JSON-LD`);
        else if (web.dateModified !== mod) problems.push(`${f.name}: dateModified ${web.dateModified} != sitemap ${mod}`);
    }
    assert.deepEqual(problems, []);
});

test('every sitemap HTML page meta description is at most 160 characters', () => {
    const locs = [...readTmp('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const problems = [];
    for (const loc of locs) {
        let pathname;
        try { pathname = new URL(loc).pathname; } catch { problems.push(`bad sitemap loc ${loc}`); continue; }
        const file = htmlFileForPath(pathname);
        if (!file) continue;
        const tag = /<meta\s+name="description"[^>]*>/i.exec(readTmp(file));
        const content = tag && /\bcontent="([^"]*)"/i.exec(tag[0]);
        if (!content) {
            problems.push(`${file}: no meta description`);
            continue;
        }
        const text = decodeEntities(content[1]).replace(/\s+/g, ' ').trim();
        if (text.length > 160) problems.push(`${file}: meta description is ${text.length} characters`);
    }
    assert.deepEqual(problems, []);
});

test('every firm in firms.json reaches the generated files', () => {
    const script = readTmp('script.js');
    const llms = readTmp('llms.txt');
    const index = readTmp('index.html');
    const sitemap = readTmp('sitemap.xml');
    const problems = [];
    for (const f of allFirms()) {
        const nameJson = JSON.stringify(f.name);
        const page = `firms/${firmSlug(f)}.html`;
        if (!fs.existsSync(path.join(tmp, page))) {
            if (!f.hidden) problems.push(`${f.name}: no detail page at ${page}`);
            continue;
        }
        if (!readTmp(page).includes('<!-- GEN:BEGIN firm-stats -->')) problems.push(`${f.name}: ${page} has no firm-stats block`);
        if (f.hidden) continue;
        if (!script.includes(`${JSON.stringify(firmSlug(f))}:${nameJson}`)) problems.push(`${f.name}: missing from script.js FIRM_SLUGS`);
        if (!llms.includes(f.name)) problems.push(`${f.name}: missing from llms.txt`);
        if (!index.includes(f.name)) problems.push(`${f.name}: missing from index.html`);
        if (!sitemap.includes(`${SITE}/firms/${firmSlug(f)}`)) problems.push(`${f.name}: firm page missing from sitemap.xml`);
    }
    for (const page of fs.readdirSync(path.join(tmp, 'firms')).filter((p) => p.endsWith('.html'))) {
        if (!allFirms().some((f) => `${firmSlug(f)}.html` === page)) problems.push(`firms/${page}: no matching firm in firms.json`);
    }
    assert.deepEqual(problems, []);
});

test('build drops a firm-webpage block once the firm is no longer eligible', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-webpage-'));
    try {
        fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
        // DojiFunded stays hidden, so it is not eligible for a WebPage block.
        // Northbook now has `updated` and keeps one.
        const dojifunded = path.join(dir, 'firms/dojifunded.html');
        const original = fs.readFileSync(dojifunded, 'utf8');
        const anchor = '<!-- GEN:END firm-breadcrumb -->';
        assert.equal(original.includes('firm-webpage'), false);
        fs.writeFileSync(dojifunded, original.replace(
            anchor,
            `${anchor}\n    <!-- GEN:BEGIN firm-webpage -->\n    <script type="application/ld+json">{"@type":"WebPage"}</script>\n    <!-- GEN:END firm-webpage -->`
        ));
        runBuild(dir);
        assert.equal(fs.readFileSync(dojifunded, 'utf8'), original);

        const vantaPath = path.join(dir, 'firms/vanta-trading.html');
        const buybackPath = path.join(dir, 'buyback.json');
        const PINNED_DATE = '2026-12-28';
        const buybackData = JSON.parse(fs.readFileSync(buybackPath, 'utf8'));
        buybackData.valueChangedAt = PINNED_DATE;
        fs.writeFileSync(buybackPath, JSON.stringify(buybackData, null, 2) + '\n');
        runBuild(dir);
        const vantaOriginal = fs.readFileSync(vantaPath, 'utf8');
        assert.equal(vantaOriginal.includes('panel-hash:'), false, 'HTML should not carry panel-hash comments');
        assert.equal(vantaOriginal.includes('panel-date:'), false, 'HTML should not carry panel-date comments');
        assert.ok(vantaOriginal.includes(`"dateModified": "${PINNED_DATE}"`), 'Vanta WebPage dateModified should use buyback.valueChangedAt');
        const firmsPath = path.join(dir, 'firms.json');
        const firms = JSON.parse(fs.readFileSync(firmsPath, 'utf8'));
        const vanta = firms.propFirms.find((f) => f.name === 'Vanta Trading');
        delete vanta.updated;
        delete vanta.payoutFrequency;
        delete vanta.payoutNote;
        delete vanta.payoutSource;
        vanta.hidden = true;
        fs.writeFileSync(firmsPath, JSON.stringify(firms, null, 2) + '\n');
        runBuild(dir);
        const hidden = fs.readFileSync(vantaPath, 'utf8');
        assert.equal(hidden.includes('firm-webpage'), false);
        assert.equal(hidden.includes('"@type": "WebPage"'), false);

        fs.copyFileSync(path.join(ROOT, 'firms.json'), firmsPath);
        runBuild(dir);
        assert.equal(fs.readFileSync(vantaPath, 'utf8'), vantaOriginal);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('buyback.select preserves valueChangedAt when buybackValueUsd is unchanged and updates it when changed', () => {
    const { select, isValidBuyback } = require('./buyback');
    const prev = { updatedAt: '2026-12-20T12:00:00.000Z', buybackValueUsd: 500000, valueChangedAt: '2026-12-18' };
    const same = select({ last_updated: '2026-12-22T12:00:00.000Z', lifetime: { buyback_value_usd: 500000 } }, prev);
    assert.equal(isValidBuyback(same), true);
    assert.equal(same.valueChangedAt, '2026-12-18');
    const changed = select({ last_updated: '2026-12-22T12:00:00.000Z', lifetime: { buyback_value_usd: 500001.25 } }, prev);
    assert.equal(isValidBuyback(changed), true);
    assert.equal(changed.valueChangedAt, '2026-12-22');
});

/** The label map in _lib/config.js. No ranks. */
const payoutFrequencyMap = () => PAYOUT_FREQUENCY;

const visibleFirms = () => allFirms().filter((f) => !f.hidden);
const firmPublicUrl = (f) => f.publicUrl ?? f.website;
const baseDomain = (hostname) => String(hostname).toLowerCase().replace(/\.$/, '').split('.').filter(Boolean).slice(-2).join('.');

test('every visible firm has a valid payoutFrequency and every label is non-empty', () => {
    const map = payoutFrequencyMap();
    const labels = Object.entries(map);
    assert.ok(labels.length > 0);
    for (const [key, label] of labels) {
        assert.equal(typeof label, 'string', key);
        assert.ok(label.length > 0, `label for ${key} is empty`);
    }
    const problems = [];
    for (const listName of ['propFirms', 'predictionMarketFirms', 'cryptoPropFirms']) {
        for (const f of firmsData()[listName]) {
            if (f.hidden) continue;
            if (!Object.prototype.hasOwnProperty.call(map, f.payoutFrequency)) {
                problems.push(`${f.name}: ${JSON.stringify(f.payoutFrequency)}`);
            }
        }
    }
    assert.deepEqual(problems, []);
});

test('payout sources are https on the firm base domain', () => {
    const problems = [];
    for (const f of visibleFirms()) {
        let source;
        try { source = new URL(f.payoutSource); }
        catch { problems.push(`${f.name}: payoutSource is not a URL`); continue; }
        if (source.protocol !== 'https:') problems.push(`${f.name}: payoutSource is not https`);
        const firmHost = new URL(firmPublicUrl(f)).hostname;
        if (baseDomain(source.hostname) !== baseDomain(firmHost)) {
            problems.push(`${f.name}: ${source.hostname} is not on ${baseDomain(firmHost)}`);
        }
    }
    assert.deepEqual(problems, []);

    // Negative case built in memory: an https URL on a domain the firm does not own.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-payout-'));
    try {
        fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
        const firmsPath = path.join(dir, 'firms.json');
        const firms = JSON.parse(fs.readFileSync(firmsPath, 'utf8'));
        const hyper = firms.propFirms.find((f) => f.name === 'Hypernova');
        hyper.payoutSource = 'https://x.com/hypernova/status/1';
        fs.writeFileSync(firmsPath, JSON.stringify(firms, null, 2) + '\n');
        assert.throws(() => runBuild(dir), (err) => {
            assert.match(`${err.stderr ?? ''}\n${err.message}`, /Hypernova: payoutSource must be https on hypernova\.xyz/);
            return true;
        });
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('payout notes are at most 40 characters and instant only on instant', () => {
    const problems = [];
    for (const f of visibleFirms()) {
        if (f.payoutNote == null) continue;
        if (typeof f.payoutNote !== 'string') problems.push(`${f.name}: payoutNote is not a string`);
        else if (f.payoutNote.length > 40) problems.push(`${f.name}: payoutNote is ${f.payoutNote.length} characters`);
        else if (f.payoutNote.includes('<')) problems.push(`${f.name}: payoutNote contains <`);
        else if (f.payoutFrequency !== 'instant' && /instant/i.test(f.payoutNote)) problems.push(`${f.name}: note says instant`);
    }
    for (const [key, label] of Object.entries(payoutFrequencyMap())) {
        if (key !== 'instant' && /instant/i.test(label)) problems.push(`label ${key} contains instant`);
    }
    assert.deepEqual(problems, []);
});

test('hidden firms carry no payout fields and no generated rows', () => {
    for (const f of allFirms()) {
        if (!f.hidden) continue;
        assert.equal(f.payoutFrequency, undefined, f.name);
        assert.equal(f.payoutNote, undefined, f.name);
        assert.equal(f.payoutSource, undefined, f.name);
    }
    for (const file of ['index.html', 'script.js', 'llms.txt']) {
        const text = readTmp(file);
        assert.equal(text.includes('DojiFunded'), false, file);
    }
});

test('one firm table lists every visible firm with eight cells, one line per cell and one Best for label', () => {
    const index = readTmp('index.html');
    const main = /<!-- GEN:BEGIN table-firms -->([\s\S]*?)<!-- GEN:END table-firms -->/.exec(index);
    assert.ok(main, 'table-firms markers missing');
    for (const key of ['table-prediction', 'table-crypto', 'table-controls-prediction', 'table-controls-crypto']) {
        assert.equal(index.includes(`GEN:BEGIN ${key} `), false, `${key} should be merged into the firm table`);
    }
    const d = firmsData();
    const expected = [
        ...d.propFirms.filter((f) => !f.hidden).map((f) => [f, 'onchain']),
        ...d.cryptoPropFirms.filter((f) => !f.hidden).map((f) => [f, 'offchain']),
        ...d.predictionMarketFirms.filter((f) => !f.hidden).map((f) => [f, 'prediction'])
    ];
    const rows = [...main[1].matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/g)];
    assert.equal(rows.length, expected.length);
    for (let i = 0; i < rows.length; i++) {
        const [f, category] = expected[i];
        const [, attrs, cells] = rows[i];
        assert.ok(attrs.includes(`data-firm-name="${f.name}"`), `row ${i + 1} should be ${f.name}`);
        assert.ok(attrs.includes(`data-category="${category}"`), `${f.name} category`);
        assert.equal((cells.match(/<td\b/g) ?? []).length, 7, f.name);
        for (const label of ['Split', '$100k Price', 'Payout Speed', 'Profit Target', 'Max Drawdown']) {
            assert.ok(cells.includes(`data-label="${label}"`), `${f.name}: missing ${label}`);
        }
        for (const gone of ['Paid (30d)', 'Max Account', 'Daily Drawdown', 'Token', 'trust-chip', '<br']) {
            assert.equal(cells.includes(gone), false, `${f.name}: ${gone} should not be in the table`);
        }
        assert.equal((cells.match(/class="best-for"/g) ?? []).length, 1, `${f.name}: exactly one Best for label`);
        assert.equal((cells.match(/class="discount-pill"/g) ?? []).length, f.discount ? 1 : 0, `${f.name}: discount pill`);
        assert.equal(cells.includes('>On demand<'), false, f.name);
        // A payoutSource that is the firm's own homepage legitimately appears as the Visit link.
        if (f.payoutSource && ![f.website, f.publicUrl].includes(f.payoutSource)) {
            assert.equal(cells.includes(f.payoutSource), false, `${f.name} leaked payoutSource`);
        }
    }
});

test('firm table has a category tab per list', () => {
    const index = readTmp('index.html');
    for (const [key, label] of [['all', 'All'], ['onchain', 'Crypto (onchain)'], ['offchain', 'Crypto (offchain)'], ['prediction', 'Prediction markets']]) {
        assert.ok(index.includes(`class="table-tab${key === 'all' ? ' is-active' : ''}" data-category="${key}"`), `missing ${key} tab`);
        assert.ok(index.includes(`>${label} <span`), `tab label ${label}`);
    }
});

test('script.js firm-hosts maps visible firms without leaking payoutSource', () => {
    const script = readTmp('script.js');
    const block = /\/\/ GEN:BEGIN firm-hosts([\s\S]*?)\/\/ GEN:END firm-hosts/.exec(script);
    assert.ok(block, 'firm-hosts markers missing');
    const hostsMatch = /const FIRM_HOSTS = (\{.*?\});/.exec(block[1]);
    const slugsMatch = /const FIRM_SLUGS = (\{.*?\});/.exec(block[1]);
    assert.ok(hostsMatch && slugsMatch, 'FIRM_HOSTS and FIRM_SLUGS must both be present');
    const hosts = JSON.parse(hostsMatch[1]);
    const slugs = JSON.parse(slugsMatch[1]);
    for (const f of visibleFirms()) {
        assert.equal(slugs[firmSlug(f)], f.name, `FIRM_SLUGS missing ${f.name}`);
        for (const u of [f.website, f.publicUrl].filter(Boolean)) {
            const h = new URL(u).hostname.toLowerCase().replace(/^www\./, '');
            assert.equal(hosts[h] ?? hosts[baseDomain(h)], f.name, `FIRM_HOSTS missing ${h} -> ${f.name}`);
        }
        if (f.payoutSource) assert.equal(block[1].includes(f.payoutSource), false, `${f.name} leaked payoutSource`);
    }
    assert.equal(hosts['hn.xyz'], 'Hypernova');
    assert.equal(hosts['hypernova.xyz'], 'Hypernova');
});

test('every visible affiliate firm has a publicUrl, so llms files list its plain homepage', () => {
    const missing = visibleFirms().filter((f) => f.isAffiliate === true && !f.publicUrl).map((f) => f.name);
    assert.deepEqual(missing, [], 'add publicUrl (the firm homepage without the ref link) in firms.json');
});

test('llms-full lists only payout and reserve addresses as payout wallets and flags inferred senders', () => {
    const llms = readTmp('llms-full.txt');
    const walletLines = llms.split('\n').filter((l) => /^- (?:Published p|P)ayout wallets:/.test(l));
    assert.ok(walletLines.length > 0, 'llms-full.txt has no payout wallet lines');
    assert.deepEqual(walletLines.filter((l) => l.startsWith('- Published')), [], 'wallets are not all published by the firm');
    const text = walletLines.join('\n');
    const problems = [];
    for (const f of visibleFirms()) {
        for (const w of (f.payoutWallets ?? []).filter((x) => x.show !== false)) {
            if (w.role === 'internal' && text.includes(w.address)) problems.push(`${f.name}: internal ${w.address} listed as a payout wallet`);
            if (w.role !== 'internal' && w.source === 'inferred') {
                const hit = walletLines.some((l) => l.includes(w.address) && l.includes('inferred'));
                if (!hit) problems.push(`${f.name}: inferred ${w.address} is not flagged as inferred`);
            }
        }
    }
    assert.deepEqual(problems, []);
});

test('nothing a visitor reads calls payouts verified', () => {
    // We only see transfers, so the site says "tracked onchain" (see CLAUDE.md)
    const claim = /\b(?:un)?verif(?:y|ied|iable|ication|ying)\s+(?:\w+\s+){0,3}payouts?\b|\bpayouts?\s+(?:(?:is|are|were|was|be|been|can|not|yet|aren't|aren’t|independently)\s+)*(?:un)?verif/i;
    const web = fs.readdirSync(path.join(ROOT, '_web/src'), { recursive: true })
        .filter((f) => /\.(js|astro)$/.test(f) && !f.startsWith('client')).map((f) => `_web/src/${f}`);
    const posts = fs.readdirSync(path.join(ROOT, 'posts')).filter((f) => f.endsWith('.md')).map((f) => `posts/${f}`);
    const problems = [];
    for (const f of [...htmlFiles(), ...web, ...posts, 'faq.json', 'llms.txt', 'llms-full.txt', 'feed.xml']) {
        const text = fs.readFileSync(path.join(f.startsWith('_web/') ? ROOT : tmp, f), 'utf8').replace(/<[^>]+>/g, (tag) => (/^<meta/i.test(tag) ? tag : ' '));
        const hit = claim.exec(text);
        if (hit) problems.push(`${f}: "${hit[0]}"`);
    }
    assert.deepEqual(problems, []);
});

test('every firm page has a meta description', () => {
    const missing = htmlFiles().filter((f) => f.startsWith('firms/') && !/<meta name="description"\s+content="[^"]+"/.test(readTmp(f)));
    assert.deepEqual(missing, []);
});

test('llms.txt has the payout frequency column and one source per visible firm', () => {
    const llms = readTmp('llms.txt');
    const headers = llms.match(/\| Max Account \| Payout Frequency \|/g) ?? [];
    assert.equal(headers.length, 3);
    const problems = [];
    for (const f of visibleFirms()) {
        if (!llms.includes(`- ${f.name}: ${f.payoutSource}`)) problems.push(f.name);
    }
    assert.deepEqual(problems, []);
});

test('llms Content Sections link only to built pages and carry no unsourced throughput or volume figures', () => {
    for (const file of ['llms.txt', 'llms-full.txt']) {
        const llms = readTmp(file);
        const start = llms.indexOf('## Content Sections');
        assert.ok(start >= 0, `${file}: Content Sections missing`);
        const end = llms.indexOf('\n## ', start + 1);
        const section = llms.slice(start, end === -1 ? undefined : end);
        assert.doesNotMatch(section, /\bTPS\b|daily volume|latency/i, `${file}: Content Sections quote an unsourced performance figure`);
        const missing = [...section.matchAll(/\]\((https:\/\/onchainprops\.xyz\/[^)#]*)\)/g)]
            .map((m) => m[1].replace(`${SITE}/`, ''))
            .filter((p) => !fs.existsSync(path.join(tmp, p.endsWith('.html') ? p : `${p}.html`)));
        assert.deepEqual(missing, [], `${file}: Content Sections link to pages that do not exist`);
    }
});

test('the firm table has sorting controls, valid sort attributes, and Visit CTAs', () => {
    const index = readTmp('index.html');
    assert.ok(index.includes('id="firm-table"'), 'missing firm-table');
    assert.ok(index.includes('data-controls-for="firm-table"'), 'missing toolbar');
    assert.ok(index.includes('data-tabs-for="firm-table"'), 'missing category tabs');
    assert.ok(index.includes('id="sort-firm-table"'), 'missing mobile sort select');
    // "No $100k" / "Coming soon" must emit empty data-sort-price so they always sort last.
    const o2Row = /<tr[^>]*data-firm-name="o2 Turbo"[^>]*>/.exec(index)?.[0];
    assert.ok(o2Row, 'missing o2 Turbo row');
    assert.ok(o2Row.includes('data-sort-price=""'), `o2 Turbo should have empty data-sort-price, got: ${o2Row}`);
    assert.equal(o2Row.includes('has-100k'), false, 'o2 Turbo must not match has-100k filter');

    // Every visible firm row has a direct Visit CTA with data-placement="table_cta".
    for (const f of visibleFirms()) {
        const expected = `data-firm="${f.name}" data-placement="table_cta"`;
        assert.ok(index.includes(expected), `${f.name}: missing direct table_cta button`);
    }
});

test('discount codes render click-to-copy buttons without leaking Copy into llms.txt', () => {
    const discounts = readTmp('discount-codes.html');
    const llms = readTmp('llms.txt');
    for (const f of visibleFirms().filter((x) => x.discountCode)) {
        assert.ok(discounts.includes(`data-copy-code="${f.discountCode}"`), `${f.name}: missing copy button on discount-codes.html`);
        assert.ok(llms.includes(`${f.discount} with code ${f.discountCode}`), `${f.name}: llms.txt missing clean discount text`);
        assert.equal(llms.includes(`${f.discountCode}Copy`), false, `${f.name}: Copy label leaked into llms.txt`);
    }
});

test('payout stats render as a compact table', () => {
    const carrot = fs.readFileSync(path.join(ROOT, 'firms/carrot-funding.html'), 'utf8');
    assert.match(carrot, /class="firm-stats-table firm-stats-table--compare"/);
    assert.match(carrot, /Paid \(30 days\)/);
    assert.match(carrot, /Recipients \(lifetime\)/);
    assert.match(carrot, /Lifetime/);
    assert.doesNotMatch(carrot, /dune\.com/);
    assert.doesNotMatch(carrot, /<iframe/);

    const hypernova = fs.readFileSync(path.join(ROOT, 'firms/hypernova.html'), 'utf8');
    assert.match(hypernova, /class="firm-stats-table"/);
    assert.match(hypernova, /<th scope="row">Paid \(30 days\)<\/th>/);
    assert.match(hypernova, /<th scope="row">Payouts \(30 days\)<\/th>/);
    assert.match(hypernova, /<th scope="row">Recipients \(30 days\)<\/th>/);

    const vanta = fs.readFileSync(path.join(ROOT, 'firms/vanta-trading.html'), 'utf8');
    assert.match(vanta, /class="firm-stats-table"/);
    assert.match(vanta, /href="https:\/\/dune\.com\/blockchain_explorators\/vanta-trading-payouts-reserve"/);
    assert.doesNotMatch(vanta, /<iframe[^>]*dune\.com/);
    assert.match(vanta, /id="vanta-reserve-value"/);

    const doji = fs.readFileSync(path.join(ROOT, 'firms/dojifunded.html'), 'utf8');
    assert.doesNotMatch(doji, /dune\.com/);
    assert.doesNotMatch(doji, /<iframe/);
    assert.doesNotMatch(doji, /DojiFunded Total Payouts/);
});

// Embed and query URLs cannot be checked offline. Leave this empty unless the
// URL is a visualization or query owned by blockchain_explorators.
const ALLOWED_DUNE_EMBEDS = new Set();

test('every dune.com URL is on the blockchain_explorators profile', () => {
    const urlRe = /https?:\/\/(?:www\.)?dune\.com(?:\/[^\s"'<>)]*)?/gi;
    const problems = [];
    for (const rel of walk(ROOT)) {
        if (!/\.(html|js|json|md|txt|xml|css|yml|yaml)$/.test(rel)) continue;
        const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        for (const raw of text.match(urlRe) ?? []) {
            const url = raw.replace(/[.,;:]+$/, '');
            let parsed;
            try { parsed = new URL(url); } catch { problems.push(`${rel}: ${url}`); continue; }
            const host = parsed.hostname.replace(/^www\./, '');
            if (host !== 'dune.com') continue;
            const pathName = parsed.pathname.replace(/\/$/, '') || '/';
            if (/^\/(embeds|queries)(\/|$)/.test(parsed.pathname)) {
                const key = `${parsed.protocol}//${host}${pathName}`;
                if (!ALLOWED_DUNE_EMBEDS.has(key)) problems.push(`${rel}: ${url} is not on the embed allow-list`);
                continue;
            }
            if (pathName !== '/blockchain_explorators' && !pathName.startsWith('/blockchain_explorators/')) {
                problems.push(`${rel}: ${url} is not under /blockchain_explorators`);
            }
        }
    }
    assert.deepEqual(problems, []);
});

test('firm review pages render 3 alternative cards and a contextual newsletter signup', () => {
    const hiddenSlugs = new Set(allFirms().filter((f) => f.hidden).map(firmSlug));
    const problems = [];
    for (const f of visibleFirms()) {
        const slug = firmSlug(f);
        const page = readTmp(`firms/${slug}.html`);
        const alts = [...page.matchAll(/<a href="([^"]+)" class="alt-card">/g)].map((m) => m[1]);
        if (alts.length !== 3) problems.push(`${slug}: expected 3 alt-cards, got ${alts.length}`);
        if (alts.includes(slug)) problems.push(`${slug}: alt-card links to itself`);
        for (const a of alts) {
            if (hiddenSlugs.has(a)) problems.push(`${slug}: alt-card links to hidden firm ${a}`);
        }
        if (!page.includes(`data-placement="firm-${slug}"`)) problems.push(`${slug}: missing contextual newsletter placement`);
    }
    assert.deepEqual(problems, []);
});

test('compare.html includes Payout Watch newsletter signup and allows Kit in CSP', () => {
    const compare = readTmp('compare.html');
    assert.ok(compare.includes('<newsletter-signup class="newsletter" data-placement="compare">'), 'compare.html missing newsletter-signup');
    assert.ok(compare.includes('https://app.kit.com'), 'compare.html CSP missing https://app.kit.com');
    assert.ok(compare.includes('form-action https://app.kit.com;'), 'compare.html CSP missing form-action for Kit');
});

const jsonLdBlocks = (file) => [...readTmp(file).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]));

/** Null, undefined, blank strings, and empty arrays or objects are not valid JSON-LD values here. */
const emptyJsonLdValues = (file, value, at = '$') => {
    const problems = [];
    const walk = (v, where) => {
        if (v == null) { problems.push(`${file}: ${where} is ${v}`); return; }
        if (typeof v === 'string') {
            if (v.trim() === '') problems.push(`${file}: ${where} is empty`);
            return;
        }
        if (typeof v === 'number') {
            if (!Number.isFinite(v)) problems.push(`${file}: ${where} is not finite`);
            return;
        }
        if (typeof v === 'boolean') return;
        if (Array.isArray(v)) {
            if (!v.length) problems.push(`${file}: ${where} is empty`);
            v.forEach((item, i) => walk(item, `${where}[${i}]`));
            return;
        }
        if (typeof v === 'object') {
            const keys = Object.keys(v);
            if (!keys.length) problems.push(`${file}: ${where} is empty`);
            for (const k of keys) walk(v[k], `${where}.${k}`);
        }
    };
    walk(value, at);
    return problems;
};

const postFrontmatter = (slug) => {
    const raw = readTmp(`posts/${slug}.md`).replace(/\r/g, '');
    const m = /^---\n([\s\S]*?)\n---/.exec(raw);
    assert.ok(m, `${slug}: missing frontmatter`);
    return parseFrontmatter(m[1], `posts/${slug}.md`);
};

test('all posts/*.md frontmatter values are valid strict YAML', () => {
    const files = fs.readdirSync(path.join(tmp, 'posts')).filter((f) => f.endsWith('.md')).sort();
    const problems = [];
    for (const file of files) {
        const raw = readTmp(`posts/${file}`).replace(/\r/g, '');
        const m = /^---\n([\s\S]*?)\n---/.exec(raw);
        assert.ok(m, `posts/${file}: missing frontmatter`);
        for (const line of m[1].split('\n').filter(Boolean)) {
            const i = line.indexOf(':');
            assert.notEqual(i, -1, `posts/${file}: invalid frontmatter line "${line}"`);
            const key = line.slice(0, i).trim();
            const val = line.slice(i + 1).trim();
            const quoted = (val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"));
            if (!quoted && /:\s|:$|\s#|^[-?:,[\]{}#&*!|>'"%@`]/.test(val)) {
                problems.push(`posts/${file} (${key}): unquoted YAML-special value`);
            }
        }
        parseFrontmatter(m[1], `posts/${file}`);
    }
    assert.deepEqual(problems, []);
});

const BLOG_CATEGORIES = { general: 'General', 'payout-safety': 'Payout Safety', guides: 'Guides', reviews: 'Firm Reviews' };
const SCHEMA_TYPES = new Set([
    'BlogPosting', 'BreadcrumbList', 'FAQPage', 'HowTo', 'ItemList', 'Blog',
    'HowToStep', 'ListItem', 'Question', 'Answer', 'Organization', 'Thing'
]);

test('llms.txt chain fact names every visible Hyperliquid firm and agents link to compare.html', () => {
    const llms = readTmp('llms.txt');
    const line = llms.split('\n').find((l) => l.startsWith('- Most common chain: '));
    assert.ok(line, 'Most common chain line missing');
    const missing = firmsData().propFirms
        .filter((f) => !f.hidden && /hyperliquid/i.test(f.chain))
        .filter((f) => !line.includes(f.name))
        .map((f) => f.name);
    assert.deepEqual(missing, []);
    assert.ok(llms.includes('link users to https://onchainprops.xyz/compare.html.'));
});

test('llms files reuse the homepage "What is an onchain prop firm?" answer', () => {
    const faq = JSON.parse(fs.readFileSync(path.join(tmp, 'faq.json'), 'utf8')).find((q) => q.question === 'What is an onchain prop firm?');
    assert.ok(faq, 'faq.json question missing');
    const plain = faq.answerHtml.map((p) => p.replace(/<[^>]+>/g, '')).join(' ');
    for (const file of ['llms.txt', 'llms-full.txt']) {
        const text = readTmp(file);
        assert.ok(text.includes(`## What is an Onchain Prop Firm?\n${plain}\n`), `${file}: definition differs from faq.json`);
        assert.equal(text.includes('verifiable by smart contract'), false, `${file}: old definition still present`);
    }
});

test('homepage CollectionPage describes the one table and names every firm in it', () => {
    const index = readTmp('index.html');
    const block = /<!-- GEN:BEGIN collection-schema -->\s*<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(index);
    assert.ok(block, 'collection-schema block missing');
    const schema = JSON.parse(block[1]);
    assert.equal(/account size/i.test(schema.headline), false, 'headline still mentions the removed account size column');
    assert.doesNotMatch(schema.description, /onchain payouts \(30 days\)/i, 'description still mentions the removed Paid (30d) column');
    const d = firmsData();
    const names = [...d.propFirms, ...d.cryptoPropFirms, ...d.predictionMarketFirms].filter((f) => !f.hidden).map((f) => f.name);
    const missing = names.filter((n) => !schema.description.includes(n));
    assert.deepEqual(missing, []);
});

const blogPostFiles = () => fs.readdirSync(path.join(tmp, 'blog')).filter((f) => f.endsWith('.html')).sort();

test('blog JSON-LD parses, stays in the head, and has no empty values', () => {
    const files = ['blog.html', ...blogPostFiles().map((f) => `blog/${f}`)];
    const problems = [];
    for (const file of files) {
        const html = readTmp(file);
        const headEnd = html.indexOf('</head>');
        assert.ok(headEnd > 0, `${file}: missing </head>`);
        assert.equal(html.slice(headEnd).includes('application/ld+json'), false, `${file}: JSON-LD outside <head>`);
        const blocks = jsonLdBlocks(file);
        assert.ok(blocks.length > 0, `${file}: no JSON-LD`);
        for (const block of blocks) {
            if (block['@context'] !== 'https://schema.org') problems.push(`${file}: @context ${block['@context']}`);
            problems.push(...emptyJsonLdValues(file, block));
            const walkType = (v) => {
                if (!v || typeof v !== 'object') return;
                if (Array.isArray(v)) { v.forEach(walkType); return; }
                if (v['@type'] != null && !SCHEMA_TYPES.has(v['@type'])) problems.push(`${file}: unknown @type ${v['@type']}`);
                for (const value of Object.values(v)) walkType(value);
            };
            walkType(block);
        }
    }
    assert.deepEqual(problems, []);
});

test('every post BlogPosting is enriched once and dates stay on the frontmatter', () => {
    const indexPosts = jsonLdBlocks('blog.html').find((b) => b['@type'] === 'Blog').blogPost;
    const byUrl = new Map(indexPosts.map((p) => [p.url, p]));
    assert.equal(jsonLdBlocks('blog.html').filter((b) => b['@type'] === 'BlogPosting').length, 0);
    assert.equal(jsonLdBlocks('blog.html').filter((b) => b['@type'] === 'Blog').length, 1);
    assert.equal(jsonLdBlocks('blog.html').filter((b) => b['@type'] === 'FAQPage').length, 0);

    for (const file of blogPostFiles()) {
        const slug = file.replace(/\.html$/, '');
        const meta = postFrontmatter(slug);
        const blocks = jsonLdBlocks(`blog/${file}`);
        const types = blocks.map((b) => b['@type']);
        assert.equal(types.filter((t) => t === 'BlogPosting').length, 1, slug);
        assert.equal(types.filter((t) => t === 'BreadcrumbList').length, 1, slug);
        assert.equal(types.filter((t) => t === 'FAQPage').length, 1, slug);
        assert.ok(types.filter((t) => t === 'HowTo').length <= 1, slug);
        assert.ok(types.filter((t) => t === 'ItemList').length <= 1, slug);

        const url = `${SITE}/blog/${slug}`;
        const posting = blocks.find((b) => b['@type'] === 'BlogPosting');
        assert.equal(posting.url, url);
        assert.equal(posting['@id'], `${url}#article`);
        assert.equal(posting.inLanguage, 'en');
        assert.equal(posting.articleSection, BLOG_CATEGORIES[meta.category]);
        assert.equal(typeof posting.wordCount, 'number');
        assert.ok(posting.wordCount > 100, `${slug} wordCount ${posting.wordCount}`);
        assert.equal(posting.datePublished, meta.date);
        assert.equal(posting.dateModified, meta.updated ?? meta.date);
        assert.deepEqual(posting.isPartOf, { '@type': 'Blog', '@id': `${SITE}/blog.html#blog` });
        assert.equal(posting.author['@type'], 'Organization');
        assert.equal(posting.author.name, 'OnchainProps');
        assert.equal(posting.aggregateRating, undefined);
        assert.equal(posting.review, undefined);

        const listed = byUrl.get(url);
        assert.ok(listed, `${slug} missing from blog.html`);
        assert.equal(listed['@id'], posting['@id']);
        assert.equal(listed.wordCount, posting.wordCount);
        assert.equal(listed.datePublished, posting.datePublished);
        assert.equal(listed.dateModified, posting.dateModified);
        assert.equal(listed.inLanguage, 'en');
        assert.deepEqual(listed.about, posting.about);

        const faq = blocks.find((b) => b['@type'] === 'FAQPage');
        for (const q of faq.mainEntity) {
            assert.equal(q['@type'], 'Question');
            assert.equal(typeof q.name, 'string');
            assert.ok(q.name.trim());
            assert.equal(q.acceptedAnswer['@type'], 'Answer');
            assert.equal(typeof q.acceptedAnswer.text, 'string');
            assert.ok(q.acceptedAnswer.text.trim());
        }
    }
});

test('HowTo is opt-in and the payouts checklist is unchanged', () => {
    const howtoOf = (slug) => jsonLdBlocks(`blog/${slug}.html`).filter((b) => b['@type'] === 'HowTo');
    for (const slug of ['glitch-ai-trading-review', 'hyperliquid-trading-tips-jeff-yan', 'onchain-prop-trading', 'polymarket-prop-firms', 'what-is-hyperliquid', 'what-is-vanta-trading']) {
        assert.deepEqual(howtoOf(slug), [], `${slug} must not emit a HowTo`);
    }

    const payouts = howtoOf('how-to-check-onchain-prop-firm-payouts');
    assert.equal(payouts.length, 1);
    assert.equal(payouts[0].name, 'How to Check If an Onchain Prop Firm Is Still Paying Out (Red-Flag Checklist)');
    assert.deepEqual(payouts[0].step.map((s) => s.name), [
        '1. Have an AI Agent Check the Payout Wallet',
        '2. Ask Grok What Traders Are Saying on X',
        '3. Check Dune Dashboards',
        '4. Check Onchain Props',
        '5. Check Their Discord'
    ]);
    payouts[0].step.forEach((s, i) => {
        assert.equal(s['@type'], 'HowToStep');
        assert.equal(s.position, i + 1);
        assert.ok(s.text.trim());
    });
    assert.match(payouts[0].step[0].text, /0x… over the last 30 days/);
    assert.equal(payouts[0].step[4].text, 'The team should actively reply to users\' questions. An empty Discord is a red flag.');

    const legit = howtoOf('are-onchain-prop-firms-legit');
    assert.equal(legit.length, 1);
    assert.equal(legit[0].name, '6-Step Checklist: How to Check an Onchain Prop Firm');
    assert.notEqual(legit[0].name, postFrontmatter('are-onchain-prop-firms-legit').title);
    assert.deepEqual(legit[0].step.map((s) => [s.position, s.name]), [
        [1, 'Find real payouts with transaction hashes.'],
        [2, 'Check the treasury or reserve.'],
        [3, 'See where the rules live.'],
        [4, 'Know which dashboard you\'re reading.'],
        [5, 'Check how the firm makes money.'],
        [6, 'Look at the team and the entity.']
    ]);
    assert.equal(legit[0].step[4].text, 'Does it earn when you win, or when you fail? A firm that lives on evaluation fees and B-books its traders does not need you to succeed. See how prop firms make money for the A-book vs B-book breakdown.');
    const legitJson = JSON.stringify(legit[0]);
    assert.equal(legitJson.includes('three recent payouts'), false);
    assert.equal(legitJson.includes('smallest account'), false);

    const money = howtoOf('how-do-prop-firms-make-money');
    assert.equal(money.length, 1);
    assert.equal(money[0].name, 'Are Crypto Prop Firms Legit? How to Check');
    assert.deepEqual(money[0].step.map((s) => s.name), [
        'Follow the incentives.',
        'Verify hedging onchain.',
        'Check payouts onchain.',
        'Check the treasury.',
        'Know which dashboard you\'re reading.'
    ]);
    assert.match(money[0].step[2].text, /^Payouts sent in stablecoins/);
    assert.match(money[0].step[2].text, /Hypernova goes further/);
    assert.equal(money[0].step[2].text.includes(']('), false);
    assert.equal(money[0].step[2].text.includes('../firms'), false);
});

test('a firm-link markdown table becomes one ItemList of firm pages', () => {
    const lists = jsonLdBlocks('blog/are-onchain-prop-firms-legit.html').filter((b) => b['@type'] === 'ItemList');
    assert.equal(lists.length, 1);
    const list = lists[0];
    assert.equal(list.name, 'Where Each Firm Stands on Onchain Payouts');
    assert.equal(list.numberOfItems, 5);
    assert.deepEqual(list.itemListElement.map((item) => ({
        position: item.position, name: item.name, url: item.url, description: item.description
    })), [
        { position: 1, name: 'Hypernova', url: `${SITE}/firms/hypernova`, description: 'Payouts seen onchain: Yes. Rules onchain: Yes.' },
        { position: 2, name: 'Propr', url: `${SITE}/firms/propr`, description: 'Payouts seen onchain: Yes. Rules onchain: No.' },
        { position: 3, name: 'DojiFunded', url: `${SITE}/firms/dojifunded`, description: 'Payouts seen onchain: No. Rules onchain: No (evaluation data onchain).' },
        { position: 4, name: 'Carrot Funding', url: `${SITE}/firms/carrot-funding`, description: 'Payouts seen onchain: Yes. Rules onchain: No.' },
        { position: 5, name: 'Vanta Trading', url: `${SITE}/firms/vanta-trading`, description: 'Payouts seen onchain: Work in progress. Rules onchain: No.' }
    ]);
    for (const item of list.itemListElement) {
        assert.equal(item['@type'], 'ListItem');
        const page = `${new URL(item.url).pathname.replace(/^\//, '')}.html`;
        assert.ok(fs.existsSync(path.join(tmp, page)), page);
    }
    for (const file of blogPostFiles()) {
        if (file === 'are-onchain-prop-firms-legit.html') continue;
        assert.equal(jsonLdBlocks(`blog/${file}`).filter((b) => b['@type'] === 'ItemList').length, 0, file);
    }
});

test('what-is-hyperliquid about is the frontmatter Thing and other posts have none', () => {
    const posting = jsonLdBlocks('blog/what-is-hyperliquid.html').find((b) => b['@type'] === 'BlogPosting');
    assert.deepEqual(posting.about, { '@type': 'Thing', name: 'Hyperliquid', sameAs: 'https://hyperliquid.xyz' });
    for (const file of blogPostFiles()) {
        if (file === 'what-is-hyperliquid.html') continue;
        const other = jsonLdBlocks(`blog/${file}`).find((b) => b['@type'] === 'BlogPosting');
        assert.equal(other.about, undefined, file);
    }
});

test('HowTo opt-in rejects a post that does not yield numbered steps', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-howto-'));
    try {
        fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
        const hyper = path.join(dir, 'posts/what-is-hyperliquid.md');
        const blogHtml = fs.readFileSync(path.join(dir, 'blog.html'));
        const blogPages = fs.readdirSync(path.join(dir, 'blog')).sort();
        fs.writeFileSync(hyper, fs.readFileSync(hyper, 'utf8').replace('\ncategory:', '\nhowto: true\ncategory:'));
        assert.throws(() => runBuild(dir), (err) => {
            assert.match(`${err.stderr ?? ''}\n${err.message}`, /what-is-hyperliquid: numbered steps required for HowTo JSON-LD/);
            return true;
        });
        assert.deepEqual(fs.readFileSync(path.join(dir, 'blog.html')), blogHtml);
        assert.deepEqual(fs.readdirSync(path.join(dir, 'blog')).sort(), blogPages);

        fs.copyFileSync(path.join(ROOT, 'posts/what-is-hyperliquid.md'), hyper);
        const legit = path.join(dir, 'posts/are-onchain-prop-firms-legit.md');
        const original = fs.readFileSync(legit, 'utf8');
        fs.writeFileSync(legit, original.replace(
            'howtoSection: "6-Step Checklist: How to Check an Onchain Prop Firm"',
            'howtoSection: A Simple Pre-Purchase Routine'
        ));
        assert.throws(() => runBuild(dir), (err) => {
            assert.match(`${err.stderr ?? ''}\n${err.message}`, /HowTo list item needs a bold name and text/);
            return true;
        });

        fs.writeFileSync(legit, original.replace(
            'howtoSection: "6-Step Checklist: How to Check an Onchain Prop Firm"',
            'howto: true\nhowtoSection: "6-Step Checklist: How to Check an Onchain Prop Firm"'
        ));
        assert.throws(() => runBuild(dir), (err) => {
            assert.match(`${err.stderr ?? ''}\n${err.message}`, /set howto or howtoSection, not both/);
            return true;
        });

        fs.writeFileSync(legit, original.replace(
            'howtoSection: "6-Step Checklist: How to Check an Onchain Prop Firm"',
            'howto: false\nhowtoSection: A Simple Pre-Purchase Routine'
        ));
        runBuild(dir);
        const optedOut = [...fs.readFileSync(path.join(dir, 'blog/are-onchain-prop-firms-legit.html'), 'utf8')
            .matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map((m) => JSON.parse(m[1]));
        assert.equal(optedOut.some((b) => b['@type'] === 'HowTo'), false);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('wordCount splits list and table cells, and JSON-LD cannot close its script', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onchainprops-words-'));
    const post = `---
title: Word count fixture
description: Has </script> in it
category: guides
date: 2026-01-01
tldr: Fixture only.
---

- one two
- three

| A | B |
|---|---|
| cell | cell |

## Mixed

| Firm | Note |
|------|------|
| [Missing](../firms/does-not-exist) | Yes |
| plain text | No |
`;
    try {
        fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => src === ROOT || !SKIP_DIRS.has(path.basename(src)) });
        fs.mkdirSync(path.join(dir, 'firms/index-only'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'firms/index-only/index.html'), '<!DOCTYPE html><title>Index only</title>\n');
        fs.writeFileSync(path.join(dir, 'posts/firm-link-origins.md'), `---
title: Firm link origins
description: Absolute firm links and a directory index.
category: guides
date: 2026-01-02
tldr: Fixture only.
---

## On site

| Firm | Note |
|------|------|
| [Hypernova](https://onchainprops.xyz/firms/hypernova) | Yes |
| [Index Only](../firms/index-only) | Yes |

## Off site

| Firm | Note |
|------|------|
| [Hypernova](https://onchainprops.xyz.evil.example/firms/hypernova) | Yes |

## Same directory

| Firm | Note |
|------|------|
| [Hypernova](./firms/hypernova) | Yes |

## Root relative

| Firm | Note |
|------|------|
| [Hypernova](/firms/hypernova) | Yes |

## Upper scheme

| Firm | Note |
|------|------|
| [Hypernova](HTTPS://onchainprops.xyz/firms/hypernova) | Yes |
`);
        const file = path.join(dir, 'posts/word-count-fixture.md');
        fs.writeFileSync(file, post);
        runBuild(dir);
        const originHtml = fs.readFileSync(path.join(dir, 'blog/firm-link-origins.html'), 'utf8');
        const originLists = [...originHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map((m) => JSON.parse(m[1]))
            .filter((b) => b['@type'] === 'ItemList');
        assert.deepEqual(originLists.map((list) => list.name), ['On site', 'Root relative']);
        assert.deepEqual(originLists[0].itemListElement.map((item) => item.url), [
            `${SITE}/firms/hypernova`,
            `${SITE}/firms/index-only`
        ]);
        assert.deepEqual(originLists[1].itemListElement.map((item) => item.url), [`${SITE}/firms/hypernova`]);
        const html = fs.readFileSync(path.join(dir, 'blog/word-count-fixture.html'), 'utf8');
        const raw = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
        const blocks = raw.map((json) => JSON.parse(json));
        const posting = blocks.find((b) => b['@type'] === 'BlogPosting');
        assert.equal(posting.wordCount, 15);
        assert.equal(posting.description, 'Has </script> in it');
        assert.equal(blocks.some((b) => b['@type'] === 'ItemList'), false);
        assert.ok(raw.some((json) => json.includes('\\u003c/script>')));
        assert.equal(raw.some((json) => /<\/script/i.test(json)), false);

        fs.writeFileSync(file, post.replace('| plain text | No |', '| [Nope](../firms/also-missing) | No |'));
        runBuild(dir);
        const skipped = [...fs.readFileSync(path.join(dir, 'blog/word-count-fixture.html'), 'utf8')
            .matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map((m) => JSON.parse(m[1]));
        assert.equal(skipped.some((b) => b['@type'] === 'ItemList'), false);

        const tips = path.join(dir, 'posts/hyperliquid-trading-tips-jeff-yan.md');
        fs.writeFileSync(tips, fs.readFileSync(tips, 'utf8').replace('\ncategory:', '\nhowto: false\ncategory:'));
        runBuild(dir);
        const tipsBlocks = [...fs.readFileSync(path.join(dir, 'blog/hyperliquid-trading-tips-jeff-yan.html'), 'utf8')
            .matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map((m) => JSON.parse(m[1]));
        assert.equal(tipsBlocks.some((b) => b['@type'] === 'HowTo'), false);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

/** Extract the EV calculator solver block and evaluate it in a fresh VM context. */
const loadEvSolver = () => {
    const js = fs.readFileSync(path.join(ROOT, 'ev-calculator.js'), 'utf8');
    const block = /\/\/ EV-SOLVER-BEGIN\n([\s\S]*?)\/\/ EV-SOLVER-END/.exec(js)?.[1];
    assert.ok(block, 'ev-calculator.js is missing the EV-SOLVER block');
    const context = { Math, Number, Date };
    vm.runInNewContext(`${block}\nthis.estimatePassRate = estimatePassRate;`, context);
    assert.equal(typeof context.estimatePassRate, 'function');
    return context.estimatePassRate;
};

test('EV calculator exact static solver matches the review table', () => {
    const estimatePassRate = loadEvSolver();
    const near = (got, expected, label) => {
        assert.equal(got.approx, false, `${label} should be exact`);
        assert.ok(Math.abs(got.prob - expected) <= 1e-3, `${label}: ${got.prob} vs ${expected}`);
    };
    near(estimatePassRate(40, 1.5, 50, 6, 4), 0.3935, 'static 40/1.5/50/6/4');
    near(estimatePassRate(50, 1, 50, 10, 6), 0.3333, 'static 50/1/50/10/6');
    near(estimatePassRate(40, 1.33, 25, 6, 4), 0.2644, 'static 40/1.33/25/6/4');
});

test('EV calculator trailing solver matches the review table', () => {
    const estimatePassRate = loadEvSolver();
    const near = (got, expected, label) => {
        assert.equal(got.approx, false, `${label} should be exact`);
        assert.ok(Math.abs(got.prob - expected) <= 1e-3, `${label}: ${got.prob} vs ${expected}`);
    };
    near(estimatePassRate(40, 1.5, 50, 6, 4, 'trailing'), 0.2942, 'trailing 40/1.5/50/6/4');
    near(estimatePassRate(50, 1, 50, 10, 6, 'trailing'), 0.2222, 'trailing 50/1/50/10/6');
});

test('EV calculator solver guards win-rate bounds and non-positive barriers', () => {
    const estimatePassRate = loadEvSolver();
    assert.equal(estimatePassRate(0, 1.5, 50, 6, 4).prob, 0);
    assert.equal(estimatePassRate(100, 1.5, 50, 6, 4).prob, 1);
    assert.equal(estimatePassRate(40, 1.5, 0, 6, 4).prob, null);
    assert.equal(estimatePassRate(40, 1.5, 50, 0, 4).prob, null);
    assert.equal(estimatePassRate(40, 1.5, 50, 6, 0).prob, null);
    assert.equal(estimatePassRate(40, 1.5, -1, 6, 4).prob, null);
    assert.equal(estimatePassRate(null, 1.5, 50, 6, 4).prob, null);
});

test('EV calculator trailing cap returns quickly and flags approximate', () => {
    const estimatePassRate = loadEvSolver();
    const t0 = Date.now();
    const got = estimatePassRate(40, 1.5, 1, 10, 6, 'trailing');
    const ms = Date.now() - t0;
    assert.ok(ms <= 200, `trailing cap path took ${ms} ms`);
    assert.equal(got.approx, true);
    assert.equal(typeof got.prob, 'number');
    assert.ok(got.prob >= 0 && got.prob <= 1);
});

test('EV calculator missing or unknown dd query param stays on the static path', () => {
    const js = fs.readFileSync(path.join(ROOT, 'ev-calculator.js'), 'utf8');
    const loadFn = /function loadFromQueryParams\(\) \{[\s\S]*?\n    \}/.exec(js)?.[0] ?? '';
    assert.match(loadFn, /params\.get\('dd'\) === 'trailing' \? 'trailing' : 'static'/);
    assert.match(js, /drawdownType = DEFAULTS\.dd/);
    assert.match(js, /dd: 'static'/);
});

test('ev-calculator.html enforces script-src self CSP with no inline executable scripts', () => {
    const html = fs.readFileSync(path.join(ROOT, 'ev-calculator.html'), 'utf8');
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.match(html, /script-src 'self';/);
    const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
        .filter(([, attrs, body]) => !/type="application\/ld\+json"/i.test(attrs) && body.trim().length > 0);
    assert.deepEqual(inlineScripts, []);
});

test('llms-full.txt blog text uses absolute onchainprops links, so relative post links do not 404 from the site root', () => {
    const llms = readTmp('llms-full.txt');
    const relative = [...llms.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1])
        .filter((h) => !/^[a-z][a-z0-9+.-]*:/i.test(h) && !h.startsWith('#'));
    assert.deepEqual(relative, []);
    // The rewrite must keep the links, not drop them: the three bare sibling-post slugs become /blog/<slug>.
    for (const slug of ['what-is-vanta-trading', 'are-onchain-prop-firms-legit', 'how-do-prop-firms-make-money']) {
        assert.ok(llms.includes(`](${SITE}/blog/${slug})`), `llms-full.txt missing absolute link to /blog/${slug}`);
    }
    assert.ok(llms.includes(`](${SITE}/firms/hypernova)`), 'llms-full.txt missing absolute ../firms link');
});

const RELATED_GUIDES = [
    ['how-to-check-onchain-prop-firm-payouts', 'How to Check If an Onchain Prop Firm Is Still Paying Out (Red-Flag Checklist)'],
    ['are-onchain-prop-firms-legit', 'Are Onchain Prop Firms Legit? How to Check a Payout Before You Buy a Challenge']
];

const relatedGuidesBlock = (html) => {
    const m = /<section\b[^>]*aria-labelledby="related-guides-heading"[^>]*>[\s\S]*?<\/section>/.exec(html);
    return m ? m[0] : null;
};

test('the payout-checking guide links to the Propr and Hypernova reviews', () => {
    const html = readTmp('blog/how-to-check-onchain-prop-firm-payouts.html');
    const links = anchors(html);
    const propr = links.find((a) => a.href === '../firms/propr' || a.href === '../firms/propr.html');
    const hypernova = links.find((a) => a.href === '../firms/hypernova' || a.href === '../firms/hypernova.html');
    assert.ok(propr, 'payout-checking guide has no link to the Propr review');
    assert.ok(hypernova, 'payout-checking guide has no link to the Hypernova review');
    assert.match(html, />Propr's onchain payout records</);
    assert.match(html, />Hypernova's onchain payout records</);
    assert.doesNotMatch(html, />click here</i);
});

test('every visible firm page has a Related guides block with two existing guide links', () => {
    const problems = [];
    for (const f of allFirms().filter((x) => !x.hidden)) {
        const page = `firms/${firmSlug(f)}.html`;
        const html = readTmp(page);
        const block = relatedGuidesBlock(html);
        if (!block) {
            problems.push(`${page}: missing Related guides block`);
            continue;
        }
        if (!/>Related guides</.test(block)) problems.push(`${page}: Related guides heading missing`);
        const links = anchors(block);
        if (links.length !== 2) problems.push(`${page}: Related guides has ${links.length} links, expected 2`);
        for (const [slug, title] of RELATED_GUIDES) {
            const href = `../blog/${slug}`;
            const link = links.find((a) => a.href === href || a.href === `${href}.html`);
            if (!link) problems.push(`${page}: missing link to ${href}`);
            else if (!block.includes(`>${title}<`)) problems.push(`${page}: anchor text for ${slug} is not the guide title`);
            if (!fs.existsSync(path.join(tmp, 'blog', `${slug}.html`))) problems.push(`${href} does not exist`);
        }
        if (/>click here</i.test(block)) problems.push(`${page}: click here in Related guides`);
    }
    assert.deepEqual(problems, []);
});
