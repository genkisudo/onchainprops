#!/usr/bin/env node
/**
 * @file build.js
 * Regenerates all derived site content from firms.json + faq.json + posts/*.md.
 * Never hand-edit content inside GEN:BEGIN/GEN:END markers.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { isValidBuyback } = require('./buyback');
const { isValidVault } = require('./vault');
const { isValidHypernova } = require('./hypernova');
const { isValidDune } = require('./dune');
const { isValidPropr } = require('./propr');
const { isValidDefillama } = require('./defillama');
const { isValidFoxify } = require('./foxify');
const {
    BRAND,
    SITE,
    ORG_ID,
    BLOG_ID,
    DIRECTORY_DESCRIPTION,
    KIT_FORM_ID,
    MONTHS
} = require('./_lib/config');
const {
    escAttr,
    firmSlug,
    ldScript,
    isoDay,
    assertPayoutFrequency,
    assertFirmUpdated,
    inject,
    newsletterForm,
    syncFooterDisclaimer
} = require('./_lib/helpers');
const { loadPosts, blogCards, blogPosting, postPage, feedXml } = require('./_lib/blog');
const { createHomeBuilder } = require('./_lib/home');
const { createFeedsBuilder } = require('./_lib/feeds');
const { createPanelsBuilder } = require('./_lib/panels');

const ROOT = __dirname;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);
const detailPath = (f) => {
    const p = `firms/${firmSlug(f)}`;
    return fs.existsSync(path.join(ROOT, `${p}.html`)) ? p : null;
};

const loadValidated = (file, validate) => {
    if (!fs.existsSync(path.join(ROOT, file))) return null;
    try {
        const data = JSON.parse(read(file));
        return validate(data) ? data : { invalid: true };
    } catch (e) {
        return { invalid: true, error: e.message };
    }
};

const {
    lastUpdated,
    propFirms: allPropFirms,
    predictionMarketFirms: allPredictionMarketFirms,
    cryptoPropFirms: allCryptoPropFirms
} = JSON.parse(read('firms.json'));
const propFirms = allPropFirms.filter((f) => !f.hidden);
const predictionMarketFirms = allPredictionMarketFirms.filter((f) => !f.hidden);
const cryptoPropFirms = allCryptoPropFirms.filter((f) => !f.hidden);
const allFirms = [...allPropFirms, ...allPredictionMarketFirms, ...allCryptoPropFirms];
const visibleFirms = [...propFirms, ...predictionMarketFirms, ...cryptoPropFirms];

// Onchain payouts from payouts.js (old array-per-firm files are ignored until the next run)
const payouts = (() => {
    if (!fs.existsSync(path.join(ROOT, 'payouts.json'))) return null;
    const data = JSON.parse(read('payouts.json'));
    return Object.values(data.firms ?? {}).some(Array.isArray) ? null : data;
})();
// payouts.js state: the last 31 days of transfers per wallet (Hypernova payout ticker)
const payoutsState = fs.existsSync(path.join(ROOT, 'payouts-state.json')) ? JSON.parse(read('payouts-state.json')) : null;
// Chain registry for payout wallets: explorer names and URL patterns (also read by payouts.js)
const chains = JSON.parse(read('chains.json'));
const buyback = loadValidated('buyback.json', isValidBuyback);
const vault = loadValidated('vault.json', isValidVault);
const balance = loadValidated('balance.json', (d) => Number.isFinite(Number(d?.totalUsd)) && typeof d.updatedAt === 'string' && typeof d.address === 'string');
const hypernova = loadValidated('hypernova.json', isValidHypernova);
const dune = loadValidated('dune.json', isValidDune);
const propr = loadValidated('propr.json', isValidPropr);
const defillama = loadValidated('defillama.json', isValidDefillama);
const foxify = loadValidated('foxify.json', isValidFoxify);
const faqs = JSON.parse(read('faq.json'));

const [year, monthIdx] = lastUpdated.split('-').map(Number);
const monthYear = `${MONTHS[monthIdx - 1]} ${year}`;
const posts = loadPosts(ROOT);
const siteContentDate = [
    lastUpdated, payouts?.generatedAt,
    ...visibleFirms.map((f) => f.lastVerified),
    ...posts.flatMap((p) => [p.date, p.updated])
].map(isoDay).filter(Boolean).sort().pop();

const home = createHomeBuilder({
    propFirms, predictionMarketFirms, cryptoPropFirms, visibleFirms,
    faqs, year, monthYear, siteContentDate, detailPath
});
home.validateBestFor();

const feeds = createFeedsBuilder({
    lastUpdated, monthYear, siteContentDate,
    propFirms, predictionMarketFirms, cryptoPropFirms, visibleFirms,
    posts, buyback, hypernova, propr, detailPath, read, home
});

const panels = createPanelsBuilder({
    allFirms, propFirms, predictionMarketFirms, cryptoPropFirms,
    payouts, payoutsState, chains, balance, buyback, vault, hypernova, dune, propr, defillama, foxify,
    detailPath, read, write,
    firmSitemapLastmod: feeds.firmSitemapLastmod,
    firmPanelDate: feeds.firmPanelDate,
    vantaBuybackHash: feeds.vantaBuybackHash
});

const publishIndexNowKey = () => {
    const source = path.join(ROOT, '_indexnow', 'key.txt');
    if (!fs.existsSync(source)) throw new Error('_indexnow/key.txt is missing');
    const key = fs.readFileSync(source, 'utf8').trim();
    if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) throw new Error('IndexNow key in _indexnow/key.txt must be 8–128 characters from [A-Za-z0-9-]');
    write(`${key}.txt`, key);
};

// Run
for (const f of allFirms) { assertFirmUpdated(f); assertPayoutFrequency(f); }

const keywords = `onchain prop trading, crypto prop firms, decentralized prop trading, Hyperliquid prop firm, Solana prop firm, funded crypto trader, ${propFirms.map((f) => f.name).join(', ')}, profit split`;
let html = read('index.html');
html = inject(html, 'head-meta', `<meta name="description"\n    content="${escAttr(DIRECTORY_DESCRIPTION)}">\n<meta name="keywords"\n    content="${escAttr(keywords)}">`);
html = inject(html, 'og-description', `<meta property="og:description"\n    content="${escAttr(DIRECTORY_DESCRIPTION)}">`);
html = inject(html, 'twitter-description', `<meta name="twitter:description"\n    content="${escAttr(DIRECTORY_DESCRIPTION)}">`);
for (const [k, obj] of Object.entries(home.indexSchemas())) html = inject(html, k, ldScript(obj));
html = inject(html, 'update-badge', `<div class="update-badge">updated in ${monthYear}</div>`);
html = inject(html, 'table-controls-firms', home.tableControls('firm-table'));
html = inject(html, 'table-firms', home.firmTableRows());
html = inject(html, 'faq-list', home.faqAccordions());
html = inject(html, 'newsletter', newsletterForm('home'));
html = syncFooterDisclaimer(html, '');
write('index.html', html);

write('script.js', inject(read('script.js'), 'firm-hosts', home.firmHostsBlock(), 'js'));

let blogHtml = read('blog.html');
blogHtml = inject(blogHtml, 'blog-cards', blogCards(posts));
blogHtml = inject(blogHtml, 'blog-schema', ldScript({
    '@context': 'https://schema.org', '@type': 'Blog', '@id': BLOG_ID,
    name: `${BRAND} Blog`, url: `${SITE}/blog.html`,
    description: 'Payout safety, profit-split breakdowns, and guides for onchain and Hyperliquid prop trading firms.',
    publisher: { '@type': 'Organization', '@id': ORG_ID, name: BRAND, url: `${SITE}/` },
    blogPost: posts.map((p) => blogPosting(p))
}));
blogHtml = inject(blogHtml, 'newsletter', newsletterForm('blog-index'));
blogHtml = syncFooterDisclaimer(blogHtml, '');
write('blog.html', blogHtml);

fs.mkdirSync(path.join(ROOT, 'blog'), { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'blog'))) fs.rmSync(path.join(ROOT, 'blog', f));
for (const p of posts) write(`blog/${p.slug}.html`, postPage(p, posts, year));
if (!posts.length) fs.rmdirSync(path.join(ROOT, 'blog'));

write('llms.txt', feeds.llmsTxt());
write('llms-full.txt', feeds.llmsFullTxt());
write('sitemap.xml', feeds.sitemapXml());
write('feed.xml', feedXml(posts, lastUpdated));
const firmPageCount = panels.buildFirmPages();

let compareHtml = read('compare.html');
if (panels.hypernovaLifetimeUsd()) compareHtml = inject(compareHtml, 'hypernova-lifetime', panels.hypernovaLifetimeUsd(), 'inline');
for (const f of allFirms) {
    const key = `compare-cta-${firmSlug(f)}`;
    if (compareHtml.includes(`<!-- GEN:BEGIN ${key} -->`)) compareHtml = inject(compareHtml, key, home.compareCtaBlock(f));
    else if (!f.hidden) panels.firmPageWarnings.push(`compare.html: no firm card with ${key} markers for ${f.name}`);
}
if (compareHtml.includes('<!-- GEN:BEGIN newsletter -->')) compareHtml = inject(compareHtml, 'newsletter', newsletterForm('compare'));
compareHtml = syncFooterDisclaimer(compareHtml, '');
write('compare.html', compareHtml);
write('discount-codes.html', syncFooterDisclaimer(inject(read('discount-codes.html'), 'discount-codes', home.discountCodesBlock()), ''));
for (const [f, prefix] of [['resources.html', ''], ['about.html', ''], ['privacy.html', ''], ['disclaimer.html', ''], ['404.html', '/'], ['tools/glitch.html', '../']]) {
    write(f, syncFooterDisclaimer(read(f), prefix));
}
publishIndexNowKey();

if (!/^\d+$/.test(KIT_FORM_ID)) console.warn('⚠ KIT_FORM_ID is not set in _lib/config.js — newsletter forms will not work until it is.');
for (const w of panels.firmPageWarnings) console.warn(`⚠ ${w}`);
for (const f of propFirms) {
    if (!f.price100k) continue;
    const age = f.priceCheckedAt ? (Date.now() - Date.parse(f.priceCheckedAt)) / 864e5 : Infinity;
    if (age > 31) console.warn(`⚠ ${f.name}: $100k price last checked ${f.priceCheckedAt ?? 'never'}, re-check it and update priceCheckedAt in firms.json.`);
}
for (const f of visibleFirms) {
    if (f.lastVerified) {
        const age = (Date.now() - Date.parse(f.lastVerified)) / 864e5;
        if (age > 90) console.warn(`⚠ ${f.name}: lastVerified is ${Math.floor(age)} days old (${f.lastVerified}), re-check terms and update lastVerified in firms.json.`);
    }
    if (panels.firmPayoutWallets(f).length > 0 && f.payoutsVerified !== 'Yes') {
        console.warn(`⚠ ${f.name}: has active indexed payout wallets in payouts.json but payoutsVerified is "${f.payoutsVerified ?? 'unset'}" in firms.json.`);
    }
}
console.log(`Regenerated index.html, script.js, llms.txt, llms-full.txt, sitemap.xml, feed.xml, ${firmPageCount} firm pages from firms.json (${propFirms.length} firms, ${posts.length} posts, updated ${lastUpdated}).`);
