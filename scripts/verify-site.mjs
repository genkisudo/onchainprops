#!/usr/bin/env node
/**
 * Browser check of the built site, for the verify-onchainprops-site skill.
 *
 *   node scripts/verify-site.mjs <base URL> <output dir> [--repo <repo root>] [--firm hypernova] [--blog what-is-hyperliquid]
 *
 * Serve the strict build first (see the verify-onchainprops-site skill: preview on a free port).
 * Opens home, compare, one firm page and one blog post at 1280x800 and 390x844, and checks:
 *   - no console errors or page errors, 0 CSP violations, <html> has class "js"
 *   - the firm table on the homepage: tabs, chips, search and sort change the rows, and the address follows
 *   - copy buttons ([data-copy]) put the code on the clipboard and say "Copied"
 *   - every affiliate or referral link (a firm website from firms.json, a ref= link, the ether.fi referral)
 *     has "sponsored" in rel
 *   - every internal link on every page of the sitemap resolves, fragments included
 * Writes <output dir>/summary.json and the screenshots listed in the skill. Exit 1 when a check fails.
 *
 * Needs playwright-core, which is not a dependency of this repo. It is looked up in PLAYWRIGHT_CORE
 * (path to the package), then in node_modules, then in the global pnpm folder. Chrome comes from
 * CHROME_PATH, default /usr/bin/google-chrome. Requests to other hosts are answered with an empty
 * reply, so the check needs no network and sends no analytics.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

export const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
];
export const ETHERFI = 'https://www.ether.fi/@327dc90e';
export const SITE_ORIGIN = 'https://onchainprops.xyz';
export const OVERALL_TIMEOUT_MS = 10 * 60 * 1000;
export const FETCH_TIMEOUT_MS = 15_000;

/** Firm website URLs that are affiliate links, as finish.mjs decides it: isAffiliate firms, website field. */
export function affiliateUrls(firms) {
  return new Set(['propFirms', 'cryptoPropFirms', 'predictionMarketFirms']
    .flatMap((k) => firms[k] ?? [])
    .filter((f) => f.isAffiliate && f.website)
    .map((f) => f.website));
}

const decode = (s) => s.replace(/&amp;|&#38;/g, '&');

/** Anchors of an HTML page: href, rel and target. */
export function anchors(html) {
  const out = [];
  for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
    const href = /\shref="([^"]*)"/.exec(tag)?.[1];
    if (href == null) continue;
    out.push({ href: decode(href), rel: /\srel="([^"]*)"/.exec(tag)?.[1] ?? '', target: /\starget="([^"]*)"/.exec(tag)?.[1] ?? '' });
  }
  return out;
}

