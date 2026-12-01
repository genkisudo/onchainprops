/**
 * @file script.js
 * @description State-driven application logic implementing Reactive PubSub,
 * Web Components, and performant DocumentFragment manipulations.
 *
 * Amplitude Analytics (amplitude.min.js, ~260KB / ~70KB gzipped — the
 * @amplitude/analytics-browser UMD build, no session replay) is lazy-loaded by this
 * script AFTER the page content renders — see loadAnalytics() below — so the
 * firm tables never wait on the analytics download.
 */

// Resolve amplitude.min.js relative to this script's own URL, so the same
// code works from /, /firms/, /blog/ and /tools/. document.currentScript is
// only set during top-level execution, so capture it now.
const AMPLITUDE_SRC = new URL('amplitude.min.js', document.currentScript?.src ?? location.href).href;

// Collapse /index.html to / before Amplitude initializes below, so
// onchainprops.xyz/ and onchainprops.xyz/index.html aren't tracked as
// separate pages. Runs here (not an inline <script> in <head>) because
// the page's CSP script-src is locked to 'self' with no 'unsafe-inline'.
if (location.pathname.endsWith('/index.html')) {
    history.replaceState(null, '', location.pathname.slice(0, -10) + location.search + location.hash);
}

// -----------------------------------------
// 1. Reactive Architecture (PubSub)
// -----------------------------------------
class PubSub {
    constructor() {
        /** @type {Object.<string, Function[]>} */
        this.events = {};
    }

    /**
     * @param {string} eventName
     * @param {Function} callback
     */
    subscribe(eventName, callback) {
        if (!this.events[eventName]) {
            this.events[eventName] = [];
        }
        this.events[eventName].push(callback);
    }

    /**
     * @param {string} eventName
     * @param {any} [data]
     */
    publish(eventName, data) {
        if (!this.events[eventName]) return;
        this.events[eventName].forEach(cb => {
            try {
                cb(data);
            } catch (error) {
                console.error(`PubSub Error [${eventName}]:`, error);
            }
        });
    }

    /**
     * @param {string} eventName
     * @param {Function} callback
     */
    unsubscribe(eventName, callback) {
        if (!this.events[eventName]) return;
        this.events[eventName] = this.events[eventName].filter(cb => cb !== callback);
    }
}

const Store = new PubSub();

/**
 * Safe analytics wrapper. Events tracked before amplitude.min.js has loaded
 * are queued (capped) and flushed once it initializes; if the script is
 * blocked or fails to load, everything silently no-ops.
 */
const analytics = {
    ready: false,
    /** @type {any[][]} */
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
            this.queue.splice(0).forEach(a => this.track(...a));
        } catch (_) {}
    }
};

// -----------------------------------------
// 2. Application State (Single Source of Truth)
// -----------------------------------------
/**
 * @typedef {Object} PropFirm
 * @property {string} name
 * @property {string} country
 * @property {string} split
 * @property {string} maxAccount
 * @property {string} website
 * @property {string} chain
 * @property {boolean} isAffiliate
 * @property {string} token
 * @property {string} [bestSplit]
 * @property {string} [bestTargetToRisk]
 * @property {string} [maxLeverage]
 * @property {string} [bestLeverage]
 * @property {string} [lowestFinalTarget]
 * @property {string} [payoutsVerified]
 * @property {string} [discount]      e.g. "20% off"
 * @property {string} [discountCode]  checkout code; unset when the discount applies through the link
 */

