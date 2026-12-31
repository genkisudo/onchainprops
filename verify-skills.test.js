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
  const html = '<a href="/firms/propr">a</a><a href="#firms">b</a><a href="https://x.com/">c</a><a href="mailto:a@b.c">d</a><img src="/img/a.png"><a href="//cdn/x">e</a><a href="https://onchainprops.xyz/growth">f</a>';
  assert.deepEqual(site.internalHrefs(html).sort(), ['#firms', '/firms/propr', '/growth', '/img/a.png']);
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

test('verify-payout-invariants: --base with no value exits 2', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payout-invariants-'));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist);
  const script = path.join(__dirname, 'scripts/verify-payout-invariants.mjs');
  const r = spawnSync(process.execPath, [script, '--repo', dir, '--dist', dist, '--base'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(`${r.stdout}${r.stderr}`, /--base needs a git ref/);
});

test('verify-payout-invariants: C4 reads nested tags from a built compare card and fails a wrong split', () => {
  const card = fs.readFileSync(path.join(__dirname, 'verify-skills-fixtures/compare-card-hypernova.html'), 'utf8');
  const parsed = payout.compareCards(card);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Hypernova');
  assert.ok(parsed[0].tags.some((t) => /split/i.test(t)));
  const hypernova = { name: 'Hypernova', split: '80% (90% add-on)' };
  assert.equal(payout.checkC4(card, [hypernova]).problems.length, 0);
  const wrong = card.replace(/80% split/, '12% split');
  assert.ok(payout.checkC4(wrong, [hypernova]).problems.some((p) => /12%/.test(p)));
  const noSplit = card.replace(/<li>[^<]*split[^<]*<\/li>/, '<li>Hyperliquid</li>');
  assert.ok(payout.checkC4(noSplit, [hypernova]).problems.some((p) => /no split tag/.test(p)));
});

test('verify-payout-invariants: C4 accepts a non-percent split tag that matches firms.json', () => {
  const card = '<li class="rev"><h3 class="h4">Northbook</h3><ul class="tags"><li>Fixed payout up to $6K</li><li>Max $100,000</li></ul></li>';
  assert.equal(payout.checkC4(card, [{ ...northbook, split: 'Fixed payout' }]).problems.length, 0);
});

test('verify-payout-invariants: C4 fails a card whose name is not a visible or hidden firm', () => {
  const problems = payout.checkC4(northbookCard, [{ ...northbook, name: 'Other', slug: 'other' }]).problems;
  assert.ok(problems.some((p) => /Northbook/.test(p) && /not a visible firm/.test(p)));
  assert.equal(payout.checkC4(northbookCard, [], [{ name: 'Northbook' }]).problems.length, 0);
});

test('verify-payout-invariants: F3 payout failures are classified apart from daily feeds', () => {
  const feeds = {
    'vault.json': { ok: true, reportOnly: false, failedChecks: [], error: null },
    'payouts.json': { ok: false, reportOnly: true, failedChecks: ['duplicates'], error: 'duplicate tx' },
    'carrot.json': { ok: false, reportOnly: true, failedChecks: ['windowOrder'], error: '24h > 7d' },
  };
  const { content, stale, payout: payoutFails } = payout.classifyFeedFailures(feeds);
  assert.deepEqual(content, []);
  assert.deepEqual(stale, []);
  assert.equal(payoutFails.length, 2);
  assert.match(payoutFails[0], /payouts\.json/);
});

test('verify-payout-invariants: missing payout counts fail', () => {
  const card = { stats: { 'Lifetime paid': { value: '$1', small: null } } };
  const problems = payout.missingPayoutCountProblems('Northbook', card, { payoutCount: { lifetime: 3 }, uniqueRecipients: { lifetime: 2 } });
  assert.ok(problems.some((p) => /Payouts, 30 days/.test(p)));
  const recipients = payout.recipientCountProblems('Northbook', card, '<p>no table</p>', { totals: { uniqueRecipients: { '30d': 1, lifetime: 2 } }, wallets: [] }, {});
  assert.ok(recipients.some((p) => /Recipients, 30 days/.test(p)));
});

test('verify-payout-invariants: C5 reads Carrot recipient counts from the per-wallet table', () => {
  const table = fs.readFileSync(path.join(__dirname, 'verify-skills-fixtures/carrot-wallet-table.html'), 'utf8');
  const card = { stats: { 'Payouts, 30 days': { value: '7', small: '145 lifetime' } } };
  const chains = { hyperevm: { name: 'HyperEVM' }, arbitrum: { name: 'Arbitrum' } };
  const firm = {
    totals: { uniqueRecipients: { '30d': 4, lifetime: 47 } },
    wallets: [
      { role: 'payout', chain: 'hyperevm', address: '0x4aab0001', uniqueRecipients: { '30d': 2, lifetime: 18 } },
      { role: 'payout', chain: 'arbitrum', address: '0x4aab0001', uniqueRecipients: { '30d': 2, lifetime: 10 } },
      { role: 'payout', chain: 'hyperevm', address: '0x77f20002', uniqueRecipients: { '30d': 0, lifetime: 11 } },
      { role: 'payout', chain: 'arbitrum', address: '0x77f20002', uniqueRecipients: { '30d': 0, lifetime: 21 } },
    ],
  };
  assert.equal(payout.recipientCountProblems('Carrot Funding', card, table, firm, chains).length, 0);
  firm.wallets[0].uniqueRecipients['30d'] = 9;
  const problems = payout.recipientCountProblems('Carrot Funding', card, table, firm, chains);
  assert.ok(problems.some((p) => /0x4aab, HyperEVM/.test(p) && /Recipients, 30 days/.test(p) && /9/.test(p)));
});

test('verify-payout-invariants: an empty homepage payout chart is empty, not missing', () => {
  assert.deepEqual(payout.homeBars('<ul class="bars"></ul>'), []);
  assert.equal(payout.homeBars('<p>no chart</p>'), null);
});

test('verify-payout-invariants: a hidden firm linked from a blog page is a failure', () => {
  const firm = { name: 'HiddenCo', slug: 'hiddenco' };
  const html = '<a href="/firms/hiddenco">HiddenCo</a>';
  assert.match(payout.hiddenFirmLinkProblem('/blog/example.html', html, firm), /blog\/example\.html/);
  assert.equal(payout.hiddenFirmLinkProblem('/firms/hiddenco.html', html, firm), null);
});

test('verify-payout-invariants: git show treats only a missing path as a new file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'payout-base-'));
  spawnSync('git', ['init'], { cwd: dir });
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  spawnSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'vault.json'), '{"ok":true}\n');
  spawnSync('git', ['add', 'vault.json'], { cwd: dir });
  spawnSync('git', ['commit', '-m', 'seed'], { cwd: dir });
  assert.equal(payout.readBaseFile(dir, 'HEAD', 'vault.json').status, 'ok');
  assert.equal(payout.readBaseFile(dir, 'HEAD', 'carrot.json').status, 'new');
  const notRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'payout-norepo-'));
  assert.equal(payout.readBaseFile(notRepo, 'HEAD', 'vault.json').status, 'error');
});
