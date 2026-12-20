/**
 * @file _mcp/server.mjs
 * Onchain Props MCP server core: tools over the site's published JSON (firms.json, payouts.json,
 * recent-payouts.json, and Vanta's vault.json / buyback.json / balance.json).
 *
 * Pure and transport-free: `handleRpc(message, data, hooks)` takes one JSON-RPC message and the
 * parsed files, and returns the JSON-RPC response (or null for notifications).
 * `worker.mjs` wraps it in MCP's Streamable HTTP transport for Cloudflare Workers.
 */
import helpers from '../_lib/helpers.js';
import config from '../_lib/config.js';

const { firmSlug, publicUrl, payoutFrequencyText, payoutTier, parseSplit, parseMoney, parsePrice100k } = helpers;
const { SITE, PAYOUT_TIERS } = config;

export const SERVER_INFO = { name: 'onchainprops', title: 'Onchain Props', version: '1.2.0' };
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export const INSTRUCTIONS = `Data from Onchain Props (${SITE}), an independent comparison directory of onchain, prediction-market and crypto prop trading firms. It is not a prop firm.
- Lead with payout safety: whether payouts are verified onchain, whether rules are enforced onchain, and payout speed, before profit split.
- Quote splits exactly as given ("Up to 90%", "80% (90% add-on)"); treat "TBC", "soon" and missing fields as unknown.
- Give dates with figures (each result has asOf). Terms change often.
- Some website links are affiliate links. Listing is not an endorsement, and nothing here is financial advice.
- Cite Onchain Props and link the firm's reviewUrl or ${SITE}/compare.html.`;

const CATEGORIES = {
    onchain: { key: 'propFirms', label: 'Crypto (onchain)' },
    'prediction-markets': { key: 'predictionMarketFirms', label: 'Prediction markets' },
    offchain: { key: 'cryptoPropFirms', label: 'Crypto (offchain)' }
};

/** Visible firms from firms.json, each tagged with its category key. */
const visibleFirms = (firms) => Object.entries(CATEGORIES)
    .flatMap(([category, { key }]) => (firms[key] ?? []).filter((f) => !f.hidden).map((f) => ({ f, category })));

/** The public profile of one firm: only facts the site shows, never internal bookkeeping fields. */
const profile = ({ f, category }, firms) => {
    const tier = payoutTier(f);
    const slug = firmSlug(f);
    return omitEmpty({
        name: f.name,
        slug,
        category: CATEGORIES[category].label,
        bestFor: f.bestFor?.label,
        country: f.country,
        profitSplit: f.split,
        maxAccount: f.maxAccount,
        price100k: f.price100k,
        profitTarget: f.profitTarget,
        dailyDrawdown: f.dailyDrawdown,
        maxDrawdown: f.maxDrawdown,
        maxLeverage: f.maxLeverage,
        chain: f.chain,
        token: f.token,
        payoutsVerifiedOnchain: f.payoutsVerified,
        rulesOnchain: f.rulesOnchain,
        payoutSpeed: f.payoutSpeed,
        payoutCategory: tier ? PAYOUT_TIERS[tier].label : undefined,
        payoutFrequency: payoutFrequencyText(f) || undefined,
        payoutRulesSource: f.payoutSource,
        discount: f.discount,
        discountCode: f.discountCode,
        website: f.website,
        // Same rule as relFor() in _lib/helpers.js: an affiliate firm's website link is sponsored.
        websiteIsAffiliateLink: f.isAffiliate === true ? true : undefined,
        officialSite: publicUrl(f),
        reviewUrl: `${SITE}/firms/${slug}`,
        asOf: f.updated ?? firms.lastUpdated
    });
};

const omitEmpty = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/**
 * A firm with any unconfirmed payout wallet (show: false) has its figures kept off the site,
 * and its totals include that wallet, so the MCP leaves them out too.
 */
const hasUnconfirmedWallet = (p) => (p.wallets ?? []).some((w) => w.role === 'payout' && w.show === false);

