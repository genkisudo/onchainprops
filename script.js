/**
 * @file script.js
 * @description Site interactions and Amplitude analytics. Tables and FAQ markup
 * are rendered statically by build.js; amplitude.min.js is lazy-loaded after
 * DOMContentLoaded so rendering never blocks on analytics.
 */

const AMPLITUDE_SRC = new URL('amplitude.min.js', document.currentScript?.src ?? location.href).href;

if (location.pathname.endsWith('/index.html')) {
    history.replaceState(null, '', location.pathname.slice(0, -10) + location.search + location.hash);
}

const analytics = {
    ready: false,
    queue: [],
    track(...args) {
        if (!this.ready) {
            if (this.queue.length < 50) this.queue.push(args);
            return;
        }
        try { amplitude.track(...args); } catch (_) {}
    },
    init(...args) {
        try {
            amplitude.init(...args);
            this.ready = true;
            this.queue.splice(0).forEach((a) => this.track(...a));
        } catch (_) {}
    }
};

// GEN:BEGIN firm-hosts
const FIRM_HOSTS = {"hn.xyz":"Hypernova","tolt.link":"Vanta Trading","app.propr.xyz":"Propr","bungee.exchange":"Bungee Funded Perps","next.vestmarkets.com":"Vest Capital","app.carrotfunding.io":"Carrot Funding","iceberg.cash":"Iceberg","northbook.xyz":"Northbook","trade.o2.app":"o2 Turbo","foxify.trade":"FUNDED by FOXIFY","fundingpredicts.com":"Funding Predicts","tradecatalyst.com":"Catalyst","cashed.fun":"Cashed","breakoutprop.com":"Breakout","sizeprop.com":"SizeProp","hyrotrader.com":"HyroTrader","hypernova.xyz":"Hypernova","vantatrading.io":"Vanta Trading","propr.xyz":"Propr","carrotfunding.io":"Carrot Funding","o2.app":"o2 Turbo","vestmarkets.com":"Vest Capital"};
const FIRM_SLUGS = {"hypernova":"Hypernova","vanta-trading":"Vanta Trading","propr":"Propr","bungee-funded-perps":"Bungee Funded Perps","vest-capital":"Vest Capital","carrot-funding":"Carrot Funding","iceberg":"Iceberg","northbook":"Northbook","o2-turbo":"o2 Turbo","funded-by-foxify":"FUNDED by FOXIFY","funding-predicts":"Funding Predicts","catalyst":"Catalyst","cashed":"Cashed","breakout":"Breakout","sizeprop":"SizeProp","hyrotrader":"HyroTrader"};
// GEN:END firm-hosts

const toFirmId = (name) => name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
const baseHost = (host) => host.replace(/^www\./, '').split('.').slice(-2).join('.');

const SECTION_META = {
    firms:     { name: 'Onchain Prop Firms', position: 1, event: 'Firm List Viewed',         key: 'list' },
    resources: { name: 'Resources',          position: 2, event: 'Resources Section Viewed', key: 'section' }
};

class NewsletterSignup extends HTMLElement {
    connectedCallback() {
        this.form = this.querySelector('form');
        this.status = this.querySelector('.newsletter-status');
        this.btn = this.form?.querySelector('button[type="submit"]');
        this._onSubmit = (e) => this.onSubmit(e);
        this.form?.addEventListener('submit', this._onSubmit);
    }
    disconnectedCallback() {
        this.form?.removeEventListener('submit', this._onSubmit);
    }
    setStatus(msg, kind) {
        if (!this.status) return;
        this.status.textContent = msg;
        this.status.dataset.kind = kind;
    }
    async onSubmit(e) {
        e.preventDefault();
        const placement = this.dataset.placement ?? 'unknown';
        const data = new FormData(this.form);
        if (data.get('nl_website')) return this.setStatus("Thanks! You're subscribed.", 'ok');
        data.delete('nl_website');
        this.btn.disabled = true;
        this.setStatus('Subscribing…', '');
        try {
            const res = await fetch(this.form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
            const json = await res.json().catch(() => ({}));
            const kitMsg = json?.errors?.messages?.[0];
            if (kitMsg) return this.setStatus(kitMsg, 'error');
            if (!res.ok || json?.status === 'failed') throw new Error(`HTTP ${res.status}`);
            this.form.reset();
            this.form.hidden = true;
            this.setStatus("You're subscribed! Watch your inbox for the next issue.", 'ok');
            analytics.track('Newsletter Subscribed', { placement });
        } catch (err) {
            this.setStatus('Something went wrong. Please try again in a moment.', 'error');
            analytics.track('Error Encountered', {
                'error category': 'newsletter',
                'error message': err?.message ?? 'Unknown error',
                'error context': `newsletter signup (${placement})`,
                'error code': null,
                'http status code': null
            });
        } finally {
            this.btn.disabled = false;
        }
    }
}
customElements.define('newsletter-signup', NewsletterSignup);

const observeOnce = (elements, opts, onVisible) => {
    const list = [...elements].filter(Boolean);
    if (!list.length || !('IntersectionObserver' in window)) return;
    const obs = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (!e.isIntersecting) continue;
            onVisible(e.target);
            obs.unobserve(e.target);
        }
    }, opts);
    list.forEach((el) => obs.observe(el));
};