const AppState = {
    // GEN:BEGIN firm-data
    /** @type {PropFirm[]} */
    propFirms: [
        { name: "Hypernova", country: "Cayman Islands", split: "80% (90% add-on)", maxAccount: "$300,000", price100k: "From $400", profitTarget: "9-10%", dailyDrawdown: "3-5%", maxDrawdown: "3-8%", website: "https://hn.xyz/r/rcvmoy", chain: "Hyperliquid", isAffiliate: true, token: "No", payoutSpeed: "~6s", payoutFrequency: "instant", payoutFrequencyLabel: "Instant", payoutNote: "$10K/day cap; account must be flat", rulesOnchain: "Yes", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "Yes", discount: undefined, discountCode: undefined },
        { name: "Vanta Trading", country: "Cayman Islands", split: "Up to 100%", maxAccount: "$100,000", price100k: "From $549", profitTarget: "10%", dailyDrawdown: "3% or 5%", maxDrawdown: "5%", website: "https://vantatrading.io/?ref=kamil", chain: "Bittensor / Hyperliquid", isAffiliate: true, token: "No", payoutSpeed: "Weekly", payoutFrequency: "weekly", payoutFrequencyLabel: "Weekly", payoutNote: undefined, rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: "Yes", bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "Work in progress", discount: undefined, discountCode: undefined },
        { name: "Propr", country: "BVI", split: "80%", maxAccount: "$300,000", price100k: "From $450", profitTarget: "9-12%", dailyDrawdown: "3-5%", maxDrawdown: "3-8%", website: "https://app.propr.xyz/r/nCnJ5uZ9", chain: "Hyperliquid", isAffiliate: true, token: "Planned", payoutSpeed: undefined, payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "$20 min; processed within 24h", rulesOnchain: "No", aiAgents: "Yes", scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "Yes", discount: undefined, discountCode: undefined },
        { name: "Bungee Funded Perps", country: "TBC", split: "80%", maxAccount: "$100,000", price100k: "From $360", profitTarget: "9-12%", dailyDrawdown: "3%", maxDrawdown: "3-6%", website: "https://bungee.exchange/r/ONCHAINPROPS", chain: "Base / Hyperliquid", isAffiliate: true, token: "No", payoutSpeed: "~1 business day", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "$50 min; daily payout allowance", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "20x", bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "Iceberg", country: "TBC", split: "80%", maxAccount: "$100,000", price100k: "Coming soon", profitTarget: "None / 10%", dailyDrawdown: "3%", maxDrawdown: "6%", website: "https://www.iceberg.cash/?ref=3665E15AECCD7D44", chain: "Hyperliquid", isAffiliate: true, token: "Yes", payoutSpeed: "~seconds", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "Varies by plan; pool liquidity", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "25x", bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "Carrot Funding", country: "UAE", split: "80%", maxAccount: "$100,000", price100k: "From $309", profitTarget: "5%/8%", dailyDrawdown: "4-5%", maxDrawdown: "8-10%", website: "https://app.carrotfunding.io/join/2VSSOTXBQZ", chain: "gTrade, Hyperliquid (soon)", isAffiliate: true, token: "Yes", payoutSpeed: "Within 24h", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "Terms §8.3: max weekly", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "200x", bestLeverage: "Yes", lowestFinalTarget: undefined, payoutsVerified: "Yes", discount: undefined, discountCode: undefined },
        { name: "FUNDED by FOXIFY", country: "BVI", split: "Up to 90%", maxAccount: "$10,000", price100k: "Coming soon", profitTarget: "15%", dailyDrawdown: "N/A", maxDrawdown: "10-20%", website: "https://www.foxify.trade/", chain: "Hyperliquid (soon)", isAffiliate: false, token: "Yes", payoutSpeed: "Soon", payoutFrequency: "milestone", payoutFrequencyLabel: "At each level", payoutNote: "Paid when points + profit target hit", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "Northbook", country: "TBC", split: "80% (90% add-on)", maxAccount: "$100,000", price100k: "From $425", profitTarget: "9-10%", dailyDrawdown: "3%", maxDrawdown: "3-8%", website: "https://northbook.xyz/", chain: "Hyperliquid (prices only)", isAffiliate: false, token: "No", payoutSpeed: "On demand", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "$10 min; no waiting period", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "o2 Turbo", country: "TBC", split: "100%", maxAccount: "$20,000", price100k: "No $100k", profitTarget: "9%", dailyDrawdown: "3% (challenge only)", maxDrawdown: "4-6%", website: "https://o2.app/", chain: "Fuel", isAffiliate: false, token: "TBC", payoutSpeed: "Instant", payoutFrequency: "instant", payoutFrequencyLabel: "Instant", payoutNote: "Orders and positions must be closed", rulesOnchain: "Yes", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "3x", bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "Cashed", country: "TBC", split: "Up to 90%", maxAccount: "$322,500", price100k: "From $466", profitTarget: "None / 8-12%", dailyDrawdown: "2-5%", maxDrawdown: "3-8%", website: "https://cashed.fun/join?ref=GENKISUD-209C78", chain: "Hyperliquid / Polymarket", isAffiliate: true, token: "No", payoutSpeed: "24h", payoutFrequency: "daily", payoutFrequencyLabel: "Daily", payoutNote: "1 per account per 24h; paid Mon–Fri", rulesOnchain: "No", aiAgents: undefined, scaledCapital: "Yes", evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "10x", bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined }
    ],
    /** @type {PropFirm[]} */
    predictionMarketFirms: [
        { name: "Funding Predicts", country: "USA", split: "Up to 90%", maxAccount: "$150,000", price100k: undefined, profitTarget: undefined, dailyDrawdown: undefined, maxDrawdown: undefined, website: "https://fundingpredicts.com/purchase?ref=ONCHAINPROPS", chain: "Polymarket", isAffiliate: true, token: "No", payoutSpeed: "Weekly", payoutFrequency: "weekly", payoutFrequencyLabel: "Weekly", payoutNote: "Varies by plan; Elite on demand", rulesOnchain: "TBC", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: undefined, discount: "20% off", discountCode: "ONCHAINPROPS" },
        { name: "Catalyst", country: "TBC", split: "Fixed payout", maxAccount: "$50,000", price100k: undefined, profitTarget: "12-15%", dailyDrawdown: "None", maxDrawdown: "4-5% trailing", website: "https://www.tradecatalyst.com/", chain: "Polymarket", isAffiliate: false, token: "No", payoutSpeed: "Instant on pass", payoutFrequency: "one-time", payoutFrequencyLabel: "One-time on pass", payoutNote: undefined, rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined }
    ],
    /** @type {PropFirm[]} */
    cryptoPropFirms: [
        { name: "Breakout", country: "TBC", split: "80% (90% add-on)", maxAccount: "$200,000", price100k: undefined, profitTarget: "9-12%", dailyDrawdown: "3%", maxDrawdown: "3-6%", website: "https://www.breakoutprop.com/", chain: "", isAffiliate: false, token: "No", payoutSpeed: "12-24h", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "24/7 requests", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: "40x", bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: undefined, discountCode: undefined },
        { name: "SizeProp", country: "TBC", split: "Up to 95%", maxAccount: "$100,000", price100k: undefined, profitTarget: undefined, dailyDrawdown: undefined, maxDrawdown: undefined, website: "https://sizeprop.com/referral?ref=ONCHAINPROPS", chain: "", isAffiliate: true, token: "No", payoutSpeed: "~24h", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "24/7; KYC, positions closed", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: "10% off", discountCode: "ONCHAINPROPS" },
        { name: "HyroTrader", country: "UAE / BVI", split: "Up to 90%", maxAccount: "$200,000", price100k: undefined, profitTarget: "10%", dailyDrawdown: "3-5%", maxDrawdown: "5-10%", website: "https://www.hyrotrader.com/", chain: "", isAffiliate: false, token: "No", payoutSpeed: "~24h", payoutFrequency: "on-demand", payoutFrequencyLabel: "On demand", payoutNote: "$25 min after split", rulesOnchain: "No", aiAgents: undefined, scaledCapital: undefined, evalDataOnchain: undefined, bestSplit: undefined, bestTargetToRisk: undefined, maxLeverage: undefined, bestLeverage: undefined, lowestFinalTarget: undefined, payoutsVerified: "No", discount: "5% off", discountCode: "DED5IJB" }
    ],
    // GEN:END firm-data
    /** @type {string|null} */
    activeFaqId: null
};

