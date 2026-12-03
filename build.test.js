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

const ROOT = __dirname;
const SITE = 'https://onchainprops.xyz';
const SKIP_DIRS = new Set(['.git', 'node_modules', 'onchainprops', 'onchainprops-1']);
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

test('about and disclaimer sitemap dates stay on the page edit, not the data refresh', () => {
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
        assert.equal(lastmod.get(`${SITE}/about.html`), '2026-12-05');
        assert.equal(lastmod.get(`${SITE}/disclaimer.html`), '2026-12-05');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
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
        // The daily cron moves the real panel-date, so pin it to a fixed past date in this copy. The
        // build must then keep that date (not recompute it from buyback.json) while the page is hidden
        // and after it comes back.
        const PINNED_PANEL_DATE = '2026-01-15';
        fs.writeFileSync(vantaPath, fs.readFileSync(vantaPath, 'utf8')
            .replace(/<!-- panel-date:\d{4}-\d{2}-\d{2} -->/, `<!-- panel-date:${PINNED_PANEL_DATE} -->`));
        runBuild(dir);
        const vantaOriginal = fs.readFileSync(vantaPath, 'utf8');
        assert.ok(vantaOriginal.includes(`<!-- panel-date:${PINNED_PANEL_DATE} -->`), 'build changed the pinned panel-date');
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
        assert.match(hidden, /<!-- panel-hash:[a-f0-9]{64} -->/);
        assert.ok(hidden.includes(`<!-- panel-date:${PINNED_PANEL_DATE} -->`));

        fs.copyFileSync(path.join(ROOT, 'firms.json'), firmsPath);
        runBuild(dir);
        assert.equal(fs.readFileSync(vantaPath, 'utf8'), vantaOriginal);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

/** The label map in build.js. No ranks. */
const payoutFrequencyMap = () => {
    const src = fs.readFileSync(path.join(ROOT, 'build.js'), 'utf8');
    const m = src.match(/const PAYOUT_FREQUENCY = (\{[\s\S]*?\});/);
    assert.ok(m, 'PAYOUT_FREQUENCY map not found in build.js');
    return vm.runInNewContext(`(${m[1]})`);
};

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

test('main table renders nine columns including payout speed; secondary tables render five', () => {
    const index = readTmp('index.html');
    const main = /<!-- GEN:BEGIN table-firms -->([\s\S]*?)<!-- GEN:END table-firms -->/.exec(index);
    assert.ok(main, 'table-firms markers missing');
    const rows = [...main[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)];
    const visibleMain = firmsData().propFirms.filter((f) => !f.hidden);
    assert.equal(rows.length, visibleMain.length);
    for (let i = 0; i < rows.length; i++) {
        assert.equal((rows[i][1].match(/<td\b/g) ?? []).length, 9);
        assert.ok(rows[i][1].includes('data-label="Payout Speed"'), visibleMain[i].name);
        assert.equal(rows[i][1].includes(">On demand<"), false, visibleMain[i].name);
        assert.equal(rows[i][1].includes(visibleMain[i].payoutSource), false, `${visibleMain[i].name} leaked payoutSource`);
    }
    for (const key of ['table-prediction', 'table-crypto']) {
        const other = new RegExp(`<!-- GEN:BEGIN ${key} -->([\\s\\S]*?)<!-- GEN:END ${key} -->`).exec(index);
        assert.ok(other, key);
        const subRows = [...other[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)];
        assert.ok(subRows.length > 0, key);
        for (const r of subRows) assert.equal((r[1].match(/<td\b/g) ?? []).length, 5, key);
        assert.equal(other[1].includes('Payout Frequency'), false, key);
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

test('all three firm tables have sorting controls, valid sort attributes, and Visit CTAs', () => {
    const index = readTmp('index.html');
    for (const tableId of ['firm-table', 'prediction-markets-table', 'crypto-prop-firms-table']) {
        assert.ok(index.includes(`id="${tableId}"`), `missing table ${tableId}`);
        assert.ok(index.includes(`data-controls-for="${tableId}"`), `missing toolbar for ${tableId}`);
        assert.ok(index.includes(`id="sort-${tableId}"`), `missing mobile sort select for ${tableId}`);
    }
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