const setupObservers = () => {
    observeOnce(
        Object.keys(SECTION_META).map((id) => document.getElementById(id)),
        { threshold: 0.1, rootMargin: '0px 0px -10% 0px' },
        (el) => {
            const m = SECTION_META[el.id];
            analytics.track(m.event, { [`${m.key} name`]: m.name, [`${m.key} position`]: m.position });
        }
    );
    observeOnce(
        document.querySelectorAll('#firm-table-body tr'),
        { threshold: 0.25 },
        (row) => {
            const name = row.dataset.firmName ?? '';
            const rank = parseInt(row.dataset.firmRank ?? '0', 10);
            analytics.track('Firm Card Viewed', { 'firm id': toFirmId(name), 'firm name': name, 'firm rank': rank, 'list position': rank });
        }
    );
};

const closeMobileNav = () => {
    const nav = document.getElementById('mobile-nav');
    const btn = document.getElementById('hamburger-btn');
    if (!nav?.classList.contains('is-open')) return;
    nav.classList.remove('is-open');
    nav.setAttribute('aria-hidden', 'true');
    btn?.setAttribute('aria-expanded', 'false');
};

const setupMobileNav = () => {
    const btn = document.getElementById('hamburger-btn');
    const nav = document.getElementById('mobile-nav');
    if (!btn || !nav) return;
    btn.addEventListener('click', () => {
        const isOpen = nav.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', String(isOpen));
        nav.setAttribute('aria-hidden', String(!isOpen));
    });
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) closeMobileNav(); });
};

const setupFaq = () => {
    const container = document.querySelector('.faq-container');
    if (!container) return;
    container.addEventListener('toggle', (e) => {
        const item = e.target;
        if (!(item instanceof HTMLDetailsElement)) return;
        const question = item.querySelector('.faq-question span')?.textContent?.trim() ?? '';
        if (item.open) {
            container.querySelectorAll('details.faq-item[open]').forEach((d) => { if (d !== item) d.open = false; });
        }
        analytics.track(item.open ? 'FAQ Expanded' : 'FAQ Collapsed', { question });
    }, true);
};

const linkPlacement = (anchor) => {
    if (anchor.dataset.placement) return anchor.dataset.placement;
    for (const [sel, name] of [
        ['.firm-facts-card', 'key_facts'],
        ['.firm-verdict, .firm-verdict-cta', 'verdict'],
        ['.ca-firm-card', 'compare_card'],
        ['.firm-detail-content', 'review_body'],
        ['.firm-detail', 'bottom_cta'],
        ['.article-body, article', 'article_body']
    ]) if (anchor.closest(sel)) return name;
    return 'other';
};

const trackFirmLink = (anchor) => {
    let url;
    try { url = new URL(anchor.href); } catch (_) { return; }
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) return;
    const isAffiliate = (anchor.getAttribute('rel') ?? '').split(/\s+/).includes('sponsored');
    const pageSlug = /\/firms\/([^/.]+)/.exec(location.pathname)?.[1];
    const pageFirm = pageSlug
        ? FIRM_SLUGS[pageSlug] ?? document.querySelector('.firm-cta [data-firm]')?.getAttribute('data-firm') ?? null
        : null;
    const exactHost = url.hostname.toLowerCase().replace(/^www\./, '');
    const firmName = anchor.dataset.firm ?? FIRM_HOSTS[exactHost] ?? FIRM_HOSTS[baseHost(exactHost)] ?? (isAffiliate ? pageFirm : null);
    if (!firmName && !isAffiliate) return;
    analytics.track('Firm Link Opened', {
        'firm id': firmName ? toFirmId(firmName) : null,
        'firm name': firmName,
        'affiliate link': isAffiliate,
        placement: linkPlacement(anchor),
        'page path': location.pathname,
        'destination domain': url.hostname
    });
};