/** Onchain payout totals indexed by Onchain Props, or null when the firm has none. */
const payoutStats = (name, payouts) => {
    const p = payouts?.firms?.[name];
    if (!p?.totals || hasUnconfirmedWallet(p)) return null;
    const t = p.totals;
    return omitEmpty({
        asOf: payouts.generatedAt,
        traderPayoutsUsd: t.paidOut,
        payoutCount: t.payoutCount,
        uniqueTradersPaid: t.uniqueRecipients,
        affiliatePaidUsd: t.affiliatePaid,
        reservesUsd: t.reserves,
        lastPayout: t.lastPayout,
        wallets: (p.wallets ?? []).filter((w) => w.show !== false && w.role !== 'internal')
            .map((w) => omitEmpty({ chain: w.chain, address: w.address, role: w.role, label: w.label, source: w.source, sourceUrl: w.sourceUrl })),
        note: 'Indexed from the firm\'s payout wallets. Headline figures are trader payouts only. Reserves are hot-wallet balances, not a solvency claim.'
    });
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isFiniteStr = (v) => v != null && v !== '' && Number.isFinite(Number(v));

/**
 * Vanta Trading's extra figures, as its review page shows them: Bittensor reserve (balance.json),
 * lifetime buybacks (buyback.json) and the Vanta Net Exposure Vault on Hyperliquid (vault.json).
 * Each part is left out when its file is missing or malformed.
 */
const vantaFigures = ({ vault, buyback, balance } = {}) => {
    const out = {};
    if (balance && isFiniteStr(balance.totalUsd) && typeof balance.updatedAt === 'string') {
        out.reserve = omitEmpty({
            usd: Math.round(Number(balance.totalUsd) * 100) / 100,
            tao: isFiniteStr(balance.totalTao) ? Number(balance.totalTao) : undefined,
            taoPriceUsd: isFiniteStr(balance.taoUsd) ? Number(balance.taoUsd) : undefined,
            chain: 'Bittensor',
            address: balance.address,
            sourceUrl: balance.address ? `https://taostats.io/account/${balance.address}` : undefined,
            asOf: balance.updatedAt
        });
    }
    if (buyback && isNum(buyback.buybackValueUsd) && typeof buyback.updatedAt === 'string') {
        out.lifetimeBuybacks = { usd: buyback.buybackValueUsd, sourceUrl: 'https://www.vantanetwork.io/tokenomics', asOf: buyback.updatedAt };
    }
    if (vault && isNum(vault.accountValueUsd) && typeof vault.vaultAddress === 'string') {
        out.hyperliquidVault = omitEmpty({
            name: vault.name,
            address: vault.vaultAddress,
            valueUsd: vault.accountValueUsd,
            pnlAllTimeUsd: isNum(vault.pnlAllTimeUsd) ? vault.pnlAllTimeUsd : undefined,
            pnl30dUsd: isNum(vault.pnl30dUsd) ? vault.pnl30dUsd : undefined,
            leaderCommission: isNum(vault.leaderCommission) ? `${Number((vault.leaderCommission * 100).toFixed(2))}%` : undefined,
            closedToDeposits: vault.isClosed === true ? true : undefined,
            sourceUrl: `https://app.hyperliquid.xyz/vaults/${vault.vaultAddress}`,
            asOf: vault.asOf
        });
    }
    return Object.keys(out).length ? out : null;
};

/** Firm-specific figures beyond firms.json, keyed by firm name. */
const FIRM_EXTRAS = { 'Vanta Trading': (data) => vantaFigures(data.vanta) };
const firmExtras = (name, data) => FIRM_EXTRAS[name]?.(data) ?? null;

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Finds a visible firm by slug or name, tolerating case, spaces and punctuation. */
const findFirm = (query, firms) => {
    const q = norm(query);
    if (!q) return null;
    const all = visibleFirms(firms);
    return all.find(({ f }) => norm(firmSlug(f)) === q || norm(f.name) === q)
        ?? all.find(({ f }) => norm(f.name).startsWith(q))
        ?? all.find(({ f }) => norm(f.name).includes(q) || (q.length >= 4 && q.includes(norm(f.name))))
        ?? null;
};

const knownFirms = (firms) => visibleFirms(firms).map(({ f }) => firmSlug(f)).join(', ');

const SORTS = {
    split: (f) => -(parseSplit(f.split ?? '')?.max ?? -1),
    account: (f) => -(parseMoney(f.maxAccount) ?? -1),
    price100k: (f) => parsePrice100k(f.price100k) ?? Infinity,
    payoutSpeed: (f) => PAYOUT_TIERS[payoutTier(f)]?.rank ?? 99
};

export const TOOLS = [
    {
        name: 'list_firms',
        title: 'List prop firms',
        description: 'List the prop trading firms compared on Onchain Props, with profit split, max account, $100k price, payout speed, onchain payout verification, chain and review link. Optional filters narrow the list.',
        inputSchema: {
            type: 'object',
            properties: {
                category: { type: 'string', enum: Object.keys(CATEGORIES), description: 'onchain (Hyperliquid and other onchain venues), prediction-markets (Polymarket, Kalshi), or offchain (centralized crypto prop firms).' },
                chain: { type: 'string', description: 'Only firms whose chain/venue mentions this, e.g. "Hyperliquid", "Arbitrum", "Polymarket".' },
                payout: { type: 'string', enum: ['instant', 'within-24h'], description: 'Only firms paying out instantly, or within 24 hours (instant included).' },
                verifiedPayoutsOnly: { type: 'boolean', description: 'Only firms whose payouts are verified onchain.' },
                sortBy: { type: 'string', enum: Object.keys(SORTS), description: 'split and account: highest first; price100k: cheapest first; payoutSpeed: fastest first.' }
            },
            additionalProperties: false
        },
        annotations: { readOnlyHint: true, openWorldHint: false }
    },
    {
        name: 'get_firm',
        title: 'Get one prop firm',
        description: 'Full Onchain Props profile of one firm by name or slug (e.g. "Hypernova", "propr", "vanta-trading"): split, account sizes, price, drawdowns, payout speed and frequency, discount code, links, and onchain payout stats when indexed. Vanta Trading also gets its Bittensor reserve, lifetime buybacks and Hyperliquid vault figures.',
        inputSchema: {
            type: 'object',
            properties: { firm: { type: 'string', description: 'Firm name or slug.' } },
            required: ['firm'],
            additionalProperties: false
        },
        annotations: { readOnlyHint: true, openWorldHint: false }
    },
    {
        name: 'compare_firms',
        title: 'Compare prop firms',
        description: 'Side-by-side profiles of 2 to 6 firms by name or slug, with onchain payout totals where indexed.',
        inputSchema: {
            type: 'object',
            properties: { firms: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 6, description: 'Firm names or slugs.' } },
            required: ['firms'],
            additionalProperties: false
        },
        annotations: { readOnlyHint: true, openWorldHint: false }
    },
    {
        name: 'get_payout_stats',
        title: 'Onchain payout stats',
        description: 'Trader payouts indexed from a firm\'s published payout wallets (24h, 7d, 30d, lifetime), payout count, unique traders paid, reserves and wallet addresses. Without a firm, a summary of every indexed firm.',
        inputSchema: {
            type: 'object',
            properties: { firm: { type: 'string', description: 'Firm name or slug. Omit for all indexed firms.' } },
            additionalProperties: false
        },
        annotations: { readOnlyHint: true, openWorldHint: false }
    },
    {
        name: 'get_recent_payouts',
        title: 'Recent onchain payouts',
        description: 'The latest trader payouts from a firm\'s published payout wallets, newest first: amount, token, chain, recipient wallet, time, and a block explorer link to each transaction so anyone can verify it. Without a firm, the latest payouts across all indexed firms.',
        inputSchema: {
            type: 'object',
            properties: {
                firm: { type: 'string', description: 'Firm name or slug. Omit for all indexed firms.' },
                limit: { type: 'integer', minimum: 1, maximum: 25, description: 'How many payouts to return (default 10, max 25).' },
                minAmount: { type: 'number', minimum: 0, description: 'Only payouts of at least this many USD (stablecoin units).' }
            },
            additionalProperties: false
        },
        annotations: { readOnlyHint: true, openWorldHint: false }
    }
];

