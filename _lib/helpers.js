/**
 * @file _lib/helpers.js
 * Pure formatting, parsing, HTML/JSON-LD, validation, GEN marker, and CTA/newsletter helpers.
 */
'use strict';

const {
    KIT_ACTION,
    MONTHS,
    PAYOUT_FREQUENCY,
    PAYOUT_TIERS
} = require('./config');

// Payout speed (request to wallet), shown in the main table. Sub-minute settlement reads as "Instant".
const payoutSpeedInfo = (f) => {
    const raw = String(f.payoutSpeed ?? '').trim();
    if (/^(instant|~?\d+\s*s|~?seconds)$/i.test(raw)) return { label: 'Instant', secs: 0 };
    const hours = raw.match(/(\d+)\s*h\b/i);
    if (hours) return { label: raw.replace(/(\d+)\s*h\b/i, (_, n) => `${n} hours`), secs: Number(hours[1]) * 3600 };
    if (/^weekly$/i.test(raw)) return { label: 'Weekly', secs: 7 * 86400 };
    const days = raw.match(/(\d+)\s*(business\s+)?days?\b/i);
    if (days) return { label: raw, secs: Number(days[1]) * 86400 };
    return { label: 'TBC', secs: null };
};

const payoutTier = (f) => {
    const { secs } = payoutSpeedInfo(f);
    if (secs === null) return null;
    return secs === 0 ? 'instant' : secs <= 86400 ? 'day' : 'scheduled';
};

const payoutSpeedCell = (f) => {
    const key = payoutTier(f);
    if (!key) return '<span class="cell-empty" title="Payout speed not published">—</span>';
    const t = PAYOUT_TIERS[key];
    const bars = [1, 2, 3].map((n) => `<i${n <= t.bars ? ' class="on"' : ''}></i>`).join('');
    return `<span class="payout-tier payout-tier--${key}"><span class="payout-meter" aria-hidden="true">${bars}</span>${t.label}</span>`;
};

const fmtDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
};

const parseSplit = (s) => {
    const nums = [...s.matchAll(/([\d.]+)\s*%/g)].map((m) => Number(m[1]));
    return nums.length ? { max: Math.max(...nums), upTo: /up to/i.test(s) || nums.length > 1 } : null;
};

const parseMoney = (s) => {
    const m = /\$([\d,.]+)\s*([kKmM]?)/.exec(s ?? '');
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ''));
    return Number.isNaN(n) ? null : n * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] ?? 1);
};

const parsePctRange = (s) => {
    const raw = String(s ?? '');
    const nums = [...raw.matchAll(/([\d.]+)\s*(?=%|(?:\s*(?:[-–]|or)\s*[\d.]+\s*%))/gi)].map((m) => Number(m[1]));
    return nums.filter((n) => Number.isFinite(n));
};

const parseProfitTargetSort = (s) => {
    if (/\bnone\b/i.test(s ?? '')) return 0;
    const nums = parsePctRange(s);
    return nums.length ? Math.min(...nums) : null;
};

const parseDrawdownSort = (s) => {
    if (/^(n\/a|none)$/i.test(String(s ?? '').trim())) return 100;
    const nums = parsePctRange(s);
    return nums.length ? Math.max(...nums) : null;
};

