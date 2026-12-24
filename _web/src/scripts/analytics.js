// Amplitude, the same project and event names as on the previous version of the site.
// The library loads after the page; events that happen earlier wait in a queue.
const KEY = '488e252410ff9dc7ba7cfd5efac999f1';
const queue = [];
let ready = false;
const track = (...a) => {
  if (ready) { try { window.amplitude.track(...a); } catch { /* analytics never breaks the page */ } } else if (queue.length < 50) queue.push(a);
};
const load = () => {
  const s = document.createElement('script');
  s.src = '/amplitude.min.js'; s.async = true;
  s.onload = () => {
    try {
      window.amplitude.init(KEY, { autocapture: { pageViews: { trackHistoryChanges: 'pathOnly' } }, remoteConfig: { fetchRemoteConfig: false } });
      ready = true;
      queue.splice(0).forEach((a) => track(...a));
    } catch { /* same */ }
  };
  document.body.append(s);
};
// only on the live domain, so that local builds and previews do not count as visits
if (/(^|\.)onchainprops\.xyz$/.test(location.hostname) || window.__trackLocal) (document.readyState === 'complete' ? load() : addEventListener('load', load));

const $$ = (s) => [...document.querySelectorAll(s)];
const names = JSON.parse(document.getElementById('firm-hosts')?.textContent ?? '{}');
const idOf = (n) => n.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
const txt = (el) => el?.textContent.trim() ?? '';
const slug = /^\/firms\/([^/.]+)/.exec(location.pathname)?.[1];
const pageFirm = slug ? txt(document.querySelector('.fhero h1')) || null : null;
const PLACES = [['.firm', 'table_cta'], ['.codes-go, .codes', 'discount_page'], ['.revs', 'compare_card'], ['.fhero', 'top_cta'], ['.blog, .posts', 'blog'], ['.article', 'article_body'], ['footer', 'footer']];
const place = (a) => PLACES.find(([s]) => a.closest(s))?.[1] ?? 'other';
const firmIn = (el) => txt(el.closest('.firm')?.querySelector('.f-link')) || txt(el.closest('tr')?.querySelector('.codes-n')) || txt(el.closest('.revs > li')?.querySelector('h3')) || pageFirm;

const seen = (els, opt, fn) => {
  if (!('IntersectionObserver' in window)) return;
  const o = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) { fn(e.target); o.unobserve(e.target); } }), opt);
  els.filter(Boolean).forEach((x) => o.observe(x));
};
seen([document.getElementById('firms')], { threshold: 0.1 }, () => track('Firm List Viewed', { 'list name': 'Onchain Prop Firms', 'list position': 1 }));
seen([document.querySelector('.resources, .kit')], { threshold: 0.1 }, () => track('Resources Section Viewed', { 'section name': 'Resources', 'section position': 2 }));
seen($$('.firms > .firm'), { threshold: 0.25 }, (r) => {
  const n = txt(r.querySelector('.f-link')), rank = +r.dataset.order + 1;
  track('Firm Card Viewed', { 'firm id': idOf(n), 'firm name': n, 'firm rank': rank, 'list position': rank });
});

const visible = () => $$('.firms > .firm').filter((r) => !r.hidden).length;
const later = (name, props) => setTimeout(() => track(name, { ...props(), 'visible count': visible() }), 400); // the table fades out before it changes
document.addEventListener('click', (e) => {
  const at = (s) => e.target.closest(s);
  const copy = at('[data-copy]');
  if (copy) {
    const n = firmIn(copy);
    return track('Discount Code Copied', { 'firm id': n ? idOf(n) : null, 'firm name': n, code: copy.dataset.copy, placement: place(copy), 'page path': location.pathname });
  }
  const q = at('.qa > button');
  if (q) return setTimeout(() => track(q.getAttribute('aria-expanded') === 'true' ? 'FAQ Expanded' : 'FAQ Collapsed', { question: txt(q.querySelector('.h5')) }));
  if (at('.compare [data-cat].tab')) return later('Table Category Selected', () => ({ section: 'firms', category: at('.tab').dataset.cat }));
  const chip = at('.chip[data-flag]');
  if (chip) return later('Table Filtered', () => ({ section: 'firms', filter: $$('.chip[aria-pressed="true"]').map((c) => c.dataset.flag).join(', ') || 'all' }));
  const sort = at('.sort-list [role=option]');
  if (sort) return track('Table Sorted', { section: 'firms', column: sort.dataset.value, direction: sort.dataset.value === 'split' ? 'desc' : 'asc' });
  const cat = at('[data-bcat]');
  if (cat) return track('Blog Filter Applied', { 'filter category': cat.dataset.bcat });

  const a = at('a[href]');
  if (!a) return undefined;
  const url = new URL(a.href, location.href), row = a.closest('.firm');
  if (!/^https?:$/.test(url.protocol)) return undefined;
  if (url.origin === location.origin) {
    const n = row && firmIn(a);
    if (n && url.pathname.startsWith('/firms/')) track('Firm Selected', { 'firm id': idOf(n), 'firm name': n, 'selection source': a.classList.contains('f-link') ? 'name_click' : 'firm_link', 'list position': +row.dataset.order + 1 });
    return undefined;
  }
  const res = a.closest('.res-grid .card, .kit .card, .kit .info');
  const isAffiliate = a.relList.contains('sponsored');
  const host = url.hostname.replace(/^www\./, ''), base = host.split('.').slice(-2).join('.');
  const n = row || a.closest('.codes, .revs') ? firmIn(a) : names[host] ?? names[base] ?? (isAffiliate ? pageFirm : null);
  if (res && !n) return track('Resource Link Opened', { 'resource title': txt(res.querySelector('h3')), 'resource type': txt(res.querySelector('.tag')).toLowerCase(), 'destination domain': url.hostname, 'section name': 'Resources' });
  if (n || isAffiliate) track('Firm Link Opened', { 'firm id': n ? idOf(n) : null, 'firm name': n, 'affiliate link': isAffiliate, placement: place(a), 'page path': location.pathname, 'destination domain': url.hostname });
  return undefined;
}, true);
document.addEventListener('audit-requested', () => track('Audit Requested', { 'page path': location.pathname }));
document.addEventListener('subscribed', () => track('Newsletter Subscribed', { placement: location.pathname === '/' ? 'home' : location.pathname.slice(1) }));

// old links to separate tables open the matching tab
const tab = { '#crypto-firms': 'offchain', '#prediction-firms': 'prediction' }[location.hash];
if (tab) { document.querySelector(`.compare .tab[data-cat="${tab}"]`)?.click(); document.getElementById('firms')?.scrollIntoView(); }