const copyToClipboard = async (text) => {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (_) {}
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch (_) {
        return false;
    }
};

const handleCopyCode = (el) => {
    const code = el.dataset.copyCode;
    if (!code) return;
    copyToClipboard(code);
    const firm = el.dataset.firm ?? null;
    analytics.track('Discount Code Copied', {
        'firm id': firm ? toFirmId(firm) : null,
        'firm name': firm,
        code,
        placement: el.dataset.placement ?? 'unknown',
        'page path': location.pathname
    });
    const label = el.querySelector('.copy-code-label');
    clearTimeout(el._copyTimer);
    if (label) {
        if (!label.dataset.orig) label.dataset.orig = label.textContent;
        label.textContent = 'Copied ✓';
        el.classList.add('is-copied');
        el._copyTimer = setTimeout(() => {
            label.textContent = label.dataset.orig;
            el.classList.remove('is-copied');
        }, 1800);
    } else if (el.matches('a') && /copy/i.test(el.textContent)) {
        if (!el.dataset.origLabel) el.dataset.origLabel = el.textContent;
        el.textContent = 'Copied ✓ Opening ↗';
        el.classList.add('is-copied');
        el._copyTimer = setTimeout(() => {
            el.textContent = el.dataset.origLabel;
            el.classList.remove('is-copied');
        }, 1800);
    }
};

