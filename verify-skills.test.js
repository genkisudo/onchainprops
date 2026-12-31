// Tests for the manual verification scripts. They use small made-up inputs and never depend on the clock.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let site, payout;
test.before(async () => {
  site = await import('./scripts/verify-site.mjs');
  payout = await import('./scripts/verify-payout-invariants.mjs');
});

const firms = {
  propFirms: [
    { name: 'Hypernova', isAffiliate: true, website: 'https://hn.xyz/r/ONCHAINPROPS' },
    { name: 'Northbook', isAffiliate: false, website: 'https://northbook.xyz/' },
  ],
  cryptoPropFirms: [],
  predictionMarketFirms: [],
};

test('verify-site: affiliate URLs are the websites of isAffiliate firms', () => {
  assert.deepEqual([...site.affiliateUrls(firms)], ['https://hn.xyz/r/ONCHAINPROPS']);
});

test('verify-site: referral links are recognised, other links are not', () => {
  const aff = site.affiliateUrls(firms);
  assert.equal(site.referralReason('https://hn.xyz/r/ONCHAINPROPS', aff), 'firm website');
  assert.equal(site.referralReason('https://example.com/?ref=abc', aff), 'ref= link');
  assert.equal(site.referralReason('https://example.com/?a=1&ref=abc', aff), 'ref= link');
  assert.equal(site.referralReason(site.ETHERFI, aff), 'ether.fi referral');
  assert.equal(site.referralReason('https://northbook.xyz/', aff), null);
  assert.equal(site.referralReason('https://example.com/?refresh=1', aff), null);
});

test('verify-site: a referral link without sponsored is reported', () => {
  const aff = site.affiliateUrls(firms);
  const html = '<a href="https://hn.xyz/r/ONCHAINPROPS" rel="noopener">a</a>'
    + '<a href="https://example.com/?ref=x" rel="sponsored noopener">b</a>'
    + '<a rel="noopener" href="https://www.ether.fi/@327dc90e">c</a>'
    + '<a href="https://northbook.xyz/">d</a>';
  assert.equal(site.anchors(html).length, 4);
  const p = site.sponsoredProblems('page.html', html, aff);
  assert.equal(p.length, 2);
  assert.match(p[0], /hn\.xyz/);
  assert.match(p[1], /ether\.fi/);
});

test('verify-site: internal links are kept, outside links are dropped', () => {
  const html = '<a href="/firms/propr">a</a><a href="#firms">b</a><a href="https://x.com/">c</a><a href="mailto:a@b.c">d</a><img src="/img/a.png"><a href="//cdn/x">e</a>';
  assert.deepEqual(site.internalHrefs(html).sort(), ['#firms', '/firms/propr', '/img/a.png']);
});

test('verify-payout-invariants: money formats match the site', () => {
  assert.equal(payout.usd(5912128.88), '$5.91M');
  assert.equal(payout.usd(117090.05), '$117K');
  assert.equal(payout.big(3893.17), '$3.9K');
  assert.equal(payout.big(865262.09), '$865K');
  assert.equal(payout.firmSlug({ name: 'FUNDED by FOXIFY' }), 'funded-by-foxify');
});

test('verify-payout-invariants: markdown tables and profiles are read', () => {
  const md = '## Onchain Prop Firm Comparison (December 2026)\n\n| Firm | Country | Profit Split |\n|---|---|---|\n| Hypernova | Cayman Islands | 80% (90% add-on) |\n\n### Next\n| x |\n';
  assert.deepEqual(payout.tableRows(md, '## Onchain Prop Firm Comparison'), [['Hypernova', 'Cayman Islands', '80% (90% add-on)']]);
  const full = '## Detailed Firm Profiles\n\n### Onchain Prop Firms\n\n#### Hypernova\n- Profit split: 80% (90% add-on)\n- Max drawdown: 3-7%\n\n## Frequently Asked Questions\n#### Not a firm\n';
  assert.deepEqual(payout.profiles(full), { Hypernova: { 'Profit split': '80% (90% add-on)', 'Max drawdown': '3-7%' } });
});