class ToolError extends Error {}

const callTool = (name, args, data) => {
    const { firms, payouts, recentPayouts } = data;
    const need = (q) => findFirm(q, firms) ?? (() => { throw new ToolError(`No firm matches "${q}". Known firms: ${knownFirms(firms)}.`); })();
    switch (name) {
    case 'list_firms': {
        let rows = visibleFirms(firms);
        if (args.category) rows = rows.filter((r) => r.category === args.category);
        if (args.chain) rows = rows.filter(({ f }) => norm(f.chain).includes(norm(args.chain)));
        if (args.payout === 'instant') rows = rows.filter(({ f }) => payoutTier(f) === 'instant');
        if (args.payout === 'within-24h') rows = rows.filter(({ f }) => ['instant', 'day'].includes(payoutTier(f)));
        if (args.verifiedPayoutsOnly) rows = rows.filter(({ f }) => f.payoutsVerified === 'Yes');
        if (args.sortBy) {
            const key = SORTS[args.sortBy];
            if (!key) throw new ToolError(`sortBy must be one of: ${Object.keys(SORTS).join(', ')}.`);
            rows = [...rows].sort((a, b) => key(a.f) - key(b.f));
        }
        const keep = ['name', 'slug', 'category', 'bestFor', 'profitSplit', 'maxAccount', 'price100k', 'payoutCategory', 'payoutFrequency', 'payoutsVerifiedOnchain', 'rulesOnchain', 'chain', 'discount', 'reviewUrl'];
        return {
            asOf: firms.lastUpdated,
            count: rows.length,
            firms: rows.map((r) => { const p = profile(r, firms); return omitEmpty(Object.fromEntries(keep.map((k) => [k, p[k]]))); }),
            compareUrl: `${SITE}/compare.html`
        };
    }
    case 'get_firm': {
        const r = need(args.firm);
        const extras = firmExtras(r.f.name, data);
        return { ...profile(r, firms), onchainPayouts: payoutStats(r.f.name, payouts) ?? 'No confirmed onchain payout data yet', ...(extras ? { firmFigures: extras } : {}) };
    }
    case 'compare_firms': {
        if (!Array.isArray(args.firms) || args.firms.length < 2) throw new ToolError('Give at least 2 firms to compare.');
        const rows = [...new Map(args.firms.slice(0, 6).map(need).map((r) => [r.f.name, r])).values()];
        return {
            firms: rows.map((r) => {
                const s = payoutStats(r.f.name, payouts);
                return { ...profile(r, firms), onchainPayouts30dUsd: s?.traderPayoutsUsd?.['30d'] ?? 'No confirmed onchain payout data' };
            }),
            compareUrl: `${SITE}/compare.html`
        };
    }
    case 'get_payout_stats': {
        if (args.firm) {
            const r = need(args.firm);
            return { firm: r.f.name, reviewUrl: `${SITE}/firms/${firmSlug(r.f)}`, ...(payoutStats(r.f.name, payouts) ?? { note: `Onchain Props has no confirmed onchain payout data for ${r.f.name} yet.` }) };
        }
        const visible = new Set(visibleFirms(firms).map(({ f }) => f.name));
        return {
            asOf: payouts?.generatedAt,
            firms: Object.entries(payouts?.firms ?? {}).filter(([n, p]) => visible.has(n) && !hasUnconfirmedWallet(p)).map(([n, p]) => omitEmpty({
                firm: n,
                traderPayouts30dUsd: p.totals?.paidOut?.['30d'],
                traderPayoutsLifetimeUsd: p.totals?.paidOut?.lifetime,
                uniqueTradersPaid30d: p.totals?.uniqueRecipients?.['30d'],
                lastPayout: p.totals?.lastPayout
            }))
        };
    }
    case 'get_recent_payouts': {
        const limit = Math.min(Math.max(Math.trunc(Number(args.limit ?? 10)) || 10, 1), 25);
        const min = Number(args.minAmount ?? 0) || 0;
        if (!recentPayouts?.firms) throw new ToolError(`Recent payouts are unavailable right now. Totals are in get_payout_stats, and each firm's review page links its payout wallets: ${SITE}/compare.html`);
        const indexed = recentPayouts.firms;
        let names;
        if (args.firm) {
            const r = need(args.firm);
            if (!indexed[r.f.name]) throw new ToolError(`Onchain Props has no indexed payouts for ${r.f.name}. Firms with payout data: ${Object.keys(indexed).join(', ') || 'none'}.`);
            names = [r.f.name];
        } else {
            const visible = new Set(visibleFirms(firms).map(({ f }) => f.name));
            names = Object.keys(indexed).filter((n) => visible.has(n));
        }
        const items = names
            .flatMap((n) => indexed[n].payouts.map((p) => ({ firm: n, ...p })))
            .filter((p) => p.amount >= min)
            .sort((a, b) => b.time.localeCompare(a.time))
            .slice(0, limit);
        return {
            ...(args.firm ? { firm: names[0] } : {}),
            asOf: recentPayouts?.asOf,
            count: items.length,
            payouts: items,
            note: 'Trader payouts only, from the last 31 days of indexed transfers. Verify any payout with its txUrl.'
        };
    }
    default:
        return undefined;
    }
};