/** Converts a firm name to a stable, URL-safe ID slug */
const toFirmId = (name) => name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');

/** Metadata for each page section — used for consistent event properties */
const SECTION_META = {
    'firms':     { name: 'Onchain Prop Firms', position: 1 },
    'resources': { name: 'Resources',          position: 2 },
    'faq':       { name: 'FAQ',                position: 3 }
};

/** Section IDs whose outbound resource-item links fire Resource Link Opened */
const RESOURCE_SECTION_IDS = new Set(['resources']);

// -----------------------------------------
// 3. Web Components (Native Encapsulation)
// -----------------------------------------
const faqTemplate = document.createElement('template');
faqTemplate.innerHTML = `
    <style>
        :host {
            display: block;
            border: 1px solid var(--border-color, rgba(255,255,255,0.08));
            border-radius: var(--radius-md, 14px);
            background: var(--bg-card, rgba(255,255,255,0.03));
            margin-bottom: 1rem;
            overflow: hidden;
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        :host(:hover) {
            border-color: rgba(255,255,255,0.15);
        }
        button {
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 1.5rem 1.75rem;
            background: none;
            border: none;
            color: var(--text-primary, #ffffff);
            font-size: 1.15rem;
            font-weight: 500;
            font-family: inherit;
            text-align: left;
            cursor: pointer;
            transition: all 0.3s ease;
            min-height: 44px;
        }
        @media (max-width: 640px) {
            button {
                padding: 1.25rem;
                font-size: 1rem;
            }
            .content-inner {
                padding: 0 1.25rem 1.25rem;
            }
        }
        button:hover {
            color: var(--accent, #67d2b4);
        }
        .icon {
            transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            color: var(--text-secondary, #94a3b8);
        }
        button[aria-expanded="true"] .icon {
            transform: rotate(180deg);
            color: var(--accent, #67d2b4);
        }
        .content {
            max-height: 0;
            overflow: hidden;
            transition: max-height 0.4s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .content-inner {
            padding: 0 1.75rem 1.75rem;
            color: var(--text-secondary, #94a3b8);
            line-height: 1.7;
        }
    </style>
    <button aria-expanded="false" id="accordion-btn">
        <span id="question-text"></span>
        <svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div class="content" id="accordion-content" role="region" aria-labelledby="accordion-btn">
        <div class="content-inner">
            <slot></slot>
        </div>
    </div>
`;

class FaqAccordion extends HTMLElement {
    constructor() {
        super();
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.appendChild(faqTemplate.content.cloneNode(true));

        this.btn = this.shadowRoot.getElementById('accordion-btn');
        this.content = this.shadowRoot.getElementById('accordion-content');
        this.questionText = this.shadowRoot.getElementById('question-text');

        this.faqId = `faq-${Math.random().toString(36).substring(2, 11)}`;
        this.isOpen = false;

        this.toggle = this.toggle.bind(this);
    }

    connectedCallback() {
        // Build strictly unique ARIA mappings preventing screen-reader flattening errors
        const btnId = `btn-${this.faqId}`;
        const contentId = `content-${this.faqId}`;

        this.btn.setAttribute('id', btnId);
        this.btn.setAttribute('aria-controls', contentId);

        this.content.setAttribute('id', contentId);
        this.content.setAttribute('aria-labelledby', btnId);

        this.questionText.textContent = this.getAttribute('question');

        // Bound handler stored for unsubscription
        this._onFaqToggled = (/** @type {string|null} */ activeId) => {
            if (activeId !== this.faqId && this.isOpen) {
                this.close();
            }
        };

        this.btn.addEventListener('click', this.toggle);
        Store.subscribe('FAQ_TOGGLED', this._onFaqToggled);
    }

    disconnectedCallback() {
        this.btn.removeEventListener('click', this.toggle);
        Store.unsubscribe('FAQ_TOGGLED', this._onFaqToggled);
    }

    toggle() {
        if (this.isOpen) {
            Store.publish('FAQ_TOGGLED', null);
            this.close();
            analytics.track('FAQ Collapsed', { question: this.getAttribute('question') });
        } else {
            Store.publish('FAQ_TOGGLED', this.faqId);
            this.open();
            analytics.track('FAQ Expanded', { question: this.getAttribute('question') });
        }
    }

    open() {
        this.isOpen = true;
        this.btn.setAttribute('aria-expanded', 'true');
        // requestAnimationFrame for smooth DOM reflow measurement
        requestAnimationFrame(() => {
            this.content.style.maxHeight = `${this.content.scrollHeight}px`;
        });
    }

    close() {
        this.isOpen = false;
        this.btn.setAttribute('aria-expanded', 'false');
        requestAnimationFrame(() => {
            this.content.style.maxHeight = '0px';
        });
    }
}

customElements.define('faq-accordion', FaqAccordion);