const parsePrice100k = (s) => (/^(no\b|coming soon|tbc|n\/a)/i.test(String(s ?? '').trim()) ? null : parseMoney(s));
const fmtMoney = (n) => '$' + n.toLocaleString('en-US');
const fmtUsd = (n) => n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n).toLocaleString('en-US')}`;
const fmtUsdExact = (n) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number(n) >= 100 ? 0 : 2, maximumFractionDigits: Number(n) >= 100 ? 0 : 2 });
const shortAddr = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const lcFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const ucFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const an = (n) => (String(n).startsWith('8') ? 'an' : 'a');
const stripTags = (s) => s.replace(/<[^>]+>/g, '');
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const decodeEntities = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const firmSlug = (f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');
const publicUrl = (f) => f.publicUrl ?? f.website;
const baseDomain = (hostname) => String(hostname).toLowerCase().replace(/\.$/, '').split('.').filter(Boolean).slice(-2).join('.');
const relFor = (f, href) => f.isAffiliate === true && href === f.website ? 'sponsored noopener noreferrer' : 'noopener noreferrer';
const joinNames = (arr) => arr.length <= 1 ? (arr[0] ?? '') : arr.length === 2 ? `${arr[0]} and ${arr[1]}` : `${arr.slice(0, -1).join(', ')}, and ${arr[arr.length - 1]}`;
// `<` would end the surrounding script element. JSON.parse accepts `\u003c`.
const jsonLd = (obj) => JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
const ldScript = (obj) => `<script type="application/ld+json">\n${jsonLd(obj)}\n</script>`;
const isoDay = (v) => { const d = String(v ?? '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; };
const isRealIsoDay = (v) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const laterOf = (...d) => d.filter(Boolean).sort().pop();

const capAtWord = (s, max) => {
    const text = s.replace(/\s+/g, ' ').trim();
    if (text.length <= max) return text;
    let end = max;
    if (text[max] && !/\s/.test(text[max])) {
        const space = text.lastIndexOf(' ', max);
        end = space > 0 ? space : max;
    }
    return text.slice(0, end).replace(/[\s,;:–—-]+$/, '');
};

const payoutFrequencyText = (f) => {
    if (!Object.prototype.hasOwnProperty.call(PAYOUT_FREQUENCY, f.payoutFrequency)) return '';
    const label = PAYOUT_FREQUENCY[f.payoutFrequency];
    return f.payoutNote ? `${label} (${f.payoutNote})` : label;
};

const assertPayoutFrequency = (f) => {
    const fields = ['payoutFrequency', 'payoutNote', 'payoutSource'];
    if (f.hidden) {
        for (const key of fields) if (f[key] != null) throw new Error(`${f.name}: hidden firms must not set ${key}`);
        return;
    }
    if (!Object.prototype.hasOwnProperty.call(PAYOUT_FREQUENCY, f.payoutFrequency)) {
        throw new Error(`${f.name}: payoutFrequency ${JSON.stringify(f.payoutFrequency)} is not a known value`);
    }
    if (f.payoutNote != null) {
        if (typeof f.payoutNote !== 'string') throw new Error(`${f.name}: payoutNote must be a string`);
        if (f.payoutNote.length > 40) throw new Error(`${f.name}: payoutNote is ${f.payoutNote.length} characters (max 40)`);
        if (f.payoutNote.includes('<')) throw new Error(`${f.name}: payoutNote must not contain <`);
        if (f.payoutFrequency !== 'instant' && /instant/i.test(f.payoutNote)) {
            throw new Error(`${f.name}: payoutNote contains "instant" but payoutFrequency is not instant`);
        }
    }
    if (f.payoutSource == null || f.payoutSource === '') {
        if (f.payoutFrequency !== 'unknown') throw new Error(`${f.name}: payoutSource is required`);
        return;
    }
    if (typeof f.payoutSource !== 'string') throw new Error(`${f.name}: payoutSource must be a string`);
    let sourceUrl, firmUrl;
    try { sourceUrl = new URL(f.payoutSource); } catch { throw new Error(`${f.name}: payoutSource is not a valid URL`); }
    if (sourceUrl.protocol !== 'https:') throw new Error(`${f.name}: payoutSource must be https on the firm's own domain`);
    try { firmUrl = new URL(publicUrl(f)); } catch { throw new Error(`${f.name}: public URL is not valid`); }
    const firmBase = baseDomain(firmUrl.hostname);
    if (baseDomain(sourceUrl.hostname) !== firmBase) throw new Error(`${f.name}: payoutSource must be https on ${firmBase}`);
};

const assertFirmUpdated = (f) => {
    if (f.updated == null) return;
    if (!isRealIsoDay(f.updated)) throw new Error(`${f.name}: updated must be a real YYYY-MM-DD date`);
    if (f.updated > new Date().toISOString().slice(0, 10)) throw new Error(`${f.name}: updated ${f.updated} is in the future`);
    if (f.hidden) throw new Error(`${f.name}: hidden firms must not set updated`);
};