/** What a tool call was about, for usage analytics: the tool, filters, firms named and result size. */
const callSummary = (name, args, out, isError) => {
    const firmsNamed = [out?.name, out?.firm, ...(Array.isArray(out?.firms) && name === 'compare_firms' ? out.firms.map((f) => f.name) : [])].filter(Boolean);
    const filters = Object.fromEntries(Object.entries(args ?? {})
        .filter(([k, v]) => !['firm', 'firms'].includes(k) && ['string', 'number', 'boolean'].includes(typeof v))
        .map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 60) : v]));
    return {
        tool: name,
        firms: firmsNamed,
        query: [args?.firm, ...(Array.isArray(args?.firms) ? args.firms : [])].filter((v) => typeof v === 'string').map((v) => v.slice(0, 60)),
        filters,
        resultCount: out?.count ?? (Array.isArray(out?.firms) ? out.firms.length : undefined),
        isError
    };
};

const result = (id, r) => ({ jsonrpc: '2.0', id, result: r });
const error = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * Handles one JSON-RPC message.
 * @param {object} msg JSON-RPC request or notification
 * @param {{ firms: object, payouts: object|null, recentPayouts?: object|null, vanta?: { vault?: object, buyback?: object, balance?: object } }} data
 *   parsed firms.json, payouts.json, recent-payouts.json and Vanta's vault.json / buyback.json / balance.json
 * @param {{ onToolCall?: (summary: object) => void, onInitialize?: (params: object) => void }} [hooks] usage callbacks
 * @returns {object|null} the response, or null for a notification
 */
