/**
 * @file _lib/home.js
 * Derived firm statistics, dynamic FAQs, homepage table, host map, schemas, discounts, and compare CTAs.
 */
'use strict';

const {
    SITE,
    ORG_ID,
    WEBSITE_ID,
    SCHEMA_NAME,
    SCHEMA_ALTERNATE_NAMES,
    SCHEMA_DESCRIPTION,
    SAME_AS,
    PAYOUT_TIERS
} = require('./config');
const {
    payoutSpeedInfo,
    payoutTier,
    payoutSpeedCell,
    parseSplit,
    parseMoney,
    parseProfitTargetSort,
    parseDrawdownSort,
    parsePrice100k,
    fmtMoney,
    an,
    stripTags,
    escHtml,
    escAttr,
    firmSlug,
    publicUrl,
    baseDomain,
    joinNames,
    copyCodeBtn,
    offerHtml,
    offerText,
    ctaLink
} = require('./helpers');

// Year in the homepage CollectionPage/ItemList names; independent of lastUpdated.
const HOME_TITLE_YEAR = '2027';

// "Best for" labels: exactly one hand-set `bestFor: { label, check }` per visible firm in firms.json.
// `check` names a data claim the build verifies, warning (never changing the label) when another
// firm now beats it.
const BEST_FOR_CHECKS = {
    fastest: { value: (f) => (payoutTier(f) === 'instant' ? payoutSpeedInfo(f).secs : null), lower: true },
    cheapest: { value: (f) => parsePrice100k(f.price100k), lower: true },
    split: { value: (f) => parseSplit(f.split ?? '')?.max ?? null, lower: false },
    account: { value: (f) => parseMoney(f.maxAccount), lower: false }
};

const TABLE_FILTERS = [
    { key: 'verified', label: 'Onchain analytics', match: (f) => f.payoutsVerified === 'Yes' },
    { key: 'instant', label: 'Instant payout', match: (f) => payoutTier(f) === 'instant' },
    { key: 'within-24h', label: 'Paid within 24h', match: (f) => payoutTier(f) === 'day' },
    { key: 'rules-onchain', label: 'Rules onchain', match: (f) => f.rulesOnchain === 'Yes' },
    { key: 'hyperliquid', label: 'Hyperliquid', match: (f) => /hyperliquid/i.test(f.chain ?? '') },
    { key: 'has-100k', label: 'Has $100k', match: (f) => parsePrice100k(f.price100k) !== null },
    { key: 'discount', label: 'Discounts', match: (f) => Boolean(f.discount) }
];

// One line, one format per column. Cells that shorten the firms.json text keep it in a tooltip.
const NO_DATA = '<span class="cell-empty" aria-label="No data">—</span>';
const cellWithTitle = (text, full) => (full && full !== text
    ? `<span title="${escAttr(full)}">${escHtml(text)}</span>`
    : escHtml(text));
const splitCell = (f) => {
    const sp = parseSplit(f.split ?? '');
    if (!sp) return f.split ? escHtml(f.split) : NO_DATA;
    return cellWithTitle(sp.upTo ? `Up to ${sp.max}%` : `${sp.max}%`, f.split);
};
const priceCell = (f) => {
    const n = parsePrice100k(f.price100k);
    if (n === null) return f.price100k ? `<span class="cell-empty" title="${escAttr(f.price100k)}">—</span>` : NO_DATA;
    return cellWithTitle(fmtMoney(n), f.price100k);
};
const targetCell = (f) => {
    const n = parseProfitTargetSort(f.profitTarget);
    if (n === null) return NO_DATA;
    return cellWithTitle(n === 0 ? 'None' : `${n}%`, f.profitTarget);
};
const textCell = (s) => (s ? escHtml(s) : NO_DATA);

// One discount pill per firm, always right after the firm name. Feature badges are gone;
// features like "Rules onchain" live in the filter pills instead.
const discountPill = (f) => (f.discount
    ? `<span class="discount-pill" title="${escAttr(offerText(f))}">${escHtml(f.discount)}</span>`
    : '');
const bestForLine = (f) => `<div class="best-for">${escHtml(f.bestFor.label)}</div>`;

// Discount page: one short figure per firm ("30%"), full offer text in the tooltip.
const shortDiscount = (d) => d.match(/^\d+(?:\.\d+)?%/)?.[0] ?? d;