// Marker injection
const inject = (src, key, inner, style = 'html') => {
    const begin = style === 'js' ? `// GEN:BEGIN ${key}` : `<!-- GEN:BEGIN ${key} -->`;
    const end = style === 'js' ? `// GEN:END ${key}` : `<!-- GEN:END ${key} -->`;
    const bi = src.indexOf(begin), ei = src.indexOf(end);
    if (bi === -1 || ei === -1) throw new Error(`Markers for "${key}" not found`);
    if (style === 'inline') return src.slice(0, bi + begin.length) + inner + src.slice(ei);
    const indent = src.slice(src.lastIndexOf('\n', bi) + 1, bi);
    const body = inner.split('\n').map((l) => (l ? indent + l : l)).join('\n');
    return src.slice(0, bi + begin.length) + '\n' + body + '\n' + indent + src.slice(ei);
};

const ensureGenMarker = (src, key, anchor) => {
    const begin = `<!-- GEN:BEGIN ${key} -->`;
    if (src.includes(begin)) return src;
    const i = src.indexOf(anchor);
    if (i === -1) throw new Error(`Cannot add ${key} markers: anchor not found`);
    const at = i + anchor.length;
    return src.slice(0, at) + `\n    ${begin}\n    <!-- GEN:END ${key} -->` + src.slice(at);
};

const ensureGenMarkerBefore = (src, key, anchor) => {
    const begin = `<!-- GEN:BEGIN ${key} -->`;
    if (src.includes(begin)) return src;
    const i = src.indexOf(anchor);
    if (i === -1) throw new Error(`Cannot add ${key} markers: anchor not found`);
    const lineStart = src.lastIndexOf('\n', i) + 1;
    const indent = src.slice(lineStart, i);
    return src.slice(0, lineStart) + `${indent}${begin}\n${indent}<!-- GEN:END ${key} -->\n` + src.slice(lineStart);
};

// Outbound CTAs, discounts, newsletter, footer disclaimer
const copyCodeBtn = (f, placement, { inline = false } = {}) => inline
    ? `<button type="button" class="copy-code-inline" data-copy-code="${escAttr(f.discountCode)}" data-firm="${escAttr(f.name)}" data-placement="${escAttr(placement)}" aria-label="Copy discount code ${escAttr(f.discountCode)}"><strong>${escHtml(f.discountCode)}</strong><span class="copy-code-label">Copy</span></button>`
    : `<button type="button" class="copy-code-btn" data-copy-code="${escAttr(f.discountCode)}" data-firm="${escAttr(f.name)}" data-placement="${escAttr(placement)}" aria-label="Copy discount code ${escAttr(f.discountCode)}"><code class="discount-code">${escHtml(f.discountCode)}</code><span class="copy-code-label">Copy</span></button>`;

const offerHtml = (f, placement = 'firm_offer') => f.discountCode
    ? `${escHtml(f.discount)} with code ${copyCodeBtn(f, placement, { inline: true })}`
    : `${escHtml(f.discount)} through our link`;

const offerText = (f) => (f.discountCode ? `${f.discount} with code ${f.discountCode}` : `${f.discount} through our link`);

const ctaLink = (f, placement, cls = 'btn btn-primary', label = f.ctaLabel ?? `Visit ${f.name} ↗`) => {
    const copyAttr = f.discountCode ? ` data-copy-code="${escAttr(f.discountCode)}"` : '';
    const aria = (label === 'Visit ↗' || label === 'Visit') ? ` aria-label="Visit ${escAttr(f.name)}"` : '';
    return `<a href="${escAttr(f.website)}" class="${cls}" target="_blank" rel="${relFor(f, f.website)}" data-firm="${escAttr(f.name)}" data-placement="${placement}"${copyAttr}${aria}>${escHtml(label)}</a>`;
};

