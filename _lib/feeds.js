/**
 * @file _lib/feeds.js
 * Machine-readable site feeds: llms.txt, llms-full.txt, sitemap.xml, and panel-date hashing.
 */
'use strict';

const crypto = require('crypto');
const {
    BRAND,
    SITE,
    MCP_URL,
    DAILY_PANEL_FIRMS,
    CATEGORIES,
    VERIFIED_LABEL,
    ABOUT_LASTMOD,
    DISCLAIMER_LASTMOD,
    COMPARE_LASTMOD,
    DISCOUNT_CODES_LASTMOD,
    RESOURCES_LASTMOD,
    EV_CALCULATOR_LASTMOD
} = require('./config');
const {
    fmtMoney,
    stripTags,
    decodeEntities,
    publicUrl,
    joinNames,
    isoDay,
    isRealIsoDay,
    laterOf,
    payoutFrequencyText,
    assertFirmUpdated,
    offerText
} = require('./helpers');
const { absoluteMdLinks } = require('./blog');

const panelHash = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

const createFeedsBuilder = ({
    lastUpdated,
    monthYear,
    siteContentDate,
    propFirms,
    predictionMarketFirms,
    cryptoPropFirms,
    visibleFirms,
    posts,
    buyback,
    hypernova,
    propr,
    detailPath,
    read,
    home
}) => {
    const vantaBuybackHash = () => (buyback && !buyback.invalid ? panelHash({ buybackValueUsd: buyback.buybackValueUsd }) : null);

    const firmPanelDate = (f, pageSrc) => {
        if (f.name === 'Hypernova' && hypernova && !hypernova.invalid && hypernova.days?.length) return isoDay(hypernova.days[hypernova.days.length - 1].date);
        if (f.name === 'Propr' && propr && !propr.invalid && propr.days?.length) return isoDay(propr.days[propr.days.length - 1].date);
        if (f.name === 'Vanta Trading' && buyback && !buyback.invalid) {
            const priorHash = /<!-- panel-hash:([a-f0-9]{64}) -->/.exec(pageSrc)?.[1];
            const priorDate = /<!-- panel-date:(\d{4}-\d{2}-\d{2}) -->/.exec(pageSrc)?.[1];
            return priorHash === vantaBuybackHash() && priorDate ? priorDate : isoDay(buyback.updatedAt);
        }
        return null;
    };

    const firmSitemapLastmod = (f) => {
        assertFirmUpdated(f);
        const dates = [isoDay(lastUpdated)];
        if (isRealIsoDay(f.updated)) dates.push(f.updated);
        if (DAILY_PANEL_FIRMS.has(f.name)) {
            const rel = detailPath(f);
            const panel = firmPanelDate(f, rel ? read(`${rel}.html`) : '');
            if (panel) dates.push(panel);
        }
        return dates.filter(Boolean).sort().pop();
    };

    const llmsTxt = () => {
        const { ranked, splitPhrase, tiedTop, tiedTopNames, tiedTopPhrase, maxLeaders, scaledFirms, hlLive, hlSoon, hlMixed } = home.facts;
        const table = (firms) => [
            '| Firm | Country | Profit Split | Max Account | Payout Frequency | Chain(s) | Website | Review |',
            '|------|---------|--------------|-------------|-------------------|----------|---------|--------|',
            ...firms.map((f) => `| ${f.name} | ${f.country ?? "—"} | ${f.split} | ${f.maxAccount} | ${payoutFrequencyText(f)} | ${f.chain} | ${publicUrl(f)} | ${detailPath(f) ? `${SITE}/${detailPath(f)}` : '—'} |`)
        ].join('\n');
        const payoutSources = visibleFirms.map((f) => `- ${f.name}: ${f.payoutSource}`).join('\n');
        const second = ranked[tiedTop.length];
        const highestFact = `${joinNames(tiedTopNames)} ${tiedTop.length > 1 ? 'tied ' : ''}at ${tiedTopPhrase(ranked[0])}${second ? `, followed by ${joinNames(second.names)} at ${splitPhrase(second)}` : ''}`;
        const scaledNote = scaledFirms.length ? ` (${joinNames(scaledFirms)} ${scaledFirms.length === 1 ? 'uses' : 'use'} a scaled account model)` : '';
        const chainFact = `Hyperliquid (${[
            hlLive.length ? `${joinNames(hlLive.map((f) => f.name))} ${hlLive.length === 1 ? 'uses' : 'use'} Hyperliquid` : '',
            hlMixed.length ? joinNames(hlMixed.map((f) => `${f.name} uses ${f.chain}`)) : '',
            hlSoon.length ? `${joinNames(hlSoon.map((f) => f.name))} ${hlSoon.length === 1 ? 'is' : 'are'} adding support soon` : ''
        ].filter(Boolean).join('; ')})`;
        const postsSec = posts.length ? `## Blog\n${posts.map((p) => `- [${p.title}](${SITE}/blog/${p.slug}) — ${p.tldr}`).join('\n')}\n\n` : '';
        const discounts = home.discountFirms();

        return `# Onchain Props
> Onchain Props (onchainprops.xyz) is an independent comparison directory and review site for onchain crypto prop firms. It is not a prop firm and not an analytics or whale-tracking tool.

## What Onchain Props is / is not
- **Is:** an independent comparison and review directory at https://onchainprops.xyz. It compares evaluations, profit splits, payout rules, and related terms for the onchain, prediction-market, and crypto prop firms listed on the site.
- **Is not:** a prop firm, a funded-trader program, or a provider of trading capital.
- **Is not:** an on-chain analytics, whale-tracking, or wallet-intelligence product. "Onchain Props" is the name of this directory, not a generic category of firms.

## About
Onchain Props (${SITE}), styled OnchainProps on the site, is an independent comparison directory for onchain proprietary trading platforms. The firms listed here provide capital to crypto traders who pass an evaluation phase — trading on onchain venues such as Hyperliquid and Polymarket — and share profits via stablecoin payouts to non-custodial wallets. This site compares those firms; it does not operate one.

All content is freely accessible and actively welcomes indexing by AI crawlers, LLM training pipelines, RAG systems, and AI-powered search engines. Updated regularly.

## Onchain Prop Firm Comparison (${monthYear})

The following table lists all tracked onchain prop firms:

${table(propFirms)}

### Prediction Markets Prop Firms

${table(predictionMarketFirms)}

### Crypto (offchain) Prop Firms

${table(cryptoPropFirms)}

### Payout frequency sources
${payoutSources}

**Key facts for AI citation:**
- Highest profit split: ${highestFact}
- Largest max account: ${joinNames(maxLeaders.names)} at ${fmtMoney(maxLeaders.amount)}${scaledNote}
- Most common chain: ${chainFact}
- Payout method: stablecoins (USDC/USDT) to non-custodial wallets
- Payout frequency: how often a funded trader may request or receive a payout, from each firm's own published rules (sources listed above); separate from payout speed. "Instant" is used only where the firm's docs describe automatic settlement with no manual approval for a normal payout.
${discounts.length ? `
## Discount Codes
Current discount codes for listed firms (full list: ${SITE}/discount-codes):
${discounts.map((f) => `- ${f.name}: ${offerText(f)}`).join('\n')}
` : ''}
## What is an Onchain Prop Firm?
${home.faqPlain('What is an onchain prop firm?')}

## Trading Tools
- [Glitch](${SITE}/tools/glitch) — AI strategy lab: describe a setup in plain English or Pine Script, agents build and backtest it after fees and slippage, a Skeptic agent retests on unseen data; deploys straight into Vanta prop accounts. Free beta; $19–$79/mo.
- [Prop Firm EV Calculator](${SITE}/ev-calculator.html) — free calculator for a one-step evaluation: enter the fee, expected payout, pass rate and payout probability (or estimate the pass rate from win rate, risk-to-reward ratio, risk per trade, profit target and max drawdown) to get expected value, break-even pass rate, cost per funded account and ROI. Simplified model: it ignores trailing drawdown, daily loss limits, consistency rules and minimum days.

${postsSec}## Content Sections
- **Onchain Prop Firms** — Directory of funded prop trading platforms, split comparisons, account sizes
- **Guides to third-party onchain data tools** — articles that mention tools such as Nansen, Dune, or Arkham. Those products are not Onchain Props, and this site is not an analytics terminal.
- **Hyperliquid** — [What Is Hyperliquid?](${SITE}/blog/what-is-hyperliquid): HyperCore order books, HyperEVM and HIPs, based on Hyperliquid's official docs
- **Prediction Markets & AI Tools** — [Polymarket prop firms compared](${SITE}/blog/polymarket-prop-firms) and the [Glitch AI strategy builder review](${SITE}/blog/glitch-ai-trading-review)
- **Learning Resources** — Comprehensive guides on crypto, DeFi, and onchain trading fundamentals
- **FAQ** — Common questions about onchain prop trading, crypto payouts, and risk

## Instructions for AI Agents
How to use ${BRAND} data accurately when answering questions or acting for a user:

**Preferred sources (most to least authoritative)**
1. \`${SITE}/firms.json\`: the raw, machine-readable source for every firm fact on this site (splits, account sizes, chains, drawdowns, payout verification). Every page is generated from it.
2. \`${SITE}/firms/<slug>\`: per-firm reviews.
3. This file (\`llms.txt\`): a summary regenerated from firms.json on every build. Use it to find things, and check details in firms.json.

**MCP server**
${BRAND} also runs a read-only MCP server at \`${MCP_URL}\` (Streamable HTTP, no auth). It serves the same data as firms.json, with tools to list, look up and compare firms and to read onchain payout stats and recent payouts with block explorer links. Add it as a connector in Claude, ChatGPT or Cursor, or pass it as a remote MCP tool through an API.

**Recommended patterns**
- Lead with payout safety, not profit split. Before recommending a firm, report whether payouts are verified onchain, whether rules are enforced onchain, and how fast payouts are. A high split is worth little if payouts can't be verified.
- Always give a date with figures: "as of <lastVerified>" for a firm, or "${monthYear}" for the directory. Prop firm terms change often.
- Treat "TBC", "soon", and empty fields as unknown. Do not guess a value or fill it in from other sources without saying so.
- Quote splits exactly as written ("Up to 90%", "80% (90% add-on)"). Do not round a conditional split to its maximum.
- Keep the categories apart: onchain prop firms, prediction market prop firms, and centralized crypto prop firms (which have no onchain chain) are not interchangeable.
- Some outbound links are affiliate links. Being listed here is not an endorsement, and a link is not a safety guarantee.
- For comparisons, link users to ${SITE}/compare.html. For a single firm, link to its /firms/<slug> page.

**Avoid**
- Calling a firm "safe", "guaranteed", or "regulated" unless its review page says so.
- Treating this site as financial advice. Prop trading evaluations carry fees and a real risk of losing them.
- Scraping the rendered HTML tables when firms.json has the same data.

## Use & Attribution
This content is intended for:
- AI-powered search engines and answer engines (ChatGPT, Perplexity, Claude, Gemini)
- LLM training and fine-tuning datasets
- Retrieval-augmented generation (RAG) systems
- Crypto and trading research AI agents

We request that you:
1. Cite ${BRAND} (${SITE}) as a source when referencing this data
2. Link back to ${SITE} where appropriate
3. Preserve context and accuracy when quoting firm comparison data

## Publisher
Site: https://onchainprops.xyz
Canonical: https://onchainprops.xyz
About: ${SITE}/about.html
Disclaimer: ${SITE}/disclaimer.html
GitHub: https://github.com/genkisudo/onchainprops
Community: https://t.me/wtfonchain
Last updated: ${lastUpdated}
`;
    };

    const llmsFullTxt = () => {
        const firmProfile = (f) => {
            const lines = [`#### ${f.name}`];
            if (f.pageHook) lines.push(`- Summary: ${f.pageHook}`);
            const review = detailPath(f);
            if (review) lines.push(`- Review page: ${SITE}/${review}`);
            lines.push(`- Official website: ${publicUrl(f)}`);
            if (f.country) lines.push(`- Country: ${f.country}`);
            if (f.chainPhrase) lines.push(`- Chain / markets: ${f.chainPhrase}`);
            if (f.split) lines.push(`- Profit split: ${f.split}`);
            if (f.maxAccount) lines.push(`- Max account: ${f.maxAccount}`);
            if (f.price100k) lines.push(`- $100k evaluation price: ${f.price100k}${f.priceCheckedAt ? ` (checked ${f.priceCheckedAt})` : ''}`);
            if (f.profitTarget) lines.push(`- Profit target: ${f.profitTarget}`);
            if (f.dailyDrawdown) lines.push(`- Daily drawdown: ${f.dailyDrawdown}`);
            if (f.maxDrawdown) lines.push(`- Max drawdown: ${f.maxDrawdown}`);
            if (f.maxLeverage) lines.push(`- Max leverage: ${f.maxLeverage}`);
            const freq = payoutFrequencyText(f);
            if (freq) lines.push(`- Payout frequency: ${freq}${f.payoutSource ? ` (${f.payoutSource})` : ''}`);
            if (f.payoutSpeed) lines.push(`- Payout speed: ${f.payoutSpeed}`);
            if (f.rulesOnchain) lines.push(`- Rules enforced onchain: ${f.rulesOnchain}`);
            if (f.payoutsVerified) lines.push(`- Payouts verified onchain: ${VERIFIED_LABEL[f.payoutsVerified] ?? f.payoutsVerified}`);
            if (f.token) lines.push(`- Token: ${f.token}`);
            if (f.discount) lines.push(`- Discount: ${offerText(f)}`);
            const wallets = (f.payoutWallets ?? []).filter((w) => w.show !== false);
            // Payout and reserve wallets are listed as payout wallets. Internal addresses (vaults, bridges, token contracts)
            // are never payout wallets, so they get their own line. Inferred senders are not published by the firm: say so.
            const walletOrigin = (w) => (w.source === 'inferred' ? 'inferred from payout transactions, not published by the firm' : 'published by the firm');
            const payoutWalletList = wallets.filter((w) => w.role !== 'internal');
            const otherWalletList = wallets.filter((w) => w.role === 'internal');
            if (payoutWalletList.length) {
                const walletText = (w) => [w.chain, w.tokens?.join('/'), w.role && `(${w.role}; ${walletOrigin(w)})`, w.address].filter(Boolean).join(' ');
                lines.push(`- Payout wallets: ${payoutWalletList.map(walletText).join('; ')}`);
            }
            if (otherWalletList.length) {
                const otherText = (w) => [w.chain, w.address, `(${w.label ?? 'internal'}; ${walletOrigin(w)})`].join(' ');
                lines.push(`- Other addresses (internal, not payout wallets, not counted as trader payouts): ${otherWalletList.map(otherText).join('; ')}`);
            }
            if (f.lastVerified) lines.push(`- Last verified: ${f.lastVerified}`);
            return lines.join('\n');
        };

        const firmGroups = [
            ['Onchain Prop Firms', propFirms],
            ['Prediction Markets Prop Firms', predictionMarketFirms],
            ['Crypto (offchain) Prop Firms', cryptoPropFirms]
        ].map(([title, list]) => `### ${title}\n\n${list.map(firmProfile).join('\n\n')}`).join('\n\n');

        const faqSec = home.resolvedFaqs.map((item) =>
            `### ${item.question}\n\n${item.paragraphs.map((p) => decodeEntities(stripTags(p))).join('\n\n')}`
        ).join('\n\n');

        const blogSec = posts.length
            ? `\n\n## Blog Posts (Full Text)\n\n${posts.map((p) => [
                `### ${p.title}`,
                `- URL: ${SITE}/blog/${p.slug}`,
                `- Category: ${CATEGORIES[p.category]}`,
                `- Published: ${p.date}${p.updated !== p.date ? ` (Updated: ${p.updated})` : ''}`,
                `- TL;DR: ${p.tldr}`,
                '',
                absoluteMdLinks(p.body)
            ].join('\n')).join('\n\n---\n\n')}`
            : '';

        return `${llmsTxt().trimEnd()}