/** Why a link counts as affiliate or referral, or null. */
export function referralReason(href, affiliates) {
  if (affiliates.has(href)) return 'firm website';
  if (/^https?:\/\/[^/]+\/[^#]*[?&]ref=/.test(href)) return 'ref= link';
  if (href === ETHERFI) return 'ether.fi referral';
  return null;
}

export function sponsoredProblems(page, html, affiliates) {
  const problems = [];
  for (const a of anchors(html)) {
    const why = referralReason(a.href, affiliates);
    if (why && !a.rel.split(/\s+/).includes('sponsored')) problems.push(`${page}: ${why} without rel="sponsored": ${a.href}`);
  }
  return problems;
}

/** Internal hrefs of a page. Absolute https://onchainprops.xyz links count as internal paths. */
export function internalHrefs(html) {
  const out = new Set();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const h = decode(m[1]).trim();
    if (!h || /^(mailto:|tel:|data:|javascript:|\/\/)/i.test(h)) continue;
    if (/^https?:\/\//i.test(h)) {
      try {
        const u = new URL(h);
        if (u.origin === SITE_ORIGIN) out.add(`${u.pathname}${u.search}${u.hash}`);
      } catch { /* ignore malformed URLs */ }
      continue;
    }
    out.add(h);
  }
  return [...out];
}

async function loadPlaywright() {
  const tried = [];
  const candidates = [];
  if (process.env.PLAYWRIGHT_CORE) candidates.push(process.env.PLAYWRIGHT_CORE);
  try { candidates.push(require.resolve('playwright-core')); } catch { tried.push('node_modules'); }
  const pnpm = '/usr/local/lib/pnpm/5/.pnpm';
  if (fs.existsSync(pnpm)) {
    for (const d of fs.readdirSync(pnpm).filter((d) => d.startsWith('playwright-core@')).sort().reverse()) {
      candidates.push(path.join(pnpm, d, 'node_modules/playwright-core'));
    }
  }
  for (const c of candidates) {
    try {
      const entry = fs.existsSync(c) && fs.statSync(c).isDirectory() ? require.resolve(c) : c;
      const mod = await import(pathToFileURL(entry).href);
      const chromium = mod.chromium ?? mod.default?.chromium;
      if (chromium) return { chromium, from: c };
    } catch (e) { tried.push(`${c}: ${e.message}`); }
  }
  throw new Error('playwright-core not found. Set PLAYWRIGHT_CORE to the package folder. Tried: ' + tried.join('; '));
}

const slug = (p) => (p === '/' ? 'home' : p.replace(/^\/|\.html$/g, '').replace(/\//g, '-'));

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
  const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  const [baseArg, outArg] = positional;
  if (!baseArg || !outArg) {
    console.error('Usage: node scripts/verify-site.mjs <base URL> <output dir> [--repo <repo root>] [--firm hypernova] [--blog what-is-hyperliquid]');
    process.exit(2);
  }
  const base = baseArg.replace(/\/$/, '');
  const out = path.resolve(outArg);
  const repo = path.resolve(opt('--repo', path.join(import.meta.dirname, '..')));
  const firm = opt('--firm', 'hypernova');
  const blog = opt('--blog', 'what-is-hyperliquid');

  const firms = JSON.parse(fs.readFileSync(path.join(repo, 'firms.json'), 'utf8'));
  const affiliates = affiliateUrls(firms);
  const { chromium, from } = await loadPlaywright();
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  let browser;
  const timeout = setTimeout(() => {
    console.error(`verify-site timed out after ${OVERALL_TIMEOUT_MS}ms`);
    Promise.resolve(browser?.close()).catch(() => {}).finally(() => process.exit(2));
  }, OVERALL_TIMEOUT_MS);
  try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });

  const pages = [
    { name: 'home', path: '/' },
    { name: 'compare', path: '/compare.html' },
    { name: 'firm', path: `/firms/${firm}` },
    { name: 'blog', path: `/blog/${blog}` },
  ];
  const summary = {
    base, repo, startedAt: new Date().toISOString(), playwrightCore: from,
    pages: [], interactions: [], affiliate: {}, internalLinks: {}, screenshots: [], failures: [],
  };
  const fail = (msg) => summary.failures.push(msg);
  const baseOrigin = new URL(base).origin;
  const stubbed = new Set();

  const newContext = async (vp) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await ctx.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.origin === baseOrigin || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
      stubbed.add(u.origin);
      return route.fulfill({ status: 204, body: '' });
    });
    await ctx.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.effectiveDirective || e.violatedDirective} -> ${e.blockedURI}`));
    });
    return ctx;
  };

  const watch = (page) => {
    const log = { consoleErrors: [], pageErrors: [], failedRequests: [] };
    page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => log.pageErrors.push(e.message));
    page.on('requestfailed', (r) => {
      const u = new URL(r.url());
      if (u.origin === baseOrigin) log.failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`);
    });
    return log;
  };

  const settle = async (page) => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
  };

  const shot = async (page, name, fullPage = false) => {
    const file = `${name}.png`;
    await page.screenshot({ path: path.join(out, file), fullPage });
    summary.screenshots.push(file);
  };

  // 1. Each page at each viewport
  for (const vp of VIEWPORTS) {
    const ctx = await newContext(vp);
    for (const p of pages) {
      const page = await ctx.newPage();
      const log = watch(page);
      const resp = await page.goto(base + p.path, { waitUntil: 'networkidle' }).catch((e) => { log.pageErrors.push('goto: ' + e.message); return null; });
      await settle(page);
      const info = await page.evaluate(() => ({
        hasJs: document.documentElement.classList.contains('js'),
        csp: window.__csp,
        title: document.title,
        h1: document.querySelector('h1')?.textContent.trim().replace(/\s+/g, ' ') ?? null,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      const rec = {
        page: p.name, path: p.path, viewport: `${vp.width}x${vp.height}`, status: resp?.status() ?? null,
        title: info.title, h1: info.h1, hasJs: info.hasJs, cspViolations: info.csp,
        consoleErrors: log.consoleErrors, pageErrors: log.pageErrors, failedRequests: log.failedRequests,
        horizontalOverflow: info.overflowX, scrollWidth: info.scrollWidth,
      };
      const where = `${p.path} at ${rec.viewport}`;
      if (rec.status !== 200) fail(`${where}: HTTP ${rec.status}`);
      if (!info.hasJs) fail(`${where}: <html> has no class "js"`);
      if (info.csp.length) fail(`${where}: ${info.csp.length} CSP violation(s): ${info.csp.join(', ')}`);
      if (log.consoleErrors.length) fail(`${where}: console errors: ${log.consoleErrors.join(' | ')}`);
      if (log.pageErrors.length) fail(`${where}: page errors: ${log.pageErrors.join(' | ')}`);
      if (log.failedRequests.length) fail(`${where}: failed same-origin requests: ${log.failedRequests.join(' | ')}`);
      summary.pages.push(rec);
      await shot(page, `${slug(p.path)}-${vp.name}-${vp.width}x${vp.height}`);
      if (vp.name === 'desktop') await shot(page, `${slug(p.path)}-desktop-full`, true);
      await page.close();
    }
    await ctx.close();
  }

  // 2. Firm table controls and copy buttons, at both viewports
  const rowsState = (page) => page.evaluate(() => {
    const rows = [...document.querySelectorAll('.firms .firm')];
    const vis = rows.filter((r) => !r.hidden && getComputedStyle(r).display !== 'none');
    return {
      total: rows.length,
      visible: vis.length,
      names: vis.map((r) => r.dataset.name),
      cats: vis.map((r) => r.dataset.cat),
      flags: vis.map((r) => r.dataset.flags),
      splits: vis.map((r) => Number(r.dataset.split)),
      prices: vis.map((r) => Number(r.dataset.price)),
      finds: vis.map((r) => r.dataset.find),
      shown: document.querySelector('[data-shown]')?.textContent.trim() ?? null,
      search: location.search,
    };
  });
  const showAll = async (page) => {
    const b = page.locator('[data-show-all]');
    if (await b.count() && await b.first().isVisible()) { await b.first().click(); await page.waitForTimeout(500); }
  };
  const step = (name, vp, ok, detail) => {
    summary.interactions.push({ check: name, viewport: vp, ok, detail });
    if (!ok) fail(`${name} at ${vp}: ${detail}`);
  };

  for (const vp of VIEWPORTS) {
    const v = `${vp.width}x${vp.height}`;
    const ctx = await newContext(vp);
    const page = await ctx.newPage();
    const log = watch(page);
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    await settle(page);
    await showAll(page);
    const all = await rowsState(page);
    step('home table renders rows', v, all.visible > 0, `${all.visible} of ${all.total} rows visible`);

    // tabs
    for (const cat of ['onchain', 'offchain', 'prediction']) {
      const tab = page.locator(`.compare .tab[data-cat="${cat}"]`);
      if (!(await tab.count())) { step(`home tab ${cat}`, v, false, 'tab missing'); continue; }
      await tab.click(); await page.waitForTimeout(700);
      await showAll(page);
      const s = await rowsState(page);
      const expected = await page.evaluate((c) => [...document.querySelectorAll('.firms .firm')].filter((r) => r.dataset.cat === c).length, cat);
      const ok = s.visible === expected && s.cats.every((c) => c === cat) && new URLSearchParams(s.search).get('type') === cat
        && (await tab.getAttribute('aria-selected')) === 'true';
      step(`home tab ${cat}`, v, ok, `${s.visible} visible, ${expected} rows have data-cat=${cat}, address "${s.search}"`);
    }
    await page.locator('.compare .tab[data-cat="all"]').click(); await page.waitForTimeout(700);

    // chip: on phones unpressed chips are hidden by design, so the chip is checked on desktop and the
    // same filter is checked on phones through the shared address ?filter=tracked
    const chip = page.locator('.chip[data-flag="tracked"]');
    const chipVisible = await chip.isVisible();
    if (chipVisible) { await chip.click(); await page.waitForTimeout(700); }
    else { await page.goto(base + '/?filter=tracked', { waitUntil: 'networkidle' }); await page.waitForTimeout(500); }
    await showAll(page);
    let s = await rowsState(page);
    const expectedTracked = await page.evaluate(() => [...document.querySelectorAll('.firms .firm')].filter((r) => r.dataset.flags.split(' ').includes('tracked')).length);
    step(chipVisible ? 'home chip "tracked"' : 'home filter "tracked" from the address (chips are hidden on this width)', v,
      s.visible === expectedTracked && s.visible < all.visible && s.flags.every((f) => f.split(' ').includes('tracked'))
      && (!chipVisible || (await chip.getAttribute('aria-pressed')) === 'true') && /filter=tracked/.test(s.search),
      `${s.visible} visible, ${expectedTracked} rows flagged tracked, address "${s.search}"`);
    if (chipVisible) { await chip.click(); await page.waitForTimeout(700); }
    else { await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(500); }

    // search
    await page.locator('.search input').fill('propr'); await page.waitForTimeout(700);
    await showAll(page);
    s = await rowsState(page);
    step('home search "propr"', v, s.visible >= 1 && s.visible < all.visible && s.finds.every((f) => f.includes('propr')) && /q=propr/.test(s.search),
      `${s.visible} visible: ${s.names.join(', ')}; address "${s.search}"`);
    await page.locator('.search input').fill(''); await page.waitForTimeout(700);

    // sort: dropdown on desktop, the sort button on phones (toggles profit split / original order)
    const dropdown = await page.locator('.sort-field').isVisible();
    const pickSort = async (value) => {
      if (dropdown) {
        await page.locator('.sort-field').click(); await page.waitForTimeout(300);
        await page.locator(`.sort-list [data-value="${value}"]`).click(); await page.waitForTimeout(800);
      } else {
        await page.locator('[data-sort-toggle]').click(); await page.waitForTimeout(800);
      }
    };
    await pickSort('split');
    await showAll(page);
    s = await rowsState(page);
    const desc = s.splits.every((x, i) => i === 0 || s.splits[i - 1] >= x);
    step(dropdown ? 'home sort by profit split (dropdown)' : 'home sort by profit split (sort button)', v, desc && /sort=split/.test(s.search) && s.visible === all.visible,
      `splits ${s.splits.join(', ')}; address "${s.search}"`);
    await shot(page, `home-${vp.name}-sorted-by-split`);
    if (dropdown) {
      await pickSort('price');
      await showAll(page);
      s = await rowsState(page);
      const asc = s.prices.every((x, i) => i === 0 || s.prices[i - 1] <= x);
      step('home sort by $100k price (dropdown)', v, asc && /sort=price/.test(s.search), `prices ${s.prices.join(', ')}; address "${s.search}"`);
    } else {
      await pickSort('order');
      await showAll(page);
      s = await rowsState(page);
      const back = !/sort=/.test(s.search);
      step('home sort button returns to the original order', v, back, `address "${s.search}"`);
    }

    // a shared filtered address opens filtered
    await page.goto(base + '/?type=prediction', { waitUntil: 'networkidle' }); await page.waitForTimeout(500);
    await showAll(page);
    s = await rowsState(page);
    step('home opens filtered from the address (?type=prediction)', v, s.visible > 0 && s.visible < all.visible && s.cats.every((c) => c === 'prediction'),
      `${s.visible} visible: ${s.names.join(', ')}`);
    if (log.pageErrors.length || log.consoleErrors.length) fail(`home interactions at ${v}: ${[...log.consoleErrors, ...log.pageErrors].join(' | ')}`);
    await page.close();

    // compare page: it is a guide with a contents list, not the firm table
    const cp = await ctx.newPage();
    const clog = watch(cp);
    await cp.goto(base + '/compare.html', { waitUntil: 'networkidle' });
    await settle(cp);
    const controls = await cp.evaluate(() => ({
      tableControls: document.querySelectorAll('.compare .tab[data-cat], .chip[data-flag], .sort-field, .search input').length,
      toc: [...document.querySelectorAll('[data-toc] a[href^="#"]')].map((a) => a.getAttribute('href')),
    }));
    if (controls.tableControls) {
      step('compare table controls', v, false, 'compare has table controls now; extend this script to use them');
    } else {
      summary.interactions.push({ check: 'compare filters/sort', viewport: v, ok: true, detail: 'not applicable: /compare.html is the comparison guide and has no filter or sort controls; the firm table with filters is on the homepage' });
    }
    let tocOk = controls.toc.length > 0;
    const tocDetail = [];
    for (const h of controls.toc) {
      const a = cp.locator(`[data-toc] a[href="${h}"]`).first();
      if (!(await a.isVisible())) { tocDetail.push(`${h} not visible`); continue; }
      await a.click(); await cp.waitForTimeout(700);
      const r = await cp.evaluate((h) => {
        const t = document.getElementById(h.slice(1));
        if (!t) return 'no target';
        const top = t.getBoundingClientRect().top;
        return { hash: location.hash, top: Math.round(top), inView: top >= -5 && top < window.innerHeight };
      }, h);
      const ok = r !== 'no target' && r.hash === h && r.inView;
      if (!ok) tocOk = false;
      tocDetail.push(`${h}: ${JSON.stringify(r)}`);
    }
    step('compare contents links jump to their sections', v, tocOk, tocDetail.join('; '));
    if (clog.pageErrors.length || clog.consoleErrors.length) fail(`compare interactions at ${v}: ${[...clog.consoleErrors, ...clog.pageErrors].join(' | ')}`);
    await cp.close();

    // copy buttons on compare and discount codes
    for (const p of ['/compare.html', '/discount-codes']) {
      const bp = await ctx.newPage();
      await bp.goto(base + p, { waitUntil: 'networkidle' });
      await settle(bp);
      const btns = bp.locator('[data-copy]');
      const n = await btns.count();
      let clicked = 0;
      let copyFailed = false;
      const details = [];
      for (let i = 0; i < n; i++) {
        const b = btns.nth(i);
        if (!(await b.isVisible())) continue;
        const code = await b.getAttribute('data-copy');
        await b.scrollIntoViewIfNeeded();
        await b.click(); await bp.waitForTimeout(250);
        const label = (await b.locator('.promo-btn').textContent().catch(() => ''))?.trim();
        const clip = await bp.evaluate(() => navigator.clipboard.readText()).catch((e) => 'clipboard error: ' + e.message);
        const ok = label === 'Copied' && clip === code;
        if (!ok) {
          copyFailed = true;
          fail(`copy button ${i + 1} on ${p} at ${v}: label "${label}", clipboard "${clip}", code "${code}"`);
        }
        details.push(`${code}: ${ok ? 'ok' : 'FAIL'}`);
        clicked++;
        if (clicked === 1) await shot(bp, `${slug(p)}-${vp.name}-copy`);
        await bp.waitForTimeout(1500);
      }
      step(`copy buttons on ${p}`, v, n > 0 && clicked > 0 && !copyFailed, `${clicked} of ${n} clicked: ${details.join(', ')}`);
      await bp.close();
    }
    await ctx.close();
  }
  await browser.close();
  browser = null;

  // 3. Affiliate links and internal links, over every page in the sitemap plus 404
  const get = async (p) => {
    const r = await fetch(base + p, { redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch((e) => ({ status: 0, error: e.message }));
    return r;
  };
  const sitemap = await (await get('/sitemap.xml')).text();
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const pagePaths = [...new Set([...locs, '/404.html'])];
  const htmlOf = new Map();
  for (const p of pagePaths) {
    const r = await get(p);
    if (r.status !== 200) { fail(`sitemap page ${p}: HTTP ${r.status}`); continue; }
    htmlOf.set(p, await r.text());
  }
  const affProblems = [];
  let affLinks = 0;
  const affSeen = new Set();
  for (const [p, html] of htmlOf) {
    for (const a of anchors(html)) if (referralReason(a.href, affiliates)) { affLinks++; affSeen.add(a.href); }
    affProblems.push(...sponsoredProblems(p, html, affiliates));
  }
  summary.affiliate = { pages: htmlOf.size, referralLinks: affLinks, distinctUrls: [...affSeen].sort(), problems: affProblems };
  if (affLinks === 0) fail('no affiliate or referral links found');
  for (const x of affProblems) fail(x);

  const ids = new Map();
  const idsOf = async (p) => {
    if (ids.has(p)) return ids.get(p);
    let html = htmlOf.get(p);
    if (html == null) { const r = await get(p); html = r.status === 200 ? await r.text() : ''; }
    const set = new Set([...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => m[1]));
    ids.set(p, set);
    return set;
  };
  const status = new Map();
  const statusOf = async (p) => {
    if (!status.has(p)) status.set(p, (await get(p)).status);
    return status.get(p);
  };
  const linkProblems = [];
  let checked = 0;
  for (const [p, html] of htmlOf) {
    for (const h of internalHrefs(html)) {
      const u = new URL(h, 'http://x' + p);
      if (!u.pathname.startsWith('/')) continue;
      checked++;
      const st = await statusOf(u.pathname);
      if (st !== 200) { linkProblems.push(`${p}: ${h} -> HTTP ${st}`); continue; }
      if (u.hash && u.hash.length > 1 && /\.html$|^\/[^.]*$/.test(u.pathname) || u.hash && u.pathname.endsWith('/')) {
        const frag = decodeURIComponent(u.hash.slice(1));
        if (frag && !(await idsOf(u.pathname)).has(frag)) linkProblems.push(`${p}: ${h} -> no element with id "${frag}"`);
      }
    }
  }
  summary.internalLinks = { pages: htmlOf.size, checked, problems: [...new Set(linkProblems)] };
  for (const x of summary.internalLinks.problems) fail(x);

  summary.stubbedHosts = [...stubbed].sort();
  summary.finishedAt = new Date().toISOString();
  summary.ok = summary.failures.length === 0;
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');

  console.log(`Checked ${summary.pages.length} page views on ${base}. Playwright: ${from}`);
  for (const r of summary.pages) console.log(`  ${r.path} ${r.viewport}: HTTP ${r.status}, js=${r.hasJs}, CSP ${r.cspViolations.length}, console ${r.consoleErrors.length}, page errors ${r.pageErrors.length}, overflow ${r.horizontalOverflow}`);
  for (const i of summary.interactions) console.log(`  ${i.ok ? 'ok  ' : 'FAIL'} ${i.check} [${i.viewport}]: ${i.detail}`);
  console.log(`  affiliate/referral links: ${affLinks} on ${htmlOf.size} pages, ${affProblems.length} without sponsored`);
  console.log(`  internal links: ${checked} checked on ${htmlOf.size} pages, ${summary.internalLinks.problems.length} broken`);
  console.log(`  screenshots: ${summary.screenshots.length} in ${out}`);
  if (summary.failures.length) { console.log(`${summary.failures.length} failure(s):`); for (const f of summary.failures) console.log('  - ' + f); }
  else console.log('All checks passed.');
  process.exitCode = summary.ok ? 0 : 1;
  } finally {
    clearTimeout(timeout);
    if (browser) await browser.close().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((e) => { console.error(e); process.exit(2); });
}