const createHomeBuilder = ({
    propFirms,
    predictionMarketFirms,
    cryptoPropFirms,
    visibleFirms,
    faqs,
    year,
    monthYear,
    siteContentDate,
    detailPath
}) => {
    // Derived facts & dynamic FAQs
    const splitGroups = (() => {
        const map = new Map();
        for (const f of propFirms) {
            const parsed = parseSplit(f.split);
            const key = parsed ? `${parsed.max}|${parsed.upTo}` : f.split;
            if (!map.has(key)) map.set(key, { split: f.split, parsed, names: [] });
            map.get(key).names.push(f.name);
        }
        return [...map.values()].sort((a, b) => (b.parsed?.max ?? -1) - (a.parsed?.max ?? -1));
    })();
    const ranked = splitGroups.filter((g) => g.parsed);
    const tbc = splitGroups.filter((g) => !g.parsed);
    const splitPhrase = (g) => (g.parsed.upTo ? `up to ${g.parsed.max}%` : `${g.parsed.max}%`);
    const tiedTop = ranked.length ? ranked.filter((g) => g.parsed.max === ranked[0].parsed.max) : [];
    const tiedTopNames = tiedTop.flatMap((g) => g.names);
    const tiedTopPhrase = tiedTop.length === 1 ? (g) => splitPhrase(g) : () => `${ranked[0].parsed.max}%`;

    const maxLeaders = propFirms.reduce((acc, f) => {
        const v = parseMoney(f.maxAccount);
        if (v === null) return acc;
        if (v > acc.amount) return { amount: v, names: [f.name] };
        if (v === acc.amount) acc.names.push(f.name);
        return acc;
    }, { amount: 0, names: [] });
    const scaledFirms = propFirms.filter((f) => /scaled/i.test(f.maxAccount)).map((f) => f.name);
    const hlLive = propFirms.filter((f) => f.chain === 'Hyperliquid');
    const hlSoon = propFirms.filter((f) => /hyperliquid \(soon\)/i.test(f.chain));
    const hlMixed = propFirms.filter((f) => /hyperliquid/i.test(f.chain) && f.chain !== 'Hyperliquid' && !/hyperliquid \(soon\)/i.test(f.chain));
    const nonHl = propFirms.filter((f) => !/hyperliquid/i.test(f.chain));

    const highestSplitAnswer = () => {
        const parts = [
            `As of ${monthYear}, ${joinNames(tiedTopNames.map((n) => `<strong>${n}</strong>`))} ` +
            `${tiedTopNames.length === 1 ? 'offers' : (tiedTop.length > 1 ? 'tie for' : 'offer')} the highest profit split at <strong>${tiedTopPhrase(ranked[0])}</strong>.`
        ];
        const rest = ranked.slice(tiedTop.length).map((g) =>
            `${joinNames(g.names)}${g.names.length > 2 && !g.parsed.upTo ? ' all' : ''} ${g.names.length === 1 ? 'offers' : 'offer'} ${g.parsed.upTo ? `up to ${g.parsed.max}%` : `a flat ${g.parsed.max}%`}`);
        if (rest.length) parts.push(rest.join(', while ') + '.');
        for (const g of tbc) parts.push(`${joinNames(g.names)}'s split is TBC.`);
        parts.push(`For maximum account size, ${joinNames(maxLeaders.names)} ${maxLeaders.names.length === 1 ? 'leads' : 'lead'} at <strong>${fmtMoney(maxLeaders.amount)}</strong>. See the full comparison table above for current figures.`);
        return [parts.join(' ')];
    };

    const chainsAnswer = () => {
        const soonPhrases = hlSoon.map((f) => {
            const first = f.chain.split(',')[0].trim();
            return /^hyperliquid/i.test(first) ? `${f.name} is launching on Hyperliquid soon` : `${f.name} currently operates on ${first} with Hyperliquid support coming soon`;
        });
        const sentences = [
            'Most onchain prop firms listed here operate on <strong>Hyperliquid</strong>.',
            `${joinNames(hlLive.map((f) => f.name))} ${hlLive.length === 2 ? 'both' : 'all'} use Hyperliquid.`
        ];
        if (soonPhrases.length) sentences.push(joinNames(soonPhrases) + '.');
        if (hlMixed.length) sentences.push(joinNames(hlMixed.map((f) => `${f.name} uses ${f.chain}`)) + '.');
        if (nonHl.length) sentences.push(nonHl.map((f) => `${f.name} operates on ${f.chain}`).join(' and ') + '.');
        return [sentences.join(' ')];
    };

    const resolvedFaqs = faqs.map((item) => ({
        question: item.question,
        paragraphs: item.dynamic === 'highest-split' ? highestSplitAnswer() : item.dynamic === 'chains' ? chainsAnswer() : item.answerHtml
    }));

    /** Plain-text answer of a homepage FAQ (faq.json), so llms.txt reuses the visible wording. */
    const faqPlain = (question) => {
        const item = resolvedFaqs.find((q) => q.question === question);
        if (!item) throw new Error(`faq.json has no question "${question}"`);
        return item.paragraphs.map(stripTags).join(' ');
    };

    const validateBestFor = () => {
        for (const f of visibleFirms) {
            if (!f.bestFor?.label || Array.isArray(f.bestFor)) {
                throw new Error(`${f.name}: every firm needs exactly one bestFor { label } in firms.json`);
            }
        }
        for (const f of propFirms) {
            const { label, check: key } = f.bestFor;
            if (!key) continue;
            const c = BEST_FOR_CHECKS[key];
            if (!c) { console.warn(`⚠ ${f.name}: unknown bestFor.check "${key}"`); continue; }
            const own = c.value(f);
            const beaten = propFirms.find((o) => o !== f && c.value(o) !== null && (own === null || (c.lower ? c.value(o) < own : c.value(o) > own)));
            if (beaten) console.warn(`⚠ ${f.name}: "${label}" is out of date, ${beaten.name} now beats it on ${key}`);
        }
    };

    // The homepage firm table: every visible firm in one table, with a category tab per firms.json list.
    const TABLE_CATEGORIES = [
        { key: 'onchain', label: 'Crypto (onchain)', firms: propFirms },
        { key: 'offchain', label: 'Crypto (offchain)', firms: cryptoPropFirms },
        { key: 'prediction', label: 'Prediction markets', firms: predictionMarketFirms }
    ];
    const tableFirms = TABLE_CATEGORIES.flatMap((c) => c.firms.map((f) => ({ f, category: c.key })));

    const firmSortDataAttrs = (f, category) => {
        const split = parseSplit(f.split ?? '');
        const price = parsePrice100k(f.price100k);
        const tier = payoutTier(f), speed = tier ? PAYOUT_TIERS[tier].rank * 1e7 + payoutSpeedInfo(f).secs : null;
        const target = parseProfitTargetSort(f.profitTarget);
        const maxDd = parseDrawdownSort(f.maxDrawdown);
        const num = (n) => (n !== null && n !== undefined ? String(n) : '');
        const attrs = [
            ['data-category', category],
            ['data-sort-name', f.name.toLowerCase()],
            ['data-sort-split', num(split?.max)],
            ['data-sort-price', num(price)],
            ['data-sort-speed', num(speed)],
            ['data-sort-target', num(target)],
            ['data-sort-max-dd', num(maxDd)]
        ];
        const filters = TABLE_FILTERS.filter((flt) => flt.match(f)).map((flt) => flt.key);
        if (filters.length) attrs.push(['data-filters', filters.join(' ')]);
        return attrs.map(([k, v]) => `${k}="${escAttr(v)}"`).join(' ');
    };

    const tableControls = (tableId) => {
        const firms = tableFirms.map((r) => r.f);
        const tabs = [{ key: 'all', label: 'All', count: firms.length }, ...TABLE_CATEGORIES.map((c) => ({ key: c.key, label: c.label, count: c.firms.length }))]
            .filter((t) => t.count > 0);
        const tabsHtml = `<div class="table-tabs" role="group" aria-label="Firm category" data-tabs-for="${tableId}">\n`
            + tabs.map((t, i) => `    <button type="button" class="table-tab${i === 0 ? ' is-active' : ''}" data-category="${t.key}" aria-pressed="${i === 0}">${escHtml(t.label)} <span class="table-filter-count">${t.count}</span></button>`).join('\n')
            + `\n</div>`;
        // Pill counts are for the All tab; script.js recounts them (and hides empty ones) per tab.
        const pills = TABLE_FILTERS
            .map((flt) => ({ ...flt, count: firms.filter(flt.match).length }))
            .filter((flt) => flt.count > 0 && flt.count < firms.length);
        const filterHtml = pills.length
            ? `<div class="table-filters" role="group" aria-label="Filter firms">\n`
                + pills.map((p) => `    <button type="button" class="table-filter" data-filter="${p.key}" aria-pressed="false">${escHtml(p.label)} <span class="table-filter-count">${p.count}</span></button>`).join('\n')
                + `\n</div>`
            : '';
        const sortOptions = [
            ['default', 'Default order'],
            ['split:desc', 'Split: High to low'],
            ['price:asc', '$100k Price: Low to high'],
            ['speed:asc', 'Payout Speed: Fastest'],
            ['target:asc', 'Profit Target: Lowest'],
            ['max-dd:desc', 'Max Drawdown: Widest'],
            ['name:asc', 'Firm Name: A to Z']
        ];
        const selectId = `sort-${tableId}`;
        return `${tabsHtml}
<div class="table-toolbar" data-controls-for="${tableId}">
${filterHtml ? filterHtml.replace(/^/gm, '    ') + '\n' : ''}    <div class="table-toolbar-meta">
        <span class="table-count" aria-live="polite">${firms.length} ${firms.length === 1 ? 'firm' : 'firms'}</span>
        <button type="button" class="table-reset-btn" hidden>Reset</button>
        <label class="table-sort-select-wrap" for="${selectId}">
            <span class="table-sort-label">Sort</span>
            <select id="${selectId}" class="table-sort-select" aria-label="Sort firms">
${sortOptions.map(([val, label]) => `                <option value="${val}">${escHtml(label)}</option>`).join('\n')}
            </select>
        </label>
    </div>
</div>`;
    };

    const firmTableRows = () => tableFirms.map(({ f, category }, i) => {
        const url = `firms/${firmSlug(f)}`;
        const visitBtn = ctaLink(f, 'table_cta', 'btn firm-visit-btn', 'Visit ↗');
        return `<tr data-firm-name="${escAttr(f.name)}" data-firm-rank="${i + 1}" data-firm-url="${url}" ${firmSortDataAttrs(f, category)}>
    <td><div class="firm-name-line"><a href="${url}" class="firm-name firm-name-link">${escHtml(f.name)}</a>${discountPill(f)}</div>${bestForLine(f)}${f.chain ? `<div class="firm-sub">${escHtml(f.chain)}</div>` : ''}</td>
    <td class="val-highlight" data-label="Split">${splitCell(f)}</td>
    <td data-label="$100k Price">${priceCell(f)}</td>
    <td data-label="Payout Speed">${payoutSpeedCell(f)}</td>
    <td data-label="Profit Target">${targetCell(f)}</td>
    <td data-label="Max Drawdown">${textCell(f.maxDrawdown)}</td>
    <td data-label="Firm"><div class="firm-row-actions"><a href="${url}" class="btn btn-secondary firm-view-btn" aria-label="View ${escAttr(f.name)} review">Review</a>${visitBtn}</div></td>
</tr>`;
    }).join('\n');

    const firmHostsBlock = () => {
        const hosts = {}, slugs = {}, baseOwners = new Map();
        const normHost = (u) => new URL(u).hostname.toLowerCase().replace(/^www\./, '');
        const addHost = (u, name, overwrite) => {
            try {
                const h = normHost(u);
                if (overwrite || !(h in hosts)) hosts[h] = name;
                const b = baseDomain(h);
                if (!baseOwners.has(b)) baseOwners.set(b, new Set());
                baseOwners.get(b).add(name);
            } catch (_) {}
        };
        for (const f of visibleFirms) {
            slugs[firmSlug(f)] = f.name;
            addHost(f.website, f.name, true);
        }
        for (const f of visibleFirms) {
            if (f.publicUrl) addHost(f.publicUrl, f.name, false);
        }
        for (const [b, names] of baseOwners) {
            if (names.size === 1 && !(b in hosts)) hosts[b] = [...names][0];
        }
        return `const FIRM_HOSTS = ${JSON.stringify(hosts)};\nconst FIRM_SLUGS = ${JSON.stringify(slugs)};`;
    };

    const faqAccordions = () => resolvedFaqs.map((item) => `<details class="faq-item" name="faq">
    <summary class="faq-question">
        <span>${escHtml(item.question)}</span>
        <svg class="faq-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </summary>
    <div class="faq-answer">
${item.paragraphs.map((p) => `        <p>${p}</p>`).join('\n')}
    </div>
</details>`).join('\n\n');

    const itemDescription = (f) => {
        const split = parseSplit(f.split);
        const lead = split ? `${f.name} offers ${split.upTo ? `up to ${an(split.max)} ${split.max}% profit split` : `${an(split.max)} ${split.max}% profit split`}` : `${f.name}'s profit split is TBC`;
        const money = parseMoney(f.maxAccount);
        return `${lead} ${money !== null ? `with a max account of ${fmtMoney(money)}` : 'with a scaled account model'}, operating on ${f.chainPhrase}.`;
    };

    const indexSchemas = () => ({
        'organization-schema': {
            '@context': 'https://schema.org', '@type': 'Organization', '@id': ORG_ID,
            name: SCHEMA_NAME, alternateName: SCHEMA_ALTERNATE_NAMES, url: SITE,
            logo: { '@type': 'ImageObject', url: `${SITE}/og-image.jpg` },
            description: SCHEMA_DESCRIPTION, sameAs: SAME_AS
        },
        'website-schema': {
            '@context': 'https://schema.org', '@type': 'WebSite', '@id': WEBSITE_ID,
            url: SITE, name: SCHEMA_NAME, alternateName: SCHEMA_ALTERNATE_NAMES,
            description: SCHEMA_DESCRIPTION, publisher: { '@id': ORG_ID }, inLanguage: 'en'
        },
        'collection-schema': {
            '@context': 'https://schema.org', '@type': 'CollectionPage',
            name: `Top Onchain Prop Trading Firms ${HOME_TITLE_YEAR}`,
            headline: `Prop Firm Comparison: Onchain Payouts, Profit Splits and Prices ${HOME_TITLE_YEAR}`,
            description: `Onchain crypto, offchain crypto and prediction market prop firms compared in one table by profit split, $100k price, payout speed, profit target and max drawdown. Includes ${joinNames(tableFirms.map(({ f }) => f.name))}.`,
            url: SITE, datePublished: '2025-06-15', dateModified: siteContentDate,
            isPartOf: { '@id': WEBSITE_ID }, author: { '@id': ORG_ID }, publisher: { '@id': ORG_ID },
            about: { '@type': 'Thing', name: 'Onchain Prop Trading', description: 'Proprietary trading using decentralized, blockchain-based platforms' },
            keywords: 'onchain prop firms, crypto prop trading, funded trader, Hyperliquid prop firm, decentralized proprietary trading, profit split, crypto funding'
        },
        'itemlist-schema': {
            '@context': 'https://schema.org', '@type': 'ItemList',
            name: `Top Onchain Prop Trading Firms ${HOME_TITLE_YEAR}`,
            description: 'Onchain proprietary trading platforms in the Crypto (onchain) tab of the homepage comparison table',
            url: `${SITE}/#firms`, numberOfItems: propFirms.length,
            itemListElement: propFirms.map((f, i) => ({
                '@type': 'ListItem', position: i + 1, name: f.name,
                url: detailPath(f) ? `${SITE}/${detailPath(f)}` : publicUrl(f),
                description: itemDescription(f)
            }))
        },
        'faq-schema': {
            '@context': 'https://schema.org', '@type': 'FAQPage',
            mainEntity: resolvedFaqs.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.paragraphs.map(stripTags).join(' ') } }))
        }
    });

    const discountFirms = () => visibleFirms.filter((f) => f.discount);

    const discountCodesBlock = () => {
        const firms = discountFirms();
        if (!firms.length) return '<p>No discount codes are live right now. Check back soon.</p>';
        const rows = firms.map((f) => {
            const review = detailPath(f);
            const name = review ? `<a href="${review}">${escHtml(f.name)}</a>` : escHtml(f.name);
            const code = f.discountCode ? copyCodeBtn(f, 'discount_page') : '<span class="discount-auto">Applied via link</span>';
            return `        <tr>
            <td class="firm-name">${name}</td>
            <td class="discount-value" data-label="Discount"><span title="${escAttr(f.discount)}">${escHtml(shortDiscount(f.discount))}</span></td>
            <td data-label="Code">${code}</td>
            <td class="discount-cta">${ctaLink(f, 'discount_page', 'btn discount-visit-btn', 'Visit')}</td>
        </tr>`;
        }).join('\n');
        return `<div class="table-container discount-table-wrap">\n<table class="prop-table discount-table" aria-label="Prop firm discount codes">\n    <thead><tr><th scope="col">Firm</th><th scope="col">Discount</th><th scope="col">Code</th><th scope="col"><span class="visually-hidden">Link</span></th></tr></thead>\n    <tbody>\n${rows}\n    </tbody>\n</table>\n</div>`;
    };

    const compareCtaBlock = (f) => {
        const review = detailPath(f);
        const links = [
            review && `<a href="${review}" class="ca-firm-link">Read the ${escHtml(f.name)} review →</a>`,
            ctaLink(f, 'compare_card', 'ca-firm-link ca-firm-link--out'),
            f.discount && `<span class="ca-firm-offer">${offerHtml(f, 'compare_card')}</span>`
        ].filter(Boolean);
        return `<div class="ca-firm-actions">\n    ${links.join('\n    ')}\n</div>`;
    };

    return {
        facts: { ranked, splitPhrase, tiedTop, tiedTopNames, tiedTopPhrase, maxLeaders, scaledFirms, hlLive, hlSoon, hlMixed },
        resolvedFaqs,
        faqPlain,
        validateBestFor,
        tableControls,
        firmTableRows,
        firmHostsBlock,
        faqAccordions,
        indexSchemas,
        discountFirms,
        discountCodesBlock,
        compareCtaBlock
    };
};

module.exports = { createHomeBuilder };