// -----------------------------------------
// Newsletter signup (Kit)
// -----------------------------------------
/**
 * Upgrades the build.js-generated signup form (light DOM, so it still posts
 * natively to Kit with JS off) into an inline fetch with live status.
 * Uses light DOM rather than Shadow DOM on purpose: the <form> must exist in
 * the HTML for the no-JS fallback to work.
 * Safety: honeypot field silently drops bots; Kit's double opt-in confirms
 * every real address; no API key is involved (form endpoints are public).
 */
class NewsletterSignup extends HTMLElement {
    connectedCallback() {
        this.form = this.querySelector('form');
        this.status = this.querySelector('.newsletter-status');
        this.btn = this.form?.querySelector('button[type="submit"]');
        this._onSubmit = this.onSubmit.bind(this);
        this.form?.addEventListener('submit', this._onSubmit);
    }

    disconnectedCallback() {
        this.form?.removeEventListener('submit', this._onSubmit);
    }

    /** @param {string} msg @param {'ok'|'error'|''} kind */
    setStatus(msg, kind) {
        if (!this.status) return;
        this.status.textContent = msg;
        this.status.dataset.kind = kind;
    }

    /** @param {SubmitEvent} e */
    async onSubmit(e) {
        e.preventDefault();
        const placement = this.dataset.placement ?? 'unknown';
        const data = new FormData(this.form);

        // Honeypot: humans never see this field. Pretend success so bots move on.
        if (data.get('nl_website')) {
            this.setStatus('Thanks! Check your inbox to confirm.', 'ok');
            return;
        }
        data.delete('nl_website');

        this.btn.disabled = true;
        this.setStatus('Subscribing…', '');
        try {
            const res = await fetch(this.form.action, {
                method: 'POST',
                body: data,
                headers: { Accept: 'application/json' }
            });
            const json = await res.json().catch(() => ({}));
            // Kit returns HTTP 200 + {status:'failed', errors:{messages:[...]}} for bad input
            const kitMsg = json?.errors?.messages?.[0];
            if (kitMsg) {
                this.setStatus(kitMsg, 'error');
                return;
            }
            if (!res.ok || json?.status === 'failed') throw new Error(`HTTP ${res.status}`);

            this.form.reset();
            this.form.hidden = true;
            this.setStatus('Almost done — check your inbox and click the confirmation link.', 'ok');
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

// -----------------------------------------
// 3b. Performant DOM Rendering
// -----------------------------------------
/**
 * Builds a single firm table row via the DOM API (prevents XSS injection).
 * @param {PropFirm} firm
 * @param {number} rank 1-based position within its table
 * @param {{ showProfitTarget?: boolean }} [opts]
 * @returns {HTMLTableRowElement}
 */
const buildFirmRow = (firm, rank, { showProfitTarget = false } = {}) => {
    const row = document.createElement('tr');
    row.dataset.firmName = firm.name;
    row.dataset.firmRank = String(rank);

    const firmSlug = firm.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');
    const firmPageUrl = `firms/${firmSlug}`;
    // The whole row hover-highlights like a card (see .prop-table tbody tr:hover),
    // so make the rest of it navigate too — otherwise clicks on the split/account/
    // token cells or trust chips land on plain text and register as dead clicks.
    row.dataset.firmUrl = firmPageUrl;

    const nameCell = document.createElement('td');
    const nameLink = document.createElement('a');
    nameLink.href = firmPageUrl;
    nameLink.className = 'firm-name firm-name-link';
    nameLink.textContent = firm.name;
    const chainDiv = document.createElement('div');
    chainDiv.style.cssText = 'font-size: 0.8rem; color: var(--text-secondary); margin-top: 4px;';
    chainDiv.textContent = firm.chain;
    nameCell.append(nameLink, chainDiv);

    // Chips are inserted after `chipAnchor`, which advances to each new chip so
    // multiple chips stack left-to-right in check order (Node.after() alone would
    // always insert right after nameLink, reversing the order of later chips).
    let chipAnchor = nameLink;
    const appendChip = (chip) => {
        chipAnchor.after(chip);
        chipAnchor = chip;
    };

    // Payout-trust signal: rules enforced by smart contracts, verifiable onchain
    if (firm.rulesOnchain === 'Yes' && firm.name !== 'o2 Turbo') {
        const trustChip = document.createElement('span');
        trustChip.className = 'trust-chip';
        trustChip.textContent = 'Rules onchain';
        trustChip.title = 'Evaluation rules are enforced by smart contracts — verifiable on the blockchain';
        appendChip(trustChip);
    }

    // Capability signal: firm supports trading by autonomous AI agents
    if (firm.aiAgents === 'Yes') {
        const aiChip = document.createElement('span');
        aiChip.className = 'trust-chip trust-chip--ai';
        aiChip.textContent = 'AI agents trading';
        aiChip.title = 'Supports automated trading by AI agents';
        appendChip(aiChip);
    }

    // Capability signal: account capital scales up as the trader performs
    if (firm.scaledCapital === 'Yes') {
        const scaleChip = document.createElement('span');
        scaleChip.className = 'trust-chip trust-chip--capital';
        scaleChip.textContent = 'Scaled capital';
        scaleChip.title = 'Account size scales up as you hit profit targets';
        appendChip(scaleChip);
    }

    // Transparency signal: evaluation trade-level data recorded onchain
    if (firm.evalDataOnchain === 'Yes') {
        const dataChip = document.createElement('span');
        dataChip.className = 'trust-chip trust-chip--data';
        dataChip.textContent = 'Eval trading data onchain';
        dataChip.title = 'Every evaluation trade is recorded onchain — independently verifiable';
        appendChip(dataChip);
    }

    // Standout signal: highest profit split among listed firms
    if (firm.bestSplit === 'Yes') {
        const splitChip = document.createElement('span');
        splitChip.className = 'trust-chip trust-chip--split';
        splitChip.textContent = firm.split?.includes('100%') ? '100% reward split' : 'Best profit split';
        splitChip.title = 'Highest profit split among onchain prop firms in this directory';
        appendChip(splitChip);
    }

    // Standout signal: lowest profit target relative to allowed drawdown
    if (firm.bestTargetToRisk === 'Yes') {
        const targetRiskChip = document.createElement('span');
        targetRiskChip.className = 'trust-chip trust-chip--target-risk';
        targetRiskChip.textContent = 'Best target-to-risk';
        targetRiskChip.title = 'Lowest profit target relative to allowed drawdown among onchain prop firms in this directory';
        appendChip(targetRiskChip);
    }

    // Standout signal: highest max leverage among listed firms
    if (firm.bestLeverage === 'Yes') {
        const leverageChip = document.createElement('span');
        leverageChip.className = 'trust-chip trust-chip--leverage';
        leverageChip.textContent = 'Max leverage';
        leverageChip.title = `Highest max leverage among onchain prop firms in this directory (${firm.maxLeverage})`;
        appendChip(leverageChip);
    }

    // Standout signal: lowest final-phase profit target among multi-step evaluations
    if (firm.lowestFinalTarget === 'Yes') {
        const finalTargetChip = document.createElement('span');
        finalTargetChip.className = 'trust-chip trust-chip--final-target';
        finalTargetChip.textContent = 'Lowest final-phase target';
        finalTargetChip.title = 'Lowest final-phase profit target among multi-step onchain evaluations in this directory';
        appendChip(finalTargetChip);
    }

    // Offer signal: an active discount for readers (firms.json discount/discountCode)
    if (firm.discount) {
        const offerChip = document.createElement('span');
        offerChip.className = 'trust-chip trust-chip--offer';
        offerChip.textContent = firm.discount;
        offerChip.title = firm.discountCode
            ? `${firm.discount} with code ${firm.discountCode}`
            : `${firm.discount} through our link`;
        appendChip(offerChip);
    }

    const splitCell = document.createElement('td');
    splitCell.className = 'val-highlight';
    splitCell.dataset.label = 'Profit Split';
    splitCell.textContent = firm.split;

    const accountCell = document.createElement('td');
    accountCell.className = 'val-highlight';
    accountCell.dataset.label = 'Max Account';
    accountCell.textContent = firm.maxAccount;

    const priceCell = document.createElement('td');
    priceCell.dataset.label = '$100k Price';
    priceCell.textContent = firm.price100k ?? 'TBC';

    const frequencyCell = document.createElement('td');
    frequencyCell.dataset.label = 'Payout Frequency';
    const frequencyWrap = document.createElement('span');
    frequencyWrap.textContent = firm.payoutFrequencyLabel ?? 'TBC';
    if (firm.payoutNote) {
        const frequencyNote = document.createElement('span');
        frequencyNote.style.cssText = 'display:block; font-size:0.8rem; color:var(--text-secondary); margin-top:4px';
        frequencyNote.textContent = firm.payoutNote;
        frequencyWrap.append(frequencyNote);
    }
    frequencyCell.append(frequencyWrap);

    const profitTargetCell = document.createElement('td');
    profitTargetCell.dataset.label = 'Profit Target';
    profitTargetCell.textContent = firm.profitTarget ?? 'TBC';

    const dailyDrawdownCell = document.createElement('td');
    dailyDrawdownCell.dataset.label = 'Daily Drawdown';
    dailyDrawdownCell.textContent = firm.dailyDrawdown ?? 'TBC';

    const maxDrawdownCell = document.createElement('td');
    maxDrawdownCell.dataset.label = 'Max Drawdown';
    maxDrawdownCell.textContent = firm.maxDrawdown ?? 'TBC';

    const tokenCell = document.createElement('td');
    tokenCell.className = 'val-highlight';
    tokenCell.dataset.label = 'Token';
    tokenCell.textContent = firm.token;

    const visitCell = document.createElement('td');
    visitCell.dataset.label = 'Firm';
    const linksDiv = document.createElement('div');
    linksDiv.style.cssText = 'display: flex; gap: 0.75rem; align-items: center;';

    const firmLink = document.createElement('a');
    firmLink.href = firmPageUrl;
    firmLink.className = 'btn btn-secondary firm-view-btn';
    firmLink.setAttribute('aria-label', `View ${firm.name} details`);
    firmLink.textContent = 'View →';

    linksDiv.append(firmLink);
    visitCell.appendChild(linksDiv);

    if (showProfitTarget) {
        row.append(nameCell, splitCell, accountCell, priceCell, frequencyCell, profitTargetCell, dailyDrawdownCell, maxDrawdownCell, visitCell);
    } else {
        row.append(nameCell, splitCell, accountCell, tokenCell, visitCell);
    }
    return row;
};

/**
 * Renders the table using a DocumentFragment to minimize repaints.
 * Attaches data attributes to each row for IntersectionObserver lookups.
 */
const renderPropFirmsTable = () => {
    const tableBody = document.getElementById('firm-table-body');
    if (!tableBody) return;

    // Use DocumentFragment for batch insertions
    const fragment = document.createDocumentFragment();
    AppState.propFirms.forEach((firm, index) => {
        fragment.appendChild(buildFirmRow(firm, index + 1, { showProfitTarget: true }));
    });

    // Single DOM insertion
    tableBody.appendChild(fragment);

    // Observe each row for Firm Card Viewed once rows are in the DOM
    setupFirmCardObservers();
};

/**
 * Renders the Prediction Markets prop firms table, mirroring the main table layout.
 */
const renderPredictionMarketsTable = () => {
    const tableBody = document.getElementById('prediction-markets-table-body');
    if (!tableBody) return;

    const fragment = document.createDocumentFragment();
    AppState.predictionMarketFirms.forEach((firm, index) => {
        fragment.appendChild(buildFirmRow(firm, index + 1));
    });

    tableBody.appendChild(fragment);
};

/**
 * Renders the Crypto Prop Firms table (crypto-focused firms not limited to onchain execution),
 * mirroring the Prediction Markets table layout.
 */
const renderCryptoPropFirmsTable = () => {
    const tableBody = document.getElementById('crypto-prop-firms-table-body');
    if (!tableBody) return;

    const fragment = document.createDocumentFragment();
    AppState.cryptoPropFirms.forEach((firm, index) => {
        fragment.appendChild(buildFirmRow(firm, index + 1));
    });

    tableBody.appendChild(fragment);
};

// -----------------------------------------
// 5. IntersectionObserver — section and card visibility
// -----------------------------------------
/**
 * Fires Firm List Viewed when the firms section enters the viewport,
 * and Resources Section Viewed when the resources section enters the viewport.
 * Each observer fires once then disconnects.
 */
const setupSectionObservers = () => {
    const opts = { threshold: 0.1, rootMargin: '0px 0px -10% 0px' };

    const firmsSection = document.getElementById('firms');
    if (firmsSection) {
        const firmsObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                analytics.track('Firm List Viewed', {
                    'list name': SECTION_META['firms'].name,
                    'list position': SECTION_META['firms'].position
                });
                firmsObserver.unobserve(entry.target);
            });
        }, opts);
        firmsObserver.observe(firmsSection);
    }

    const resourcesSection = document.getElementById('resources');
    if (resourcesSection) {
        const resourcesObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                analytics.track('Resources Section Viewed', {
                    'section name': SECTION_META['resources'].name,
                    'section position': SECTION_META['resources'].position
                });
                resourcesObserver.unobserve(entry.target);
            });
        }, opts);
        resourcesObserver.observe(resourcesSection);
    }
};