const newsletterForm = (placement, { title, lede } = {}) => `<newsletter-signup class="newsletter" data-placement="${placement}">
    <div class="newsletter-main">
        <p class="newsletter-eyebrow"><span class="newsletter-pulse" aria-hidden="true"></span>Payout Watch</p>
        <h2 class="newsletter-title">${title ?? 'Know when a firm <em>stops paying</em>, before you buy the eval.'}</h2>
        <p class="newsletter-lede">${lede ?? 'A short weekly email tracking payout delays, rule changes and new onchain firms. No shilling, one email a week at most.'}</p>
        <form class="newsletter-form" action="${KIT_ACTION}" method="post">
            <label for="nl-email-${placement}" class="visually-hidden">Email address</label>
            <div class="newsletter-field">
                <input id="nl-email-${placement}" class="newsletter-input" type="email" name="email_address"
                    placeholder="you@email.com" autocomplete="email" required maxlength="254">
                <button type="submit" class="newsletter-btn">Get alerts <span aria-hidden="true">→</span></button>
            </div>
            <div class="newsletter-hp" aria-hidden="true">
                <label>Leave this empty <input type="text" name="nl_website" tabindex="-1" autocomplete="off"></label>
            </div>
        </form>
        <p class="newsletter-status" role="status" aria-live="polite"></p>
        <p class="newsletter-fine">Free. Unsubscribe in one click.</p>
    </div>
    <ul class="newsletter-feed" aria-label="What Payout Watch emails cover">
        <li class="feed-item" data-tone="warn"><span class="feed-tag">Payout delay</span><span class="feed-text">A firm misses its stated payout window</span></li>
        <li class="feed-item" data-tone="info"><span class="feed-tag">Rule change</span><span class="feed-text">Drawdown, split or payout terms quietly edited</span></li>
        <li class="feed-item" data-tone="ok"><span class="feed-tag">New firm</span><span class="feed-text">A new onchain firm added to the directory</span></li>
    </ul>
</newsletter-signup>`;

const footerDisclaimerBlock = (prefix = '') =>
    `<p class="footer-disclaimer"><strong>Disclaimer:</strong> OnchainProps is an independent information aggregator. We do not operate any listed firm, do not hold or manage user funds, and are not a financial advisor. Nothing on this site is financial or investment advice, and listings are not endorsements. Trading involves risk of loss — always verify terms directly with each firm. <a href="${prefix}disclaimer.html">Full disclaimer</a>.</p>\n`
    + `<p class="footer-disclaimer">Some links on this site are affiliate links. We may earn a commission if you sign up through them, at no extra cost to you. This never affects our rankings.</p>`;

const syncFooterDisclaimer = (html, prefix = '') => {
    let out = html;
    if (!out.includes('<!-- GEN:BEGIN footer-disclaimer -->')) {
        // Keep the indent of the following </div>. A trailing \s* eats it, which
        // left `</div>` at column 0 on every page the first time markers were added.
        out = out.replace(
            /(<div class="footer-bottom">[\s\S]*?[ \t]*)(?:<p class="footer-disclaimer">[\s\S]*?<\/p>\n(?:[ \t]*<p class="footer-disclaimer">[\s\S]*?<\/p>\n)*)/,
            '$1<!-- GEN:BEGIN footer-disclaimer -->\n                <!-- GEN:END footer-disclaimer -->\n'
        );
    }
    out = inject(out, 'footer-disclaimer', footerDisclaimerBlock(prefix));
    const discHref = `${prefix}disclaimer.html`;
    if (!out.includes(`href="${discHref}">Disclaimer</a>`) && out.includes(`href="${prefix}privacy.html"`)) {
        out = out.replace(
            `<a href="${prefix}privacy.html">Privacy Policy</a>`,
            `<a href="${discHref}">Disclaimer</a>\n                <a href="${prefix}privacy.html">Privacy Policy</a>`
        );
    }
    return out;
};

module.exports = {
    payoutSpeedInfo,
    payoutTier,
    payoutSpeedCell,
    fmtDate,
    parseSplit,
    parseMoney,
    parseProfitTargetSort,
    parseDrawdownSort,
    parsePrice100k,
    fmtMoney,
    fmtUsd,
    fmtUsdExact,
    shortAddr,
    lcFirst,
    ucFirst,
    an,
    stripTags,
    escHtml,
    escAttr,
    decodeEntities,
    slugify,
    firmSlug,
    publicUrl,
    baseDomain,
    relFor,
    joinNames,
    jsonLd,
    ldScript,
    isoDay,
    isRealIsoDay,
    laterOf,
    capAtWord,
    payoutFrequencyText,
    assertPayoutFrequency,
    assertFirmUpdated,
    inject,
    ensureGenMarker,
    ensureGenMarkerBefore,
    copyCodeBtn,
    offerHtml,
    offerText,
    ctaLink,
    newsletterForm,
    footerDisclaimerBlock,
    syncFooterDisclaimer
};