test('verify-payout-invariants: homepage rows, payout cards and bars are read', () => {
  const row = '<li class="firm" data-cat="onchain" data-name="carrot funding"> <a class="f-link" href="/firms/carrot-funding">Carrot Funding</a> <span class="r c-dd t-m">3-8%</span> </li>';
  assert.deepEqual(payout.homeRows(row), [{ name: 'carrot funding', cat: 'onchain', href: '/firms/carrot-funding', dd: '3-8%' }]);
  const card = '<div class="paid cut-tr"><p class="paid-lbl">Paid in the last 30 days</p><p class="paid-row"><span class="payout-sum" data-count="1.89">$1.89M</span></p><dl class="paid-stats"><div><dt>Lifetime paid</dt><dd>$5.91M</dd></div><div><dt>Payouts, 30 days</dt><dd>1,495<small>5,109 lifetime</small></dd></div></dl></div>';
  assert.deepEqual(payout.paidCard(card), { label: 'Paid in the last 30 days', sum: '$1.89M', stats: { 'Lifetime paid': { value: '$5.91M', small: null }, 'Payouts, 30 days': { value: '1,495', small: '5,109 lifetime' } } });
  const bars = '<ul class="bars"><li class="bar-row"><span class="n">Hypernova</span> <span class="bar"><i></i></span> <span class="v tnum">$1.89M</span></li></ul>';
  assert.deepEqual(payout.homeBars(bars), [{ name: 'Hypernova', value: '$1.89M' }]);
});

test('verify-payout-invariants: an invalid --base exits 2', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payout-invariants-'));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist);
  const script = path.join(__dirname, 'scripts/verify-payout-invariants.mjs');
  const r = spawnSync(process.execPath, [script, '--repo', dir, '--dist', dist, '--base', 'no-such-ref'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(`${r.stdout}${r.stderr}`, /--base no-such-ref is not a commit/);
});

const northbook = { name: 'Northbook', slug: 'northbook', cat: 'onchain', maxDrawdown: '6%', split: '80%', maxAccount: '$100k' };
const northbookRow = '<li class="firm" data-cat="onchain" data-name="northbook"> <a class="f-link" href="/firms/northbook">Northbook</a> <span class="r c-dd t-m">6%</span> </li>';
const northbookLlms = (rows) => `## Onchain Prop Firm Comparison\n\n| Firm | Country | Profit Split | Max |\n|---|---|---|---|\n${rows}\n\n### Prediction Markets Prop Firms\n\n| Firm | Country | Profit Split | Max |\n|---|---|---|---|\n\n### Crypto (offchain) Prop Firms\n\n| Firm | Country | Profit Split | Max |\n|---|---|---|---|\n`;
const northbookCard = '<li class="rev"><h3 class="h4">Northbook</h3><ul class="tags"><li>80% split</li></ul></li>';

test('verify-payout-invariants: C1 fails when a homepage slug is listed twice', () => {
  assert.equal(payout.checkC1(northbookRow, [northbook]).problems.length, 0);
  const problems = payout.checkC1(northbookRow + northbookRow, [northbook]).problems;
  assert.ok(problems.some((p) => /northbook/.test(p) && /2 times/.test(p)));
});

test('verify-payout-invariants: C2 fails when an llms.txt name is listed twice', () => {
  const once = '| Northbook | X | 80% | $100k |\n';
  assert.equal(payout.checkC2(northbookLlms(once), [northbook]).problems.length, 0);
  const problems = payout.checkC2(northbookLlms(once + once), [northbook]).problems;
  assert.ok(problems.some((p) => /Northbook/.test(p) && /2 times/.test(p)));
});

test('verify-payout-invariants: C4 fails when a compare card name is listed twice', () => {
  assert.equal(payout.checkC4(northbookCard, [northbook]).problems.length, 0);
  const problems = payout.checkC4(northbookCard + northbookCard, [northbook]).problems;
  assert.ok(problems.some((p) => /Northbook/.test(p) && /2 times/.test(p)));
});