export const handleRpc = (msg, data, hooks = {}) => {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(msg?.id, -32600, 'Invalid Request');
    const isNotification = !('id' in msg);
    if (isNotification) return null;
    const { id, method, params = {} } = msg;
    switch (method) {
    case 'initialize': {
        hooks.onInitialize?.(params);
        const asked = params.protocolVersion;
        return result(id, {
            protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions: INSTRUCTIONS
        });
    }
    case 'ping':
        return result(id, {});
    case 'tools/list':
        return result(id, { tools: TOOLS });
    case 'tools/call': {
        if (!TOOLS.some((t) => t.name === params.name)) return error(id, -32602, `Unknown tool: ${params.name}`);
        try {
            const out = callTool(params.name, params.arguments ?? {}, data);
            hooks.onToolCall?.(callSummary(params.name, params.arguments, out, false));
            return result(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out });
        } catch (e) {
            if (!(e instanceof ToolError)) throw e;
            hooks.onToolCall?.(callSummary(params.name, params.arguments, null, true));
            return result(id, { content: [{ type: 'text', text: e.message }], isError: true });
        }
    }
    case 'resources/list':
        return result(id, { resources: [] });
    case 'prompts/list':
        return result(id, { prompts: [] });
    default:
        return error(id, -32601, `Method not found: ${method}`);
    }
};