/**
 * Fires Firm Card Viewed when at least 50% of each table row enters the viewport.
 * Called after renderPropFirmsTable so the rows exist in the DOM.
 */
const setupFirmCardObservers = () => {
    const rows = document.querySelectorAll('#firm-table-body tr');
    if (!rows.length) return;

    const cardObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const row = entry.target;
            const firmName = row.dataset.firmName ?? '';
            const firmRank = parseInt(row.dataset.firmRank ?? '0', 10);
            analytics.track('Firm Card Viewed', {
                'firm id': toFirmId(firmName),
                'firm name': firmName,
                'firm rank': firmRank,
                'list position': firmRank
            });
            cardObserver.unobserve(row);
        });
    }, { threshold: 0.25 });

    rows.forEach(row => cardObserver.observe(row));
};

/**
 * Same card-viewed tracking for the prediction-markets table.
 * Called after renderPredictionMarketsTable.
 */
const setupPredictionCardObservers = () => {
    const rows = document.querySelectorAll('#prediction-markets-table-body tr');
    if (!rows.length) return;

    const cardObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const row = entry.target;
            const firmName = row.dataset.firmName ?? '';
            const firmRank = parseInt(row.dataset.firmRank ?? '0', 10);
            analytics.track('Firm Card Viewed', {
                'firm id': toFirmId(firmName),
                'firm name': firmName,
                'firm rank': firmRank,
                'list position': firmRank
            });
            cardObserver.unobserve(row);
        });
    }, { threshold: 0.25 });

    rows.forEach(row => cardObserver.observe(row));
};