const setupEventDelegation = () => {
    document.body.addEventListener('click', (event) => {
        if (!(event.target instanceof HTMLElement)) return;
        const copyBtn = event.target.closest('button[data-copy-code]');
        if (copyBtn) {
            handleCopyCode(copyBtn);
            return;
        }
        const anchor = event.target.closest('a');
        if (!anchor) {
            const row = event.target.closest('tr[data-firm-url]');
            if (!row || (window.getSelection?.()?.toString() ?? '') !== '') return;
            const name = row.dataset.firmName ?? '';
            const rank = parseInt(row.dataset.firmRank ?? '0', 10);
            if (name) analytics.track('Firm Selected', { 'firm id': toFirmId(name), 'firm name': name, 'selection source': 'row_click', 'list position': rank });
            if (event.ctrlKey || event.metaKey) window.open(row.dataset.firmUrl, '_blank', 'noopener');
            else window.location.href = row.dataset.firmUrl;
            return;
        }
        const rawHref = anchor.getAttribute('href');
        if (rawHref?.startsWith('#') && rawHref !== '#') {
            try {
                const target = document.querySelector(rawHref);
                if (target) {
                    event.preventDefault();
                    closeMobileNav();
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            } catch (_) {}
            return;
        }
        const row = anchor.closest('tr[data-firm-url]');
        if (row && anchor.href) {
            let isExternal = false;
            try { isExternal = new URL(anchor.href).origin !== location.origin; } catch (_) {}
            if (isExternal) {
                if (anchor.dataset.copyCode) handleCopyCode(anchor);
                trackFirmLink(anchor);
                return;
            }
            const name = row.dataset.firmName ?? '';
            const rank = parseInt(row.dataset.firmRank ?? '0', 10);
            if (name) analytics.track('Firm Selected', {
                'firm id': toFirmId(name),
                'firm name': name,
                'selection source': anchor.classList.contains('firm-name-link') ? 'name_click' : 'firm_link',
                'list position': rank
            });
            return;
        }
        if (!anchor.href) return;
        if (anchor.dataset.copyCode) handleCopyCode(anchor);
        const card = anchor.closest('#resources .resource-item');
        if (card) {
            let hostname = '';
            try { hostname = new URL(anchor.href).hostname; } catch (_) {}
            analytics.track('Resource Link Opened', {
                'resource title': card.querySelector('.resource-title')?.textContent?.trim() ?? '',
                'resource type': card.querySelector('.resource-tag')?.textContent?.trim()?.toLowerCase() ?? '',
                'destination domain': hostname,
                'section name': SECTION_META.resources.name
            });
            return;
        }
        trackFirmLink(anchor);
    });
};

const setupCompareExtras = () => {
    const bar = document.getElementById('scroll-progress');
    if (bar) {
        const update = () => {
            const total = document.documentElement.scrollHeight - window.innerHeight;
            bar.style.width = total > 0 ? `${(window.scrollY / total) * 100}%` : '0%';
        };
        window.addEventListener('scroll', update, { passive: true });
        update();
    }
    const tocLinks = document.querySelectorAll('.ca-toc a[href^="#"]');
    const sections = document.querySelectorAll('.ca-body section[id]');
    if (!tocLinks.length || !sections.length || !('IntersectionObserver' in window)) return;
    const obs = new IntersectionObserver((entries) => {
        for (const e of entries) {
            if (!e.isIntersecting) continue;
            tocLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${e.target.id}`));
        }
    }, { rootMargin: '-20% 0px -70% 0px' });
    sections.forEach((s) => obs.observe(s));
};

const loadVantaReserve = async () => {
    const valueEl = document.getElementById('vanta-reserve-value');
    if (!valueEl) return;
    const detailEl = document.getElementById('vanta-reserve-detail');
    const updatedEl = document.getElementById('vanta-reserve-updated');
    try {
        const res = await fetch('/balance.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json();
        const usd = Number(d?.totalUsd);
        const updated = new Date(d?.updatedAt);
        if (!Number.isFinite(usd) || Number.isNaN(updated.getTime())) throw new Error('bad balance.json');
        valueEl.textContent = usd.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
        detailEl.textContent = `${Number(d.totalTao).toLocaleString('en-US', { maximumFractionDigits: 2 })} TAO at $${Number(d.taoUsd).toLocaleString('en-US')} per TAO`;
        updatedEl.textContent = updated.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
        updatedEl.dateTime = updated.toISOString();
    } catch (e) {
        valueEl.textContent = 'Unavailable';
        detailEl.textContent = 'The reserve balance could not be loaded. Check the wallet on Taostats.';
        updatedEl.textContent = '—';
        console.error('Vanta reserve fetch failed:', e);
    }
};

const setupBlogFilters = () => {
    const grid = document.getElementById('blog-grid');
    if (!grid) return;
    const buttons = document.querySelectorAll('.blog-filter');
    const cards = grid.querySelectorAll('.blog-card');
    const empty = document.getElementById('blog-empty');
    buttons.forEach((btn) => btn.addEventListener('click', () => {
        const filter = btn.dataset.filter;
        buttons.forEach((b) => {
            b.classList.toggle('is-active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
        });
        let visible = 0;
        cards.forEach((c) => {
            const match = filter === 'all' || c.dataset.category === filter;
            c.hidden = !match;
            if (match) visible++;
        });
        if (empty) empty.hidden = visible !== 0;
        analytics.track('Blog Filter Applied', { 'filter category': filter });
    }));
};

const setupFirmTables = () => {
    document.querySelectorAll('table[data-sortable-table]').forEach((table) => {
        const tbody = table.tBodies[0];
        if (!tbody) return;
        const rows = [...tbody.querySelectorAll('tr[data-firm-name]')];
        if (!rows.length) return;
        const section = table.dataset.sortableTable ?? table.id;
        const toolbar = document.querySelector(`.table-toolbar[data-controls-for="${table.id}"]`);
        const headers = [...table.querySelectorAll('thead th[data-sort-key]')];
        const filterBtns = toolbar ? [...toolbar.querySelectorAll('.table-filter')] : [];
        const tabBtns = [...document.querySelectorAll(`.table-tabs[data-tabs-for="${table.id}"] .table-tab`)];
        const sortSelect = toolbar?.querySelector('.table-sort-select');
        const countEl = toolbar?.querySelector('.table-count');
        const resetBtn = toolbar?.querySelector('.table-reset-btn');
        const state = { category: 'all', filter: 'all', sortKey: null, sortDir: null };
        const inCategory = (row) => state.category === 'all' || row.dataset.category === state.category;
        const hasFilter = (row, key) => (row.dataset.filters ?? '').split(/\s+/).includes(key);

        const sortTypeFor = (key) => headers.find((h) => h.dataset.sortKey === key)?.dataset.sortType ?? 'num';

        const apply = () => {
            const ordered = [...rows].sort((a, b) => {
                const rankDiff = (Number(a.dataset.firmRank) || 0) - (Number(b.dataset.firmRank) || 0);
                if (!state.sortKey) return rankDiff;
                const av = a.getAttribute(`data-sort-${state.sortKey}`) ?? '';
                const bv = b.getAttribute(`data-sort-${state.sortKey}`) ?? '';
                const aMissing = av === '';
                const bMissing = bv === '';
                if (aMissing && bMissing) return rankDiff;
                if (aMissing) return 1;
                if (bMissing) return -1;
                const cmp = sortTypeFor(state.sortKey) === 'text'
                    ? av.localeCompare(bv)
                    : Number(av) - Number(bv);
                if (cmp !== 0) return state.sortDir === 'desc' ? -cmp : cmp;
                return rankDiff;
            });

            const frag = document.createDocumentFragment();
            let visible = 0;
            for (const row of ordered) {
                const match = inCategory(row) && (state.filter === 'all' || hasFilter(row, state.filter));
                row.hidden = !match;
                if (match) visible++;
                frag.appendChild(row);
            }
            tbody.appendChild(frag);

            headers.forEach((th) => {
                const active = th.dataset.sortKey === state.sortKey;
                th.setAttribute('aria-sort', active ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
            });
            // Pill counts follow the active tab; a pill no firm in the tab matches is hidden.
            const tabRows = rows.filter(inCategory);
            filterBtns.forEach((btn) => {
                const active = btn.dataset.filter === state.filter;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-pressed', String(active));
                if (btn.dataset.filter === 'all') return;
                const n = tabRows.filter((r) => hasFilter(r, btn.dataset.filter)).length;
                const countSpan = btn.querySelector('.table-filter-count');
                if (countSpan) countSpan.textContent = String(n);
                btn.hidden = n === 0 && !active;
            });
            tabBtns.forEach((btn) => {
                const active = btn.dataset.category === state.category;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-pressed', String(active));
            });
            if (sortSelect) {
                const val = state.sortKey ? `${state.sortKey}:${state.sortDir}` : 'default';
                if ([...sortSelect.options].some((o) => o.value === val)) {
                    sortSelect.value = val;
                } else {
                    const fallback = [...sortSelect.options].find((o) => o.value.startsWith(`${state.sortKey}:`));
                    sortSelect.value = fallback ? fallback.value : 'default';
                }
            }
            if (countEl) {
                const total = tabRows.length;
                countEl.textContent = state.filter === 'all'
                    ? `${total} ${total === 1 ? 'firm' : 'firms'}`
                    : `Showing ${visible} of ${total} firms`;
            }
            if (resetBtn) resetBtn.hidden = state.category === 'all' && state.filter === 'all' && !state.sortKey;
        };

        headers.forEach((th) => {
            const btn = th.querySelector('.sort-btn');
            if (!btn) return;
            btn.addEventListener('click', () => {
                const key = th.dataset.sortKey;
                const defDir = th.dataset.defaultDir ?? 'asc';
                if (state.sortKey !== key) {
                    state.sortKey = key;
                    state.sortDir = defDir;
                } else if (state.sortDir === defDir) {
                    state.sortDir = defDir === 'asc' ? 'desc' : 'asc';
                } else {
                    state.sortKey = null;
                    state.sortDir = null;
                }
                apply();
                analytics.track('Table Sorted', { section, column: state.sortKey ?? 'default', direction: state.sortDir ?? 'default' });
            });
        });

        filterBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.filter;
                state.filter = state.filter === next && next !== 'all' ? 'all' : next;
                apply();
                const visible = rows.filter((r) => !r.hidden).length;
                analytics.track('Table Filtered', { section, filter: state.filter, 'visible count': visible });
            });
        });

        sortSelect?.addEventListener('change', () => {
            if (sortSelect.value === 'default') {
                state.sortKey = null;
                state.sortDir = null;
            } else {
                const [key, dir] = sortSelect.value.split(':');
                state.sortKey = key;
                state.sortDir = dir;
            }
            apply();
            analytics.track('Table Sorted', { section, column: state.sortKey ?? 'default', direction: state.sortDir ?? 'default' });
        });

        const selectCategory = (category) => {
            if (!tabBtns.some((b) => b.dataset.category === category)) return false;
            state.category = category;
            // Drop a filter the new tab has no firms for, so the table never goes empty silently.
            if (state.filter !== 'all' && !rows.some((r) => inCategory(r) && hasFilter(r, state.filter))) state.filter = 'all';
            apply();
            return true;
        };
        tabBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                selectCategory(btn.dataset.category);
                const visible = rows.filter((r) => !r.hidden).length;
                analytics.track('Table Category Selected', { section, category: state.category, 'visible count': visible });
            });
        });

        // Old links to the separate tables (#crypto-firms, #prediction-firms) open the matching tab.
        const HASH_TABS = { '#crypto-firms': 'offchain', '#prediction-firms': 'prediction' };
        const openHashTab = () => {
            const category = HASH_TABS[location.hash];
            if (category) selectCategory(category);
        };
        window.addEventListener('hashchange', openHashTab);
        openHashTab();

        resetBtn?.addEventListener('click', () => {
            state.category = 'all';
            state.filter = 'all';
            state.sortKey = null;
            state.sortDir = null;
            apply();
        });
    });
};

/**
 * Live USDC balances for a [data-live-reserves] block (Hypernova page). Reads balanceOf for each
 * [data-wallet] straight from a public Arbitrum node; the build-time snapshot stays if it fails.
 */
const loadLiveReserves = async () => {
    const box = document.querySelector('[data-live-reserves]');
    if (!box) return;
    const token = box.dataset.usdc;
    const addrs = [...new Set([...box.querySelectorAll('[data-wallet]')].map((a) => a.dataset.wallet))];
    const rpcs = ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'];
    const balanceOf = async (addr) => {
        const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call',
            params: [{ to: token, data: '0x70a08231' + addr.slice(2).toLowerCase().padStart(64, '0') }, 'latest'] });
        for (const url of rpcs) {
            try {
                const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
                const j = await res.json();
                if (typeof j?.result === 'string' && j.result.startsWith('0x')) return Number(BigInt(j.result)) / 1e6;
            } catch { /* try the next node */ }
        }
        throw new Error(`no balance for ${addr}`);
    };
    const fmt = (n) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n).toLocaleString('en-US')}`;
    try {
        const values = await Promise.all(addrs.map(balanceOf));
        let total = 0;
        addrs.forEach((a, i) => {
            total += values[i];
            const el = box.querySelector(`[data-amount="${a}"]`);
            if (el) el.textContent = fmt(values[i]);
        });
        box.querySelector('[data-total]').textContent = fmt(total);
        const perDay = Number(box.dataset.perDay);
        const daysEl = box.querySelector('[data-days]');
        if (daysEl && perDay > 0) daysEl.textContent = `${(total / perDay).toFixed(1)} days`;
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
        box.querySelector('[data-status]').textContent = `Live from Arbitrum, read at ${time} UTC.`;
    } catch (e) {
        console.error('Live reserves fetch failed:', e);
    }
};

/**
 * Live "latest trader payouts" list for a [data-live-payouts] block (Hypernova page). Reads USDC
 * Transfer logs out of the payout vault over the last ~14 hours of Arbitrum blocks, drops transfers
 * to the firm's own wallets, then batch-reads block timestamps. Keeps the build-time list on failure
 * and tops a quiet window up with build-time rows.
 */
const loadLivePayouts = async () => {
    const box = document.querySelector('[data-live-payouts]');
    if (!box) return;
    const list = box.querySelector('ol');
    const own = new Set(box.dataset.own.split(','));
    const topicAddr = (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0');
    const rpc = async (body) => {
        const res = await fetch('https://arb1.arbitrum.io/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    };
    try {
        const head = await rpc({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] });
        const from = Math.max(0, parseInt(head.result, 16) - 200000);
        const logs = await rpc({ jsonrpc: '2.0', id: 1, method: 'eth_getLogs', params: [{
            address: box.dataset.usdc, fromBlock: '0x' + from.toString(16), toBlock: 'latest',
            topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', topicAddr(box.dataset.vault)]
        }] });
        if (!Array.isArray(logs.result)) throw new Error(logs.error?.message ?? 'bad getLogs');
        const live = logs.result
            .filter((l) => !l.removed && BigInt(l.data) > 0n)
            .map((l) => ({ to: ('0x' + String(l.topics?.[2]).slice(26)).toLowerCase(), amount: Number(BigInt(l.data)) / 1e6, hash: String(l.transactionHash).toLowerCase(), block: parseInt(l.blockNumber, 16), idx: parseInt(l.logIndex, 16) }))
            // Only well-formed hex reaches innerHTML below, whatever the node returns.
            .filter((t) => /^0x[0-9a-f]{40}$/.test(t.to) && /^0x[0-9a-f]{64}$/.test(t.hash) && Number.isFinite(t.amount) && !own.has(t.to))
            .sort((a, b) => b.block - a.block || b.idx - a.idx)
            .slice(0, 10);
        const blocks = [...new Set(live.map((t) => t.block))];
        if (blocks.length) {
            const res = await rpc(blocks.map((b, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_getBlockByNumber', params: ['0x' + b.toString(16), false] })));
            const ts = new Map((Array.isArray(res) ? res : []).map((r) => [blocks[r.id], parseInt(r?.result?.timestamp, 16)]));
            live.forEach((t) => { const v = ts.get(t.block); t.ts = v > 0 ? v : null; });
        }
        const seen = new Set(live.map((t) => t.hash));
        const rows = live.filter((t) => t.ts).map((t) => ({ ...t, html: null }));
        // Quiet window: keep the newest build-time rows that are older than anything live.
        const oldest = Math.min(...rows.map((r) => r.ts), Infinity);
        for (const li of list.querySelectorAll('li')) {
            if (rows.length >= 10) break;
            const hash = li.querySelector('.hn-tk-time')?.href.split('/tx/')[1];
            const t = Date.parse(li.querySelector('time')?.dateTime) / 1000;
            if (hash && !seen.has(hash) && t < oldest) rows.push({ ts: t, html: li.outerHTML });
        }
        if (!rows.length) throw new Error('no payouts to show');
        const fmtAmt = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n >= 100 ? 0 : 2, maximumFractionDigits: n >= 100 ? 0 : 2 })}`;
        const ago = (t) => {
            const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
            return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
        };
        const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
        list.innerHTML = rows.map((r) => r.html ?? `<li><span class="hn-tk-amt">${fmtAmt(r.amount)}</span> <span class="hn-tk-to">to <a href="https://arbiscan.io/address/${r.to}" target="_blank" rel="noopener noreferrer">${short(r.to)}</a></span> <a class="hn-tk-time" href="https://arbiscan.io/tx/${r.hash}" target="_blank" rel="noopener noreferrer"><time datetime="${new Date(r.ts * 1000).toISOString()}">${ago(r.ts)}</time></a></li>`).join('');
        // Build-time rows kept for a quiet window switch to the same relative time as the live ones.
        list.querySelectorAll('time').forEach((el) => { el.textContent = ago(Date.parse(el.dateTime) / 1000); });
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });
        box.querySelector('[data-status]').textContent = `Live from Arbitrum, read at ${time} UTC.`;
    } catch (e) {
        console.error('Live payouts fetch failed:', e);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    try {
        setupObservers();
        setupMobileNav();
        setupFaq();
        setupEventDelegation();
        setupFirmTables();
        setupCompareExtras();
        loadVantaReserve();
        loadLiveReserves();
        loadLivePayouts();
        setupBlogFilters();
    } catch (e) {
        console.error('App initialization failure:', e);
        analytics.track('Error Encountered', {
            'error category': 'initialization',
            'error message': e?.message ?? 'Unknown error',
            'error context': 'DOMContentLoaded setup',
            'error code': null,
            'http status code': null
        });
    }
    const script = document.createElement('script');
    script.src = AMPLITUDE_SRC;
    script.async = true;
    script.onload = () => analytics.init('488e252410ff9dc7ba7cfd5efac999f1', {
        autocapture: { pageViews: { trackHistoryChanges: 'pathOnly' } },
        remoteConfig: { fetchRemoteConfig: false }
    });
    document.body.appendChild(script);
});
