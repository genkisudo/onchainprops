// Runs after Astro has written dist (see astro.config.mjs):
// 1. page.html instead of page/index.html, and links in the form the site has always used, so every old address keeps working
// 2. title, description and structured data from the generated page in the repository root, if there is one
// 3. files for search engines and feeds, sitemap.xml
// 4. a check of all links. STRICT=1 (pull requests) turns the warnings into an error
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SITE = 'https://onchainprops.xyz';
const COPY = ['robots.txt', 'feed.xml', 'llms.txt', 'llms-full.txt', 'firms.json', 'payouts.json', 'balance.json', 'site.webmanifest', 'icon-192.png',
  'og-image.png', 'amplitude.min.js', 'BingSiteAuth.xml', 'googlebb6abd1b4e2ee397.html', 'CNAME'];

export default function finish(dist) {
  const ROOT = path.join(process.cwd(), '..');
  const root = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { return null; } };
  const all = (dir = '') => fs.readdirSync(path.join(dist, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${dir}${e.name}/`) : [dir + e.name]));

  // 1. addresses
  for (const f of all().filter((x) => x.endsWith('/index.html'))) {
    fs.renameSync(path.join(dist, f), path.join(dist, f.replace('/index.html', '.html')));
    if (!fs.readdirSync(path.join(dist, path.dirname(f))).length) fs.rmdirSync(path.join(dist, path.dirname(f)));
  }
  const pages = all().filter((f) => f.endsWith('.html'));
  const key = (p) => p.replace(/\.html$/, '').replace(/\/$/, '').replace(/^\/index$/, '') || '/';
  const oldMap = root('sitemap.xml') ?? '';
  const canon = Object.fromEntries(pages.map((f) => [key('/' + f), key('/' + f)]));
  for (const [, loc] of oldMap.matchAll(/<loc>https:\/\/onchainprops\.xyz([^<]*)<\/loc>/g)) if (canon[key(loc)]) canon[key(loc)] = loc;

  for (const f of COPY) if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(dist, f));
  const indexNowKey = (root('_indexnow/key.txt') ?? '').trim();
  if (indexNowKey) fs.copyFileSync(path.join(ROOT, `${indexNowKey}.txt`), path.join(dist, `${indexNowKey}.txt`));

  const problems = [];
  const sponsored = new Set(['propFirms', 'cryptoPropFirms', 'predictionMarketFirms'].flatMap((k) => JSON.parse(root('firms.json'))[k]).filter((x) => x.isAffiliate).map((x) => x.website));
  const files = new Set(all().map((f) => '/' + f));
  const link = (href, f) => {
    const [, p, tail] = href.match(/^([^?#]*)(.*)$/);
    if (canon[key(p)]) return canon[key(p)] + tail;
    if (!files.has(p)) problems.push(`${f}: no page ${href}`);
    return href;
  };

  const hashes = {}, html = {};
  for (const f of pages) {
    let s = fs.readFileSync(path.join(dist, f), 'utf8');
    s = s.replace(/(<a\b[^>]*?\shref=")(\/[^"]*)"/g, (_, a, h) => `${a}${link(h, f)}"`)
      .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")https:\/\/onchainprops\.xyz([^"]*)"/g, (_, a, h) => `${a}${SITE}${canon[key(h)] ?? h}"`)
      .replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (_, a, j, z) => a + j.replace(/https:\/\/onchainprops\.xyz(\/[\w/.-]*)/g, (u, p) => (canon[key(p)] ? SITE + canon[key(p)] : u)) + z);

    // 2. head
    const was = f !== '404.html' && root(f);
    if (was) {
      const title = was.match(/<title>([\s\S]*?)<\/title>/)?.[1].trim(), desc = was.match(/<meta name="description"\s+content="([^"]*)"/)?.[1];
      if (title) s = s.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`).replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + title.replace(/"/g, '&quot;'));
      if (desc) s = s.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, a) => a + desc);
      const LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
      const list = (x) => [...x.matchAll(LD)].flatMap((m) => { const j = JSON.parse(m[1]); return j['@graph'] ? j['@graph'].map((o) => ({ '@context': 'https://schema.org', ...o })) : [j]; });
      const mine = list(s), gen = list(was);
      if (gen.length) {
        // questions are the ones shown on this page
        const faq = mine.find((x) => x['@type'] === 'FAQPage');
        const crumbs = mine.find((x) => x['@type'] === 'BreadcrumbList');
        const out = [...gen.filter((x) => x['@type'] !== 'FAQPage' && !(crumbs && x['@type'] === 'BreadcrumbList')), ...(crumbs ? [crumbs] : []), ...(faq ? [faq] : [])];
        s = s.replace(LD, '').replace('</head>', () => `${out.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('')}</head>`);
      }
    }
    // affiliate links always carry rel="sponsored"
    s = s.replace(/<a\b[^>]*?\shref="(https?:[^"]*)"[^>]*>/g, (tag, u) => {
      const h = u.replace(/&amp;|&#38;/g, '&');
      if (!(sponsored.has(h) || /[?&]ref=/.test(h)) || /\srel="[^"]*\bsponsored\b/.test(tag)) return tag;
      return /\srel="/.test(tag) ? tag.replace(/\srel="/, ' rel="sponsored ') : tag.replace('<a', '<a rel="sponsored noopener"');
    });
    fs.writeFileSync(path.join(dist, f), s);
    html[f] = s;
    const body = s.slice(s.indexOf('<main'), s.indexOf('</main>')).replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (f !== '404.html') hashes[canon[key('/' + f)]] = crypto.createHash('sha1').update(body + s.match(/<title>.*?<\/title>/s)[0]).digest('hex').slice(0, 12);
  }
  // security & structured-data checks
  for (const f of pages) {
    const s = html[f];
    const csp = s.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
    if (!csp) problems.push(`${f}: missing CSP meta`);
    for (const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const attrs = m[1], body = m[2];
      const type = (attrs.match(/\btype="([^"]+)"/i)?.[1] ?? '').toLowerCase();
      if (type && type !== 'module' && type !== 'text/javascript' && type !== 'application/javascript') continue;
      if (/\bsrc=/i.test(attrs)) continue;
      const hash = 'sha256-' + crypto.createHash('sha256').update(body, 'utf8').digest('base64');
      if (!csp || !csp.includes(`'${hash}'`)) problems.push(`${f}: unhashed inline script (${hash})`);
    }
    const mainText = s.slice(s.indexOf('<main'), s.indexOf('</main>'))
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    for (const m of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const j = JSON.parse(m[1]);
      if (j['@type'] !== 'FAQPage') continue;
      for (const q of (j.mainEntity || [])) {
        const qText = String(q.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (qText && !mainText.includes(qText)) problems.push(`${f}: FAQPage question not visible in <main> (${q.name})`);
      }
    }
  }
  // BreadcrumbList must match the visible breadcrumb
  if (process.env.STRICT) for (const f of pages) {
    const s = html[f];
    const text = (x) => x.replace(/<[^>]+>/g, ' ')
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim();
    const nav = s.match(/<nav\b[^>]*\baria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/);
    const visible = nav ? [...nav[1].matchAll(/<(a|b)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => text(m[2])) : [];
    const h1 = text(s.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? '');
    const title = text(s.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
    for (const m of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const j = JSON.parse(m[1]);
      for (const o of (j['@graph'] ?? [j])) {
        if (o['@type'] !== 'BreadcrumbList') continue;
        const names = (o.itemListElement ?? []).map((x) => x.name);
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const last = names[names.length - 1];
        if (!nav) continue; // about, blog index and resources show no breadcrumb
        const norm = (x) => String(x).replace(/[\u2010\u2011]/g, '-');
        const ok = same(names, visible) || (visible.length > 0 && names.length === visible.length + 1 && same(names.slice(0, -1), visible) && (norm(last) === norm(h1) || norm(last) === norm(title)));
        if (!ok) problems.push(f + ': BreadcrumbList mismatch: JSON-LD ' + JSON.stringify(names) + ' vs visible ' + JSON.stringify(visible));
      }
    }
  }
  const listed = html['all-firms.html'] ?? '';
  for (const [, u] of listed.slice(listed.indexOf('<main'), listed.indexOf('</main>')).matchAll(/<a\b[^>]*?\shref="(https?:[^"]*)"/g)) {
    const h = u.replace(/&amp;|&#38;/g, '&');
    if (sponsored.has(h) || /[?&]ref=/.test(h)) problems.push(`all-firms.html: affiliate link ${h}`);
  }
  // links to a place on a page
  for (const f of pages) for (const [, h] of html[f].matchAll(/<a\b[^>]*?\shref="((?:\/[^"]*)?#[^"]+)"/g)) {
    const [p, id] = h.split('#'), to = p ? pages.find((x) => key('/' + x) === key(p)) : f;
    if (to && !html[to].includes(`id="${id}"`) && !html[to].includes(`id=${id}`)) problems.push(`${f}: no place ${h}`);
  }

  // 3. sitemap: the generated one, minus pages that do not exist here, plus pages that exist only here
  const hidden = new Set(['propFirms', 'cryptoPropFirms', 'predictionMarketFirms'].flatMap((k) => JSON.parse(root('firms.json'))[k]).filter((x) => x.hidden).map((x) => '/firms/' + x.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '')));
  const have = new Set();
  let map = oldMap.replace(/(?:[ \t]*<!--[^>]*-->\s*)?[ \t]*<url>[\s\S]*?<\/url>\s*?\n/g, (u) => {
    const p = u.match(/<loc>https:\/\/onchainprops\.xyz([^<]*)/)[1];
    if (!canon[key(p)] && !files.has(p)) { problems.push(`sitemap.xml: no page ${p}`); return ''; }
    have.add(key(p));
    return u;
  });
  // pages that exist only in _web: last real edit of the page itself
  const ASTRO_ONLY = {
    '/all-firms': { lastmod: '2026-12-28', changefreq: 'weekly', priority: '0.6' },
    '/faq': { lastmod: '2026-12-23', changefreq: 'monthly', priority: '0.6' },
    '/growth': { lastmod: '2026-12-24', changefreq: 'monthly', priority: '0.7' },
  };
  const extra = Object.keys(hashes).filter((p) => !have.has(key(p)) && !hidden.has(key(p)));
  map = map.replace('</urlset>', () => extra.map((p) => { const m = ASTRO_ONLY[key(p)]; return m ? `  <url>\n    <loc>${SITE}${p}</loc>\n    <lastmod>${m.lastmod}</lastmod>\n    <changefreq>${m.changefreq}</changefreq>\n    <priority>${m.priority}</priority>\n  </url>\n` : `  <url>\n    <loc>${SITE}${p}</loc>\n  </url>\n`; }).join('') + '</urlset>');
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), map);
  // what is published: indexnow.mjs compares it with the previous version
  fs.writeFileSync(path.join(dist, 'pages.json'), JSON.stringify({ build: process.env.GITHUB_RUN_ID ?? 'local', pages: hashes }, null, 1));

  console.log(`Pages: ${pages.length}, in sitemap.xml: ${[...map.matchAll(/<loc>/g)].length}`);
  // 4.
  for (const p of new Set(problems)) console.warn(`! ${p}`);
  if (process.env.STRICT && problems.length) throw new Error(`${problems.length} broken links, see above`);
}