/**
 * Same card-viewed tracking for the crypto-prop-firms table.
 * Called after renderCryptoPropFirmsTable.
 */
const setupCryptoPropFirmsCardObservers = () => {
    const rows = document.querySelectorAll('#crypto-prop-firms-table-body tr');
    if (!rows.length) return;

    const cardObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const row = entry.target;
            const firmName = row.dataset.firmName ?? '';
            const firmRank = parseInt(row.dataset.firmRank ?? '0', 10);
            analytics.track('Firm Card Viewed', {
                'firm id': toFirmId(firmName),
                'firm name': firmName,
                'firm rank': firmRank,
                'list position': firmRank
            });
            cardObserver.unobserve(row);
        });
    }, { threshold: 0.25 });

    rows.forEach(row => cardObserver.observe(row));
};

// -----------------------------------------
// 6. Mobile Navigation
// -----------------------------------------
const setupMobileNav = () => {
    const btn = document.getElementById('hamburger-btn');
    const nav = document.getElementById('mobile-nav');
    if (!btn || !nav) return;

    btn.addEventListener('click', () => {
        const isOpen = nav.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', String(isOpen));
        nav.setAttribute('aria-hidden', String(!isOpen));
    });
};

/**
 * Resolves which AppState firms array a table row belongs to, based on its
 * containing tbody — so click tracking works for both the main prop firms
 * table and the prediction markets table.
 * @param {Element} row
 * @returns {PropFirm[] | null}
 */
const firmsArrayForRow = (row) => {
    if (row.closest('#firm-table-body')) return AppState.propFirms;
    if (row.closest('#prediction-markets-table-body')) return AppState.predictionMarketFirms;
    if (row.closest('#crypto-prop-firms-table-body')) return AppState.cryptoPropFirms;
    return null;
};