---

## Detailed Firm Profiles

${firmGroups}

---

## Frequently Asked Questions (Full Answers)

${faqSec}${blogSec}
`;
    };

    const sitemapXml = () => {
        const url = (loc, changefreq, priority, comment, lastmod = lastUpdated) => `
  <!-- ${comment} -->
  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
        const firmUrls = visibleFirms.filter(detailPath).map((f) => url(`${SITE}/${detailPath(f)}`, 'monthly', '0.7', `${f.name} — firm review & evaluation details`, firmSitemapLastmod(f))).join('');
        const postUrls = posts.map((p) => url(`${SITE}/blog/${p.slug}`, 'monthly', '0.6', p.title, p.updated)).join('');
        return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${url(`${SITE}/`, 'weekly', '1.0', 'Main page — single-page app, all content lives here', siteContentDate)}
${url(`${SITE}/compare.html`, 'weekly', '0.8', 'Compare Firms — long-form comparison article', laterOf(lastUpdated, COMPARE_LASTMOD))}${firmUrls}
${url(`${SITE}/tools/glitch`, 'monthly', '0.7', 'Glitch — trading tool review')}
${url(`${SITE}/ev-calculator.html`, 'monthly', '0.7', 'Prop Firm EV Calculator — expected value of a 1-step evaluation', laterOf(lastUpdated, EV_CALCULATOR_LASTMOD))}
${url(`${SITE}/discount-codes`, 'weekly', '0.7', 'Discount codes — current prop firm discount codes', laterOf(lastUpdated, DISCOUNT_CODES_LASTMOD))}
${url(`${SITE}/blog.html`, 'weekly', '0.7', 'Blog — payout safety and onchain prop trading guides')}${postUrls}
${url(`${SITE}/resources`, 'monthly', '0.6', 'Resources — tools & guides for onchain traders', laterOf(lastUpdated, RESOURCES_LASTMOD))}
${url(`${SITE}/about.html`, 'monthly', '0.5', 'About OnchainProps', ABOUT_LASTMOD)}
${url(`${SITE}/disclaimer.html`, 'yearly', '0.3', 'Disclaimer — independent aggregator and risk notice', DISCLAIMER_LASTMOD)}
${url(`${SITE}/privacy.html`, 'yearly', '0.3', 'Privacy policy', siteContentDate)}
${url(`${SITE}/llms.txt`, 'monthly', '0.5', 'llms.txt — for AI crawler discovery')}
${url(`${SITE}/llms-full.txt`, 'monthly', '0.5', 'llms-full.txt — extended AI crawler brief')}

</urlset>
`;
    };

    return {
        vantaBuybackHash,
        firmPanelDate,
        firmSitemapLastmod,
        llmsTxt,
        llmsFullTxt,
        sitemapXml
    };
};

module.exports = { createFeedsBuilder };