// -----------------------------------------
// 7. Event Delegation — smooth scroll + analytics
// -----------------------------------------
const setupEventDelegation = () => {
    document.body.addEventListener('click', (/** @type {MouseEvent} */ event) => {
        if (!(event.target instanceof HTMLElement)) return;

        /** @type {HTMLAnchorElement|null} */
        const anchor = event.target.closest('a');

        // Row-click fallback for the firm tables: the row already hover-highlights
        // like a card, so clicking anywhere in it (not just the name/View link)
        // should navigate too, instead of registering as a dead click.
        if (!anchor) {
            const row = event.target.closest('tr[data-firm-url]');
            const hasSelection = (window.getSelection?.()?.toString() ?? '') !== '';
            if (row && !hasSelection) {
                const firmUrl = row.dataset.firmUrl;
                const firmName = row.dataset.firmName ?? '';
                const firmRank = parseInt(row.dataset.firmRank ?? '0', 10);

                const firm = firmsArrayForRow(row)?.find(f => f.name === firmName);
                if (firm) {
                    analytics.track('Firm Selected', {
                        'firm id': toFirmId(firm.name),
                        'firm name': firm.name,
                        'selection source': 'row_click',
                        'list position': firmRank
                    });
                }

                if (event.ctrlKey || event.metaKey) {
                    window.open(firmUrl, '_blank', 'noopener');
                } else {
                    window.location.href = firmUrl;
                }
            }
            return;
        }

        // Smooth scroll for in-page hash links
        if (anchor && anchor.getAttribute('href')?.startsWith('#')) {
            const hash = anchor.getAttribute('href');
            if (hash === '#') return;

            let targetElement = null;
            try {
                targetElement = document.querySelector(hash);
            } catch (_) {
                return;
            }

            if (targetElement) {
                event.preventDefault();
                // Close mobile nav on link click
                const mobileNav = document.getElementById('mobile-nav');
                const hamburgerBtn = document.getElementById('hamburger-btn');
                if (mobileNav?.classList.contains('is-open')) {
                    mobileNav.classList.remove('is-open');
                    mobileNav.setAttribute('aria-hidden', 'true');
                    hamburgerBtn?.setAttribute('aria-expanded', 'false');
                }
                targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            return;
        }

        // Firm Selected — links inside either firm table (firm page or name click)
        const anchorRow = anchor?.closest('tr[data-firm-url]');
        const anchorFirms = anchorRow ? firmsArrayForRow(anchorRow) : null;
        if (anchor && anchor.href && anchorFirms) {
            const firmName = anchorRow.dataset.firmName ?? '';
            const firmRank = parseInt(anchorRow.dataset.firmRank ?? '0', 10);
            const firm = anchorFirms.find(f => f.name === firmName);

            if (firm) {
                const firmId = toFirmId(firm.name);

                analytics.track('Firm Selected', {
                    'firm id': firmId,
                    'firm name': firm.name,
                    'selection source': anchor.classList.contains('firm-name-link') ? 'name_click' : 'firm_link',
                    'list position': firmRank
                });
            }
            return;
        }

        // Resource Link Opened — outbound links inside the resources section
        if (anchor && anchor.href) {
            const section = anchor.closest('section');
            const card = anchor.closest('.resource-item');
            if (section && card && RESOURCE_SECTION_IDS.has(section.id)) {
                trackResourceLink(anchor, section, card);
                return;
            }
            trackFirmLink(anchor);
        }
    });
};

/** Resource Link Opened — outbound links inside the resources section. */
const trackResourceLink = (anchor, section, card) => {
    const title = card.querySelector('.resource-title')?.textContent?.trim() ?? '';
    const type = card.querySelector('.resource-tag')?.textContent?.trim()?.toLowerCase() ?? '';
    let hostname = '';
    try { hostname = new URL(anchor.href).hostname; } catch (_) {}

    analytics.track('Resource Link Opened', {
        'resource title': title,
        'resource type': type,
        'destination domain': hostname,
        'section name': SECTION_META[section.id]?.name ?? section.id
    });
};

/** "app.carrotfunding.io" → "carrotfunding.io", so docs/app subdomains map to the same firm. */
const baseHost = (host) => host.replace(/^www\./, '').split('.').slice(-2).join('.');

/** @type {Map<string, PropFirm> | null} firm website base host → firm, built on first use */
let firmsByHost = null;
const firmForHost = (host) => {
    if (!firmsByHost) {
        firmsByHost = new Map();
        for (const f of [...AppState.propFirms, ...AppState.predictionMarketFirms, ...AppState.cryptoPropFirms]) {
            try { firmsByHost.set(baseHost(new URL(f.website).hostname), f); } catch (_) {}
        }
    }
    return firmsByHost.get(baseHost(host)) ?? null;
};

/** Where on the page an outbound firm link sits. Generated CTAs set data-placement explicitly. */
const linkPlacement = (anchor) => {
    if (anchor.dataset.placement) return anchor.dataset.placement;
    if (anchor.closest('.firm-facts-card')) return 'key_facts';
    if (anchor.closest('.firm-verdict') || anchor.classList.contains('firm-verdict-cta')) return 'verdict';
    if (anchor.closest('.ca-firm-card')) return 'compare_card';
    if (anchor.closest('.firm-detail-content')) return 'review_body';
    if (anchor.closest('.firm-detail')) return 'bottom_cta';
    if (anchor.closest('.article-body, article')) return 'article_body';
    return 'other';
};

/**
 * Firm Link Opened: any click that leaves the site for a listed firm's website,
 * or any affiliate (rel="sponsored") link. This is the per-firm outbound click
 * count that affiliate and sponsorship conversations are based on.
 * @param {HTMLAnchorElement} anchor
 */
const trackFirmLink = (anchor) => {
    let url;
    try { url = new URL(anchor.href); } catch (_) { return; }
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) return;

    const isAffiliate = (anchor.getAttribute('rel') ?? '').split(/\s+/).includes('sponsored');
    // Firm pages: a sponsored link with an unrecognized host still belongs to the page's firm.
    // Match the URL slug (same rule as buildFirmRow); hidden firms aren't in AppState, so fall
    // back to the generated top CTA's data-firm.
    const pageSlug = /\/firms\/([^/.]+)/.exec(location.pathname)?.[1];
    const pageFirm = pageSlug
        ? [...AppState.propFirms, ...AppState.predictionMarketFirms, ...AppState.cryptoPropFirms]
            .find((f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '') === pageSlug)?.name
            ?? document.querySelector('.firm-cta [data-firm]')?.getAttribute('data-firm') ?? null
        : null;
    const firmName = anchor.dataset.firm ?? firmForHost(url.hostname)?.name ?? (isAffiliate ? pageFirm : null);
    if (!firmName && !isAffiliate) return;

    analytics.track('Firm Link Opened', {
        'firm id': firmName ? toFirmId(firmName) : null,
        'firm name': firmName,
        'affiliate link': isAffiliate,
        'placement': linkPlacement(anchor),
        'page path': location.pathname,
        'destination domain': url.hostname
    });
};

/**
 * Populate the Propr all-time revenue figure from DeFiLlama's free fees API.
 * No-op on any page without the `#propr-revenue-value` element, so it's safe
 * to run on every page. Errors degrade gracefully to "Unavailable".
 * @returns {Promise<void>}
 */
const loadProprRevenue = async () => {
    const el = document.getElementById('propr-revenue-value');
    if (!el) return;
    try {
        const res = await fetch('https://api.llama.fi/summary/fees/propr?dataType=dailyRevenue');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const total = data?.totalAllTime;
        if (typeof total !== 'number') throw new Error('missing totalAllTime');
        el.textContent = total.toLocaleString('en-US', {
            style: 'currency', currency: 'USD', maximumFractionDigits: 0
        });
    } catch (e) {
        el.textContent = 'Unavailable';
        console.error('Propr revenue fetch failed:', e);
    }
};

/**
 * Populate the Vanta reserve balance from /balance.json, which a daily GitHub Action
 * (balance.js + Taostats API) regenerates. No-op on pages without `#vanta-reserve-value`.
 * On failure the card shows "Unavailable" rather than a wrong number.
 * @returns {Promise<void>}
 */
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
        const tao = (s) => Number(s).toLocaleString('en-US', { maximumFractionDigits: 2 });
        detailEl.textContent = `${tao(d.totalTao)} TAO at $${Number(d.taoUsd).toLocaleString('en-US')} per TAO`;
        updatedEl.textContent = updated.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
        updatedEl.dateTime = updated.toISOString();
    } catch (e) {
        valueEl.textContent = 'Unavailable';
        detailEl.textContent = 'The reserve balance could not be loaded. Check the wallet on Taostats.';
        updatedEl.textContent = '—';
        console.error('Vanta reserve fetch failed:', e);
    }
};

/**
 * Blog category filter — client-side toggle over the blog listing grid.
 * No-ops on any page that doesn't have #blog-grid (e.g. everything but blog.html).
 */
function setupBlogFilters() {
    const grid = document.getElementById('blog-grid');
    if (!grid) return;

    const filterButtons = document.querySelectorAll('.blog-filter');
    const cards = grid.querySelectorAll('.blog-card');
    const emptyState = document.getElementById('blog-empty');

    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const filter = btn.dataset.filter;

            filterButtons.forEach(b => {
                b.classList.toggle('is-active', b === btn);
                b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
            });

            let visibleCount = 0;
            cards.forEach(card => {
                const match = filter === 'all' || card.dataset.category === filter;
                card.hidden = !match;
                if (match) visibleCount++;
            });

            if (emptyState) emptyState.hidden = visibleCount !== 0;

            analytics.track('Blog Filter Applied', { 'filter category': filter });
        });
    });
}

// -----------------------------------------
// Initialization
// -----------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    // Initialize UI — errors here are reported to Amplitude
    try {
        renderPropFirmsTable();
        renderPredictionMarketsTable();
        setupPredictionCardObservers();
        renderCryptoPropFirmsTable();
        setupCryptoPropFirmsCardObservers();
        setupSectionObservers();
        setupMobileNav();
        setupEventDelegation();
        loadProprRevenue();
        loadVantaReserve();
        setupBlogFilters();
    } catch (e) {
        console.error("App initialization failure:", e);
        analytics.track('Error Encountered', {
            'error category': 'initialization',
            'error message': e?.message ?? 'Unknown error',
            'error context': 'DOMContentLoaded setup',
            'error code': null,
            'http status code': null
        });
    }

    // Content is on screen — now fetch analytics without blocking anything.
    loadAnalytics();
});

/** Injects amplitude.min.js and initializes it once loaded. */
function loadAnalytics() {
    const script = document.createElement('script');
    script.src = AMPLITUDE_SRC;
    script.async = true;
    script.onload = () => analytics.init('488e252410ff9dc7ba7cfd5efac999f1', {
        // Hash-only navigation (#firms, #resources, #faq) scrolls within
        // this single page — it isn't a real route change, so don't let
        // it fire a duplicate Page View. Other autocapture categories
        // (attribution, sessions, clicks, etc.) stay on by default.
        "autocapture": { "pageViews": { "trackHistoryChanges": "pathOnly" } },
        // The CSP connect-src doesn't allow sr-client-cfg.amplitude.com, so
        // the dashboard-config fetch would only fail (and retry) on every load.
        "remoteConfig": { "fetchRemoteConfig": false }
    });
    document.body.appendChild(script);
}
