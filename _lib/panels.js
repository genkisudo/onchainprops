/**
 * @file _lib/panels.js
 * Firm detail page GEN blocks: payout tables, cross-checks, live stats panels,
 * meta descriptions, title drift checks, alternatives, and WebPage JSON-LD.
 */
'use strict';

const {
    SITE,
    ORG_ID,
    WEBSITE_ID,
    TWITTER_SITE,
    FIRM_DESC_MAX,
    DAILY_PANEL_FIRMS,
    VERIFIED_LABEL
} = require('./config');
const {
    fmtDate,
    parseSplit,
    parseMoney,
    fmtUsd,
    fmtUsdExact,
    shortAddr,
    lcFirst,
    ucFirst,
    escHtml,
    escAttr,
    decodeEntities,
    firmSlug,
    relFor,
    ldScript,
    capAtWord,
    payoutFrequencyText,
    inject,
    ensureGenMarker,
    ensureGenMarkerBefore,
    offerHtml,
    ctaLink,
    newsletterForm,
    syncFooterDisclaimer
} = require('./helpers');

const FIRM_WEBPAGE_BEGIN = '<!-- GEN:BEGIN firm-webpage -->';
const FIRM_WEBPAGE_END = '<!-- GEN:END firm-webpage -->';

const statRow = (label, value) => `<tr>\n    <th scope="row">${label}</th>\n    <td>${value}</td>\n</tr>`;
const statSub = (html) => `<span class="firm-stats-sub">${html}</span>`;

const statsKit = (days) => {
    const first = days[0], last = days[days.length - 1], W = 200, H = 52, GAP = 1.5, step = W / days.length;
    const short = (iso) => fmtDate(iso).replace(/, \d{4}$/, '');
    const int = (n) => Math.round(n).toLocaleString('en-US');
    const sum = (k) => days.reduce((s, d) => s + d[k], 0);
    const bars = (key, fmt) => {
        const max = Math.max(...days.map((d) => d[key]), 1), peak = days.findIndex((d) => d[key] === max);
        return days.map((d, i) => {
            const h = Math.max((d[key] / max) * (H - 4), 1.5);
            return `<rect class="hn-bar${i === peak ? ' hn-peak' : ''}" style="--i:${i}" x="${(i * step + GAP / 2).toFixed(2)}" y="${(H - h).toFixed(2)}" width="${(step - GAP).toFixed(2)}" height="${h.toFixed(2)}" rx="1"><title>${short(d.date)}: ${fmt(d[key])}</title></rect>`;
        }).join('');
    };
    const line = (key, fmt, id) => {
        const vals = days.map((d) => d[key]), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
        const pts = vals.map((v, i) => [(i + 0.5) * step, 4 + (1 - (v - lo) / span) * (H - 10)]);
        const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
        const hit = days.map((p, i) => `<rect x="${(i * step).toFixed(2)}" y="0" width="${step.toFixed(2)}" height="${H}" fill="transparent"><title>${short(p.date)}: ${fmt(p[key])}</title></rect>`).join('');
        return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".32"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`
            + `<path class="hn-area" d="${d}L${pts[pts.length - 1][0].toFixed(2)} ${H}L${pts[0][0].toFixed(2)} ${H}Z" fill="url(#${id})"/>`
            + `<path class="hn-line" pathLength="1" d="${d}"/>${hit}`;
    };
    const svg = (label, inner) => `<svg class="hn-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escAttr(label)}">${inner}</svg>`;
    const tile = (label, value, sub, chart, delta = '') => `<div class="hn-tile">\n    <div class="hn-tile-top"><span class="hn-label">${label}</span>${delta}</div>\n    <div class="hn-value">${value}</div>\n    <div class="hn-sub">${sub}</div>\n    ${chart}\n</div>`;
    const chip = (text, down = false) => `<span class="hn-delta${down ? ' hn-down' : ''}">${text}</span>`;
    return { short, int, sum, bars, line, svg, tile, chip, first, last };
};

const firmDescription = (f) => {
    const split = /tbc/i.test(f.split) ? 'Profit split TBC' : parseSplit(f.split) ? `${f.split} profit split` : f.split;
    const market = f.chain ? `trading on ${f.chainPhrase}` : `trading ${f.chainPhrase}`;
    const speed = /^(tbc|soon)$/i.test(f.payoutSpeed ?? 'TBC') ? '' : ` Payout speed: ${f.payoutSpeed}.`;
    const verified = { Yes: ' Live onchain analytics tracked.', No: ' No public onchain payout analytics yet.', 'Work in progress': ' Onchain analytics in progress.' }[f.payoutsVerified] ?? '';
    const maxAccount = /^up to/i.test(f.maxAccount) ? lcFirst(f.maxAccount) : f.maxAccount;
    let out = capAtWord(`${f.name} review: ${split}, max account ${maxAccount}.${verified}`, FIRM_DESC_MAX);
    const fits = (t) => out.length + t.length <= FIRM_DESC_MAX;
    if (f.pageHook) {
        let hook = ` ${ucFirst(f.pageHook.trim().replace(/\.$/, ''))}.`;
        while (!fits(hook)) {
            const comma = hook.lastIndexOf(', with ');
            if (comma < 0) { hook = ''; break; }
            hook = `${hook.slice(0, comma)}.`;
        }
        out += hook;
    }
    for (const extra of [` ${ucFirst(market)}.`, speed]) if (extra && fits(extra)) out += extra;
    return out;
};

const titleDrift = (f, title) => {
    const out = [], splitNums = [...f.split.matchAll(/([\d.]+)\s*%/g)].map((m) => m[1]);
    for (const m of title.matchAll(/([\d.]+)\s*%/g)) {
        if (!splitNums.includes(m[1])) out.push(`"${m[0]}" not in split "${f.split}"`);
        else if (/up to/i.test(f.split) && !/up to\s*$/i.test(title.slice(0, m.index))) out.push(`"${m[0]}" should read "up to ${m[0]}" (split is "${f.split}")`);
    }
    const max = parseMoney(f.maxAccount);
    for (const m of title.matchAll(/\$[\d,.]+\s*[kKmM]?\b/g)) {
        if (parseMoney(m[0]) !== max) out.push(`"${m[0]}" doesn't match max account "${f.maxAccount}"`);
    }
    return out;
};

const removeFirmWebPage = (src) => {
    const bi = src.indexOf(FIRM_WEBPAGE_BEGIN), ei = src.indexOf(FIRM_WEBPAGE_END);
    if (bi === -1 || ei === -1 || ei < bi) return src;
    const notes = src.slice(bi + FIRM_WEBPAGE_BEGIN.length, ei).match(/<!-- panel-(?:hash:[a-f0-9]{64}|date:\d{4}-\d{2}-\d{2}) -->/g) ?? [];
    const lineStart = src.lastIndexOf('\n', bi) + 1, indent = src.slice(lineStart, bi);
    let after = ei + FIRM_WEBPAGE_END.length;
    if (src[after] === '\n') after += 1;
    return src.slice(0, lineStart) + (notes.length ? notes.map((n) => indent + n).join('\n') + '\n' : '') + src.slice(after);
};

const stripLoosePanelNotes = (src) => {
    const bi = src.indexOf(FIRM_WEBPAGE_BEGIN), ei = src.indexOf(FIRM_WEBPAGE_END);
    if (bi === -1 || ei === -1 || ei < bi) return src;
    const end = ei + FIRM_WEBPAGE_END.length;
    const drop = (c) => c.replace(/^[ \t]*<!-- panel-(?:hash:[a-f0-9]{64}|date:\d{4}-\d{2}-\d{2}) -->\n/gm, '');
    return drop(src.slice(0, bi)) + src.slice(bi, end) + drop(src.slice(end));
};

const firmWebPageBlock = (urlPath, title, date, hash, panelDate = null) => {
    const script = ldScript({
        '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${SITE}/${urlPath}#webpage`,
        url: `${SITE}/${urlPath}`, name: title, dateModified: date,
        isPartOf: { '@id': WEBSITE_ID }, publisher: { '@id': ORG_ID }
    });
    return hash ? `${script}\n<!-- panel-hash:${hash} -->\n<!-- panel-date:${panelDate || date} -->` : script;
};

const createPanelsBuilder = ({
    allFirms,
    propFirms,
    predictionMarketFirms,
    cryptoPropFirms,
    payouts,
    payoutsState,
    chains,
    balance,
    buyback,
    vault,
    hypernova,
    dune,
    propr,
    defillama,
    foxify,
    detailPath,
    read,
    write,
    firmSitemapLastmod,
    firmPanelDate,
    vantaBuybackHash
}) => {
    const firmPageWarnings = [];

    const checkFeed = (data, label, file, dateKey, maxDays, cmd) => {
        if (!data) { firmPageWarnings.push(`${file} not found — ${label} hidden`); return null; }
        if (data.invalid) { firmPageWarnings.push(`${file} is invalid${data.error ? ` (${data.error})` : ''} — ${label} hidden`); return null; }
        const updated = data[dateKey].slice(0, 10);
        if (Date.now() - Date.parse(data[dateKey]) > maxDays * 86400e3) {
            firmPageWarnings.push(`${label}: ${file} is older than ${maxDays} days (${updated}) — run ${cmd}`);
        }
        return updated;
    };

    const chainUrl = (chain, kind, value) => (chains[chain]?.[kind] ?? '').replace(/\{(address|hash)\}/, value);

    /** Payout-role wallets shown on the site: indexed successfully, not hidden, and with trader payouts. */
    const firmPayoutWallets = (f) => (payouts?.firms?.[f.name]?.wallets ?? [])
        .filter((w) => w.role === 'payout' && w.paidOut && w.lastSuccessAt && w.show !== false && w.payoutCount.lifetime > 0);

    const CHECK_NAMES = {
        selfReport: (f) => `${f.name}'s own payout stats${payouts?.firms?.[f.name]?.checks?.selfReportCounts ? ' (traders plus affiliates)' : ''}`,
        defillama: () => 'DefiLlama (traders plus affiliates)'
    };

    /**
     * One sentence on how our figure compares with the firm's own stats and DefiLlama
     * (payouts.json `checks`); mismatches above the tolerance are also build warnings.
     */
    const firmChecksLine = (f) => {
        const checks = payouts?.firms?.[f.name]?.checks;
        const done = Object.entries(checks ?? {}).filter(([k, c]) => CHECK_NAMES[k] && c?.diffPct != null);
        for (const [k, c] of done) {
            if (!c.ok) firmPageWarnings.push(`${f.name}: onchain payouts differ from ${CHECK_NAMES[k](f)} by ${c.diffPct}% (${c.from}..${c.to}) — check payoutWallets`);
        }
        const ok = done.filter(([, c]) => c.ok);
        if (!ok.length && !done.length) return `<p class="firm-payouts-check">Not independently checked: ${escHtml(f.name)} publishes no daily payout figures we can compare against.</p>`;
        if (!ok.length) {
            const [, first] = done[0];
            const parts = done.map(([k, c]) => `${CHECK_NAMES[k](f)} (${fmtUsd(c.reported)} listed, ${fmtUsd(c.ours)} onchain, ${c.diffPct > 0 ? '+' : ''}${Number(c.diffPct).toFixed(1)}%)`);
            return `<p class="firm-payouts-check">Cross-checked over ${first.days} complete days (${fmtDate(first.from)} to ${fmtDate(first.to)}): differs from ${parts.join(' and ')}.</p>`;
        }
        const [, first] = ok[0];
        const parts = ok.map(([k, c]) => `${CHECK_NAMES[k](f)} within ${Math.abs(c.diffPct).toFixed(1)}%`);
        return `<p class="firm-payouts-check">Cross-checked over ${first.days} complete days (${fmtDate(first.from)} to ${fmtDate(first.to)}): matches ${parts.join(' and ')}.</p>`;
    };

    /** Compact label/value payout table from payouts.json. Several wallets become one comparison table. */
    const firmPayoutsBlock = (f) => {
        const wallets = firmPayoutWallets(f);
        if (!wallets.length) return '';
        const updated = payouts.generatedAt.slice(0, 10);
        if (Date.now() - Date.parse(payouts.generatedAt) > 3 * 86400e3) firmPageWarnings.push(`${f.name}: payouts.json is older than 3 days (${updated}) — run payouts.js`);
        const end = payouts.generatedAt.slice(0, 10);
        const start = new Date(Date.parse(payouts.generatedAt) - 30 * 86400e3).toISOString().slice(0, 10);
        const range = `${fmtDate(start).replace(/, \d{4}$/, '')} – ${fmtDate(end)}`;
        const num = (n) => Number(n).toLocaleString('en-US');
        const tokensOf = (w) => escHtml((w.tokensPaid30d?.length ? w.tokensPaid30d : w.tokens).join('/'));
        const money = (w, n) => `${fmtUsd(n)} ${tokensOf(w)}`;
        const walletLink = (w) => `<a href="${chainUrl(w.chain, 'addressUrl', w.address)}" target="_blank" rel="noopener noreferrer">${shortAddr(w.address)}</a>`;
        const largest = (w) => w.largestPayout30d
            ? `<a href="${chainUrl(w.chain, 'txUrl', w.largestPayout30d.hash)}" target="_blank" rel="noopener noreferrer">${fmtUsd(w.largestPayout30d.amount)}</a>`
            : '—';
        const chainName = (w) => escHtml(chains[w.chain]?.name ?? w.chain);
        const metric = (label, cell) => [label, ...wallets.map(cell)];
        const metrics = [
            metric('Paid (30 days)', (w) => money(w, w.paidOut['30d'])),
            metric('Lifetime', (w) => money(w, w.paidOut.lifetime)),
            metric('Payouts (30 days)', (w) => num(w.payoutCount['30d'])),
            metric('Payouts (lifetime)', (w) => num(w.payoutCount.lifetime)),
            metric('Recipients (30 days)', (w) => num(w.uniqueRecipients['30d'])),
            metric('Recipients (lifetime)', (w) => num(w.uniqueRecipients.lifetime)),
            metric('Median (30 days)', (w) => fmtUsd(w.medianPayout30d)),
            metric('Largest (30 days)', largest)
        ];
        const table = wallets.length === 1
            ? `<table class="firm-stats-table">
    <caption>Paid to traders · ${chainName(wallets[0])}</caption>
    <tbody>
${metrics.map(([label, value]) => `        <tr><th scope="row">${label}</th><td>${value}</td></tr>`).join('\n')}
        <tr><th scope="row">Wallet</th><td>${walletLink(wallets[0])} on ${chainName(wallets[0])}</td></tr>
    </tbody>
</table>`
            : `<div class="firm-stats-scroll">
<table class="firm-stats-table firm-stats-table--compare">
    <caption>Paid to traders, one column per wallet</caption>
    <thead>
        <tr>
            <th scope="col"><span class="visually-hidden">Metric</span></th>
${wallets.map((w) => `            <th scope="col">${walletLink(w)}<span class="firm-stats-sub">${chainName(w)}${w.source === 'inferred' ? ' · inferred sender' : ''}</span></th>`).join('\n')}
        </tr>
    </thead>
    <tbody>
${metrics.map((cells) => `        <tr><th scope="row">${cells[0]}</th>${cells.slice(1).map((v) => `<td>${v}</td>`).join('')}</tr>`).join('\n')}
    </tbody>
</table>
</div>`;
        const notes = [
            `<p class="firm-stats-note">Rolling 30 days, ${range}. Updated <time datetime="${updated}">${fmtDate(updated)}</time>.</p>`,
            `<p class="firm-stats-note">Onchain analytics track observable outflows from published wallets. Unless accounts and deposits are linked onchain, outflows are a public signal — not absolute proof of who controls the receiving wallets.</p>`
        ];
        const inferred = wallets.filter((w) => w.source === 'inferred');
        if (inferred.length) notes.push(`<p class="firm-stats-note">${inferred.map((w) => walletLink(w)).join(', ')} ${inferred.length === 1 ? 'is' : 'are'} inferred from payout transactions. ${escHtml(f.name)} does not publish ${inferred.length === 1 ? 'this address' : 'these addresses'}.</p>`);
        const aff = payouts.firms[f.name].totals?.affiliatePaid?.['30d'] ?? 0;
        if (aff > 0 && f.name !== 'Hypernova') notes.push(`<p class="firm-stats-note">Referral and affiliate commissions, ${range}: <strong>${fmtUsd(aff)}</strong>. Not counted as trader payouts.</p>`);
        if (f.name !== 'Hypernova') notes.push(firmChecksLine(f));
        return `\n<div class="firm-stats-tables">\n${table}\n${notes.join('\n')}\n</div>`;
    };

    const firmStatsBlock = (f, { button = false } = {}) => {
        const pairs = [
            ['Onchain analytics', VERIFIED_LABEL[f.payoutsVerified] ?? f.payoutsVerified ?? 'TBC'],
            ['Rules onchain', f.rulesOnchain ?? 'TBC'],
            ['Payout speed', f.payoutSpeed],
            ['Payout frequency', payoutFrequencyText(f)],
            ['Split', f.split], ['Max account', f.maxAccount], ['Chain', f.chain],
            ['Max leverage', f.maxLeverage], ['Token', f.token],
            ['Country', /^tbc$/i.test(f.country ?? '') ? '' : f.country]
        ].filter(([, v]) => v);
        const items = pairs.map(([k, v]) => `    <span class="firm-meta-item">${k}: <strong>${escHtml(v)}</strong></span>`).join('\n');
        const explorers = [...new Set(firmPayoutWallets(f).map((w) => chains[w.chain]?.explorerName).filter(Boolean))];
        const source = explorers.length ? `\n<p class="firm-verified">Onchain analytics data from ${explorers.join(' and ')}</p>` : '';
        const ctaParts = [];
        if (button) ctaParts.push(ctaLink(f, 'top_cta'));
        if (f.discount) ctaParts.push(`<span class="firm-offer">Discount: ${offerHtml(f)} · <a href="../discount-codes">All codes</a></span>`);
        if (button && relFor(f, f.website).includes('sponsored')) ctaParts.push('<span class="firm-cta-note">Affiliate link</span>');
        if (f.name !== 'Hypernova') ctaParts.push('<span class="firm-cta-note">Independent listing — OnchainProps does not manage user funds or endorse this firm.</span>');
        const cta = ctaParts.length ? `\n<div class="firm-cta">\n    ${ctaParts.join('\n    ')}\n</div>` : '';
        return `<div class="firm-meta">\n${items}\n</div>${source}${firmPayoutsBlock(f)}${cta}`;
    };

    /** Reserve and buyback rows for the Vanta figures table. Ids stay so script.js can refresh the reserve. */
    const firmBuybackBlock = () => {
        const rows = [];
        const reserveAt = balance && !balance.invalid ? checkFeed(balance, 'Vanta reserve row', 'balance.json', 'updatedAt', 7, 'balance.js') : null;
        if (reserveAt) {
            const tao = Number(balance.totalTao).toLocaleString('en-US', { maximumFractionDigits: 2 });
            const px = Number(balance.taoUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const at = `${fmtDate(reserveAt)}, ${balance.updatedAt.slice(11, 16)} UTC`;
            rows.push(statRow('Reserve', `<span id="vanta-reserve-value">${fmtUsdExact(Number(balance.totalUsd))}</span> <span id="vanta-reserve-detail" class="firm-stats-sub">${tao} TAO at $${px} per TAO</span> ${statSub(`As of <time id="vanta-reserve-updated" datetime="${escAttr(balance.updatedAt)}">${at}</time> · <a href="https://taostats.io/account/${escAttr(balance.address)}" target="_blank" rel="noopener noreferrer">Taostats</a>`)}`));
        }
        const updated = checkFeed(buyback, 'Vanta buyback section', 'buyback.json', 'updatedAt', 7, 'buyback.js');
        if (updated) {
            rows.push(statRow('Lifetime buybacks', `${fmtUsdExact(buyback.buybackValueUsd)} ${statSub(`As of <time datetime="${escAttr(buyback.updatedAt)}">${fmtDate(updated)}</time> · <a href="https://www.vantanetwork.io/tokenomics" target="_blank" rel="noopener noreferrer">vantanetwork.io</a>`)}`));
        }
        return rows.join('\n');
    };

    /** Vault rows for the same Vanta figures table. */
    const firmVaultBlock = () => {
        const updated = checkFeed(vault, 'Vanta Hyperliquid vault section', 'vault.json', 'asOf', 7, 'vault.js');
        if (!updated) return '';
        const signed = (n) => (n === null ? 'n/a' : `${n < 0 ? '−' : '+'}${fmtUsdExact(Math.abs(n))}`);
        const link = `https://app.hyperliquid.xyz/vaults/${vault.vaultAddress}`;
        const source = statSub(`As of <time datetime="${escAttr(vault.asOf)}">${fmtDate(updated)}</time> · <a href="${escAttr(link)}" target="_blank" rel="noopener noreferrer">${escHtml(vault.name)}</a> on Hyperliquid${vault.isClosed ? ' · closed to new deposits' : ''}`);
        const items = [
            ['Vault value', `${fmtUsdExact(vault.accountValueUsd)} ${source}`],
            ['PnL all time', signed(vault.pnlAllTimeUsd)],
            ['PnL 30 days', signed(vault.pnl30dUsd)],
            vault.leaderCommission !== null && ['Leader commission', `${Number((vault.leaderCommission * 100).toFixed(2))}%`]
        ].filter(Boolean);
        return items.map(([k, v]) => statRow(k, v)).join('\n');
    };

    const twoPeriodTable = (caption, heads, rows, note) => `<div class="firm-stats-tables">
<div class="firm-stats-scroll">
<table class="firm-stats-table firm-stats-table--compare firm-stats-table--two">
    <caption>${caption}</caption>
    <thead>
        <tr><th scope="col"><span class="visually-hidden">Metric</span></th>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr>
    </thead>
    <tbody>
${rows.map(([label, ...cells]) => `        <tr><th scope="row">${label}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}
    </tbody>
</table>
</div>
<p class="firm-stats-note">${note}</p>
</div>`;

    /** Trading fees and staked tokens, for a `defillamaFees` firm (its adapter has no payout data). */
    const defillamaFeesTable = (f, d) => {
        const s = d.staked, link = `https://defillama.com/protocol/${encodeURIComponent(d.slug)}`;
        return twoPeriodTable('Trading fees · data from DefiLlama', ['30 days', `Since ${fmtDate(d.since)}`], [
            ['Trading fees', fmtUsd(d.last30d.feesUsd), fmtUsd(d.lifetime.feesUsd)]
        ], `Data from <a href="${escAttr(link)}" target="_blank" rel="noopener noreferrer">DefiLlama</a>, not calculated by OnchainProps. 30 days: ${fmtDate(d.from)} to ${fmtDate(d.to)}. DefiLlama takes the trading fees from ${escHtml(f.name)}'s own API. They are not account deposits or trader payouts. DefiLlama also shows ${s.amount.toLocaleString('en-US')} ${escHtml(s.symbol)} staked, worth ${fmtUsd(s.usd)} on ${fmtDate(s.date)}. That is the firm's own token held for stakers, not a payout reserve.`);
    };

    /** Self-reported platform activity from foxify.json. */
    const firmFoxifyActivityBlock = () => {
        const updated = checkFeed(foxify, 'Foxify activity section', 'foxify.json', 'updatedAt', 3, 'foxify.js');
        if (!updated) return '';
        const { month: m, lifetime: l } = foxify, int = (n) => n.toLocaleString('en-US');
        return twoPeriodTable('Platform activity · self-reported by Foxify', ['Past month', 'All time'], [
            ['Trading volume', fmtUsd(m.volumeUsd), l.volumeUsd >= 1e9 ? `$${(l.volumeUsd / 1e9).toFixed(2)}B` : fmtUsd(l.volumeUsd)],
            ['Trades', int(m.trades), int(l.trades)],
            ['Funded journeys', int(m.journeys), int(l.journeys)]
        ], `Self-reported by Foxify through its <a href="https://api.foxify.trade/FoxifyStats" target="_blank" rel="noopener noreferrer">public stats API</a>, not checked by OnchainProps, and not payout data. "Journey" is Foxify's word for a run through its funded levels, as we read its docs; the API does not define it. Updated <time datetime="${escAttr(foxify.updatedAt)}">${fmtDate(updated)}</time>.`);
    };

    /** Fees, payouts and net from defillama.json, for firms with a `payoutChecks.defillama` slug. */
    const firmDefillamaBlock = (f) => {
        if (!checkFeed(defillama, `${f.name} DefiLlama section`, 'defillama.json', 'updatedAt', 3, 'defillama.js')) return '';
        const d = defillama.firms[f.name];
        if (!d) { firmPageWarnings.push(`${f.name}: no figures in defillama.json — DefiLlama section hidden`); return ''; }
        if (Date.now() - Date.parse(d.to) > 4 * 86400e3) firmPageWarnings.push(`${f.name}: DefiLlama figures end ${d.to} — run defillama.js`);
        if (d.staked) return defillamaFeesTable(f, d);
        const net = (t) => {
            const n = t.feesUsd - t.payoutsUsd;
            return `${n < 0 ? '−' : ''}${fmtUsd(Math.abs(n))}`;
        };
        const row = (label, cell) => `        <tr><th scope="row">${label}</th><td>${cell(d.last30d)}</td><td>${cell(d.lifetime)}</td></tr>`;
        const link = `https://defillama.com/protocol/${encodeURIComponent(d.slug)}`;
        return `<div class="firm-stats-tables">
<div class="firm-stats-scroll">
<table class="firm-stats-table firm-stats-table--compare">
    <caption>Fees and payouts · data from DefiLlama</caption>
    <thead>
        <tr><th scope="col"><span class="visually-hidden">Metric</span></th><th scope="col">30 days</th><th scope="col">Lifetime</th></tr>
    </thead>
    <tbody>
${[
            row('Fees collected', (t) => fmtUsd(t.feesUsd)),
            row('Paid to traders and affiliates', (t) => fmtUsd(t.payoutsUsd)),
            row('Fees minus payouts', net)
        ].join('\n')}
    </tbody>
</table>
</div>
<p class="firm-stats-note">Data from <a href="${escAttr(link)}" target="_blank" rel="noopener noreferrer">DefiLlama</a>, not calculated by OnchainProps. 30 days: ${fmtDate(d.from)} to ${fmtDate(d.to)}, complete UTC days. Lifetime starts ${fmtDate(d.since)}, the first day DefiLlama tracks. Payouts include affiliate commissions, so they can differ from the trader-only figures on this page. Fees minus payouts leaves out other income and costs, and does not show reserves or solvency.</p>
</div>`;
    };

    const firmProprBlock = () => {
        const updated = checkFeed(propr, 'Propr stats section', 'propr.json', 'updatedAt', 3, 'propr.js');
        if (!updated) return '';
        const { short, int, sum, bars, line, svg, tile, chip, first, last } = statsKit(propr.days);
        const paid = sum('payoutUsd'), count = sum('payoutCount'), revenue = sum('revenueUsd');
        const fundedPct = ((last.fundedTraders - first.fundedTraders) / first.fundedTraders) * 100;
        const range = `${short(first.date)} to ${short(last.date)}`;
        const tiles = [
            tile('Paid to traders', fmtUsd(paid), `${int(count)} payouts · ${int(propr.uniqueTraders)} traders · <strong>${fmtUsd(paid / propr.uniqueTraders)}</strong> per trader`, svg(`Daily payouts to traders, ${range}`, bars('payoutUsd', fmtUsd))),
            tile('Funded traders', int(last.fundedTraders), `+${int(last.fundedTraders - first.fundedTraders)} in 30 days`, svg(`Funded traders, ${range}`, line('fundedTraders', int, 'pr-g-fund')), chip(`${fundedPct >= 0 ? '▲' : '▼'} ${Math.abs(fundedPct).toFixed(0)}%`, fundedPct < 0))
        ].join('\n');
        return `<section class="hn-stats" aria-label="Propr stats, last 30 days">
    <header class="hn-head"><h3><span class="hn-pulse" aria-hidden="true"></span>Propr, last 30 days</h3><span class="hn-range">${short(first.date)} – ${short(last.date)}</span></header>
    <div class="hn-grid">
${tiles.replace(/^/gm, '        ')}
    </div>
    <p class="hn-foot">Challenge revenue <strong>${fmtUsd(revenue)}</strong> · average payout <strong>${fmtUsd(paid / count)}</strong> · lifetime paid to traders <strong>${fmtUsd(propr.lifetime.payoutsUsd)}</strong></p>
    <p class="hn-source">Source: Propr public stats (<a href="https://www.propr.xyz/transparency" target="_blank" rel="noopener noreferrer">propr.xyz/transparency</a>), refreshed daily. Complete UTC days only. Paid to traders is the trader share (80%) of processed payouts; traders are counted by anonymised payout-feed username. Last updated <time datetime="${escAttr(propr.updatedAt)}">${fmtDate(updated)}</time>.</p>
    <p class="hn-source hn-powered">Powered by Etherscan.io APIs</p>
</section>`;
    };

    /**
     * Hypernova USDC reserves. Balances move many times an hour, so script.js reads them live from
     * Arbitrum on page load (loadLiveReserves); the figures rendered here are the fallback: the newer
     * of the Dune snapshot and the payouts.js snapshot, with its time. Coverage = reserves / average
     * daily trader payouts over the last 7 days (payouts.json); the 30-day flow is the reserve wallet's.
     * @returns {string}
     */
    const hypernovaReservesBlock = () => {
        const firm = payouts?.firms?.Hypernova;
        const wallets = firm?.wallets ?? [];
        const vault = wallets.find((w) => w.role === 'payout' && w.balances?.USDC != null);
        const reserve = wallets.find((w) => w.role === 'reserve');
        if (!vault || !reserve) return '';
        // A payouts.js snapshot is only as fresh as its older wallet (one can fail and keep a stale balance).
        const pOk = reserve.balances?.USDC != null && vault.lastSuccessAt && reserve.lastSuccessAt;
        const pTime = pOk ? [vault.lastSuccessAt, reserve.lastSuccessAt].sort()[0] : null;
        const dTime = dune?.reserves ? dune.updatedAt : null;
        if (!pTime && !dTime) return '';
        const useDune = dTime && (!pTime || dTime > pTime);
        const snap = useDune
            ? { reserve: dune.reserves.treasuryUsd, vault: dune.reserves.vaultUsd, at: dTime }
            : { reserve: reserve.balances.USDC, vault: vault.balances.USDC, at: pTime };
        const perDay = (firm.totals?.paidOut?.['7d'] ?? 0) / 7;
        const total = snap.reserve + snap.vault;
        const days = perDay > 0 ? total / perDay : null;
        const net = (reserve.in30d ?? 0) - (reserve.out30d ?? 0);
        const link = (a) => `https://arbiscan.io/address/${a}`;
        const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
        const atText = `${fmtDate(snap.at.slice(0, 10))}, ${snap.at.slice(11, 16)} UTC`;
        return `<section class="hn-reserves" aria-label="Hypernova USDC reserves" data-live-reserves data-usdc="0xaf88d065e77c8cC2239327C5EDb3A432268e5831" data-per-day="${Math.round(perDay)}">
    <p class="hn-foot"><strong>USDC reserves</strong> <strong data-total>${fmtUsd(total)}</strong> (payout reserve <a href="${link(reserve.address)}" target="_blank" rel="noopener noreferrer" data-wallet="${reserve.address}">${short(reserve.address)}</a> <span data-amount="${reserve.address}">${fmtUsd(snap.reserve)}</span>, payout vault <a href="${link(vault.address)}" target="_blank" rel="noopener noreferrer" data-wallet="${vault.address}">${short(vault.address)}</a> <span data-amount="${vault.address}">${fmtUsd(snap.vault)}</span>)${days != null ? ` · covers <strong data-days>${days.toFixed(1)} days</strong> of payouts at the 7-day average (${fmtUsd(perDay)}/day)` : ''}</p>
    <p class="hn-source"><span data-status>Snapshot as of <time datetime="${escAttr(snap.at)}">${atText}</time>; balances change many times an hour.</span> Reserve wallet, last 30 days: ${fmtUsd(reserve.in30d ?? 0)} in, ${fmtUsd(reserve.out30d ?? 0)} out (net ${net < 0 ? '−' : '+'}${fmtUsd(Math.abs(net))}). Hypernova tops the vault up from the reserve, so a low vault balance alone does not mean payouts stop.</p>
</section>
`;
    };

    /**
     * Hypernova's last 10 trader payouts, newest first. The build renders them from payouts-state.json
     * (payouts.js keeps the last 31 days of transfers); script.js (loadLivePayouts) replaces them with
     * live USDC transfers out of the payout vault read from Arbitrum, skipping the firm's own wallets.
     * Every vault outflow is a requestPayout() trader payout (the indexer's rules show no other kind).
     * @returns {string}
     */
    const hypernovaPayoutTicker = () => {
        const firm = allFirms.find((f) => f.name === 'Hypernova');
        const vault = firm?.payoutWallets?.find((w) => w.role === 'payout' && !w.outflowKind);
        const state = payoutsState?.wallets?.[`${vault?.chain}:${vault?.address}`];
        const items = (state?.recent ?? []).filter((t) => t.kind === 'payout').sort((x, y) => y.ts - x.ts).slice(0, 10);
        if (!vault || !items.length) return '';
        const own = firm.payoutWallets.map((w) => w.address.toLowerCase()).join(',');
        const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
        const fmtAmt = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n >= 100 ? 0 : 2, maximumFractionDigits: n >= 100 ? 0 : 2 })}`;
        const when = (ts) => { const iso = new Date(ts * 1000).toISOString(); return `${fmtDate(iso.slice(0, 10)).replace(/, \d{4}$/, '')}, ${iso.slice(11, 16)} UTC`; };
        const rows = items.map((t) => {
            const hash = t.id.split('::')[0];
            return `        <li><span class="hn-tk-amt">${fmtAmt(t.amount)}</span> <span class="hn-tk-to">to <a href="https://arbiscan.io/address/${t.cp}" target="_blank" rel="noopener noreferrer">${short(t.cp)}</a></span> <a class="hn-tk-time" href="https://arbiscan.io/tx/${hash}" target="_blank" rel="noopener noreferrer"><time datetime="${new Date(t.ts * 1000).toISOString()}">${when(t.ts)}</time></a></li>`;
        }).join('\n');
        return `<section class="hn-ticker" aria-label="Latest Hypernova trader payouts" data-live-payouts data-vault="${vault.address}" data-own="${own}" data-usdc="0xaf88d065e77c8cC2239327C5EDb3A432268e5831">
    <p class="hn-foot"><strong>Latest trader payouts</strong> from the payout vault, each linked to its Arbiscan transaction</p>
    <ol class="hn-tk-list" aria-live="polite">
${rows}
    </ol>
    <p class="hn-source" data-status>As of the last daily index; live payouts load from Arbitrum when JavaScript is on.</p>
</section>
`;
    };

    /** Independent onchain check of Hypernova from our Dune queries (dune.json), reserves first. */
    const firmHypernovaDuneBlock = () => {
        const updated = checkFeed(dune, 'Hypernova Dune section', 'dune.json', 'updatedAt', 3, 'dune.js');
        const reserves = hypernovaReservesBlock() + hypernovaPayoutTicker();
        if (!updated) return reserves;
        const n = (v) => Math.round(v).toLocaleString('en-US');
        const pct = (a, b) => (b ? (a / b) * 100 : 0);
        const p1 = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + '%';
        const f = dune.funnel;
        const source = `<p class="hn-source">Source: Arbitrum contract events and USDC transfers, our <a href="${escAttr(dune.dashboardUrl)}" target="_blank" rel="noopener noreferrer">Dune dashboard</a> (<a href="https://github.com/genkisudo/onchainprops/tree/main/dune/queries" target="_blank" rel="noopener noreferrer">SQL on GitHub</a>), refreshed daily. Evaluations include free promo accounts and ones still running. Last updated <time datetime="${escAttr(dune.updatedAt)}">${fmtDate(updated)}</time>.</p>`;
        if (!f) {
            return `${reserves}<section class="hn-dune" aria-label="Hypernova onchain data from Dune">
    <p class="hn-foot"><strong>Onchain check via Dune:</strong> eval pass rate <strong>${dune.passRatePct}%</strong> (${n(dune.passedEvals)} of ${n(dune.evalAccounts)} evaluations) · ${n(dune.uniqueTraders)} traders · ${fmtUsd(dune.revenueUsd)} lifetime evaluation revenue</p>
    ${source}
</section>`;
        }
        const steps = [
            ['Evaluations', dune.evalAccounts, ''],
            ['Passed', f.fundedAccounts, `${p1(pct(f.fundedAccounts, dune.evalAccounts))}`],
            ['Paid out', f.paidFundedAccounts, `${p1(pct(f.paidFundedAccounts, dune.evalAccounts))} · ${p1(pct(f.paidFundedAccounts, f.fundedAccounts))} of passed`]
        ];
        const rows = steps.map(([label, v, rate]) => {
            const w = Math.max(1.5, pct(v, dune.evalAccounts)).toFixed(1);
            return `<li><span class="hn-fn-label">${label}</span><span class="hn-fn-bar"><span style="width:${w}%"></span></span><span class="hn-fn-n">${n(v)}</span><span class="hn-fn-rate">${rate}</span></li>`;
        }).join('\n        ');
        const per100 = (v) => Math.round(pct(v, dune.evalAccounts));
        return `${reserves}<section class="hn-dune hn-funnel" aria-label="Hypernova evaluation to payout funnel, onchain">
    <p class="hn-foot"><strong>From evaluation to payout</strong>, onchain: of 100 evaluations, about <strong>${per100(f.fundedAccounts)} pass</strong> and <strong>${per100(f.paidFundedAccounts)} get paid</strong></p>
    <ol class="hn-fn">
        ${rows}
    </ol>
    <p class="hn-fn-wallets">By wallet: <strong>${n(f.paidWallets)}</strong> of ${n(f.wallets)} ever paid (${p1(pct(f.paidWallets, f.wallets))}) · <strong>${n(f.upAfterFees)}</strong> (${p1(pct(f.upAfterFees, f.wallets))}) got back more than they paid in fees (${n(f.upAfterListFees)} if free promo accounts count at list price).</p>
    ${source}
</section>`;
    };

    const hypernovaLifetimeUsd = () => (hypernova && !hypernova.invalid ? fmtUsd(hypernova.lifetime.payoutsUsd) : '');
    const firmHypernovaLifetimeBlock = () => {
        if (!hypernova || hypernova.invalid) return '';
        const lt = hypernova.lifetime, n = (v) => Math.round(v).toLocaleString('en-US');
        return `<p>Hypernova's public stats page shows ${fmtUsd(lt.payoutsUsd)} in lifetime payouts to ${n(lt.payoutRecipients)} traders and ${n(lt.fundedUsers)} funded accounts (as of ${fmtDate(hypernova.updatedAt.slice(0, 10))}).</p>`;
    };
    const firmProprLifetimeText = () => !propr || propr.invalid
        ? 'Propr publishes its live payout totals on its transparency page.'
        : `As of ${fmtDate(propr.updatedAt.slice(0, 10))}, Propr's public stats show ${fmtUsd(propr.lifetime.payoutsUsd)} paid to traders across ${Math.round(propr.lifetime.payoutCount).toLocaleString('en-US')} payouts.`;

    const firmAlternatives = (f) => {
        const pool = predictionMarketFirms.includes(f)
            ? predictionMarketFirms
            : cryptoPropFirms.includes(f)
                ? cryptoPropFirms
                : propFirms;
        const rank = (list) => [...list].sort((a, b) => (b.payoutsVerified === 'Yes' ? 1 : 0) - (a.payoutsVerified === 'Yes' ? 1 : 0));
        const picks = [];
        const seen = new Set([f.name]);
        const addFrom = (list) => {
            for (const cand of rank(list)) {
                if (picks.length >= 3) break;
                if (seen.has(cand.name) || cand.hidden || !detailPath(cand)) continue;
                seen.add(cand.name);
                picks.push(cand);
            }
        };
        addFrom(pool);
        if (picks.length < 3) addFrom(propFirms);
        if (!picks.length) return '';
        const cards = picks.map((alt) => {
            const verified = VERIFIED_LABEL[alt.payoutsVerified] ?? alt.payoutsVerified ?? 'TBC';
            return `            <a href="${firmSlug(alt)}" class="alt-card">
                <div class="alt-card-head">
                    <h3>${escHtml(alt.name)}</h3>
                    <span class="alt-chain">${escHtml(alt.chain)}</span>
                </div>
                <dl class="alt-stats">
                    <div><dt>Split</dt><dd>${escHtml(alt.split)}</dd></div>
                    <div><dt>Max account</dt><dd>${escHtml(alt.maxAccount)}</dd></div>
                    <div><dt>Onchain analytics</dt><dd>${escHtml(verified)}</dd></div>
                </dl>
                <span class="alt-cta">Read review <span aria-hidden="true">→</span></span>
            </a>`;
        }).join('\n');
        return `<section class="firm-alternatives container" aria-labelledby="alternatives-heading">
    <div class="alt-header">
        <h2 id="alternatives-heading">Compare Alternatives to ${escHtml(f.name)}</h2>
        <a href="../compare.html" class="alt-all-link">Full comparison guide →</a>
    </div>
    <div class="alt-grid">
${cards}
    </div>
</section>`;
    };

    const firmFooterExtrasBlock = (f) => {
        const slug = firmSlug(f);
        const alts = firmAlternatives(f);
        const nl = `<section class="firm-newsletter container" aria-label="Payout Watch newsletter">
${newsletterForm(`firm-${slug}`, {
            title: `Track <em>${escHtml(f.name)}</em> payouts &amp; rule changes.`,
            lede: `Get a short weekly alert when ${escHtml(f.name)} or another tracked firm changes splits, drawdown rules, or misses a payout window. No shilling.`
        }).replace(/^/gm, '    ')}
</section>`;
        return [alts, nl].filter(Boolean).join('\n');
    };

    const buildFirmPages = () => {
        let n = 0;
        for (const f of allFirms) {
            const p = detailPath(f);
            if (!p) continue;
            const file = `${p}.html`;
            let page = read(file);
            const wantsWebPage = !f.hidden && (DAILY_PANEL_FIRMS.has(f.name) || f.updated != null);
            try {
                const descText = firmDescription(f);
                if (descText.length > FIRM_DESC_MAX) throw new Error(`description is ${descText.length} characters (max ${FIRM_DESC_MAX})`);
                const desc = escAttr(descText);
                const title = decodeEntities(/<title>([^<]*)<\/title>/.exec(page)?.[1] ?? '');
                if (!title) throw new Error('missing <title>');
                const contentDate = wantsWebPage ? firmSitemapLastmod(f) : null;
                if (!wantsWebPage) page = removeFirmWebPage(page);
                page = ensureGenMarker(page, 'firm-twitter', '<meta property="og:image" content="https://onchainprops.xyz/og-image.png">');
                if (contentDate) page = ensureGenMarker(page, 'firm-webpage', '<!-- GEN:END firm-breadcrumb -->');
                page = inject(page, 'firm-description', `<meta name="description"\n    content="${desc}">`);
                page = inject(page, 'firm-og-description', `<meta property="og:description"\n    content="${desc}">`);
                page = inject(page, 'firm-twitter', `<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:site" content="${TWITTER_SITE}">\n<meta name="twitter:title" content="${escAttr(title)}">\n<meta name="twitter:description"\n    content="${desc}">\n<meta name="twitter:image" content="${SITE}/og-image.png">`);
                page = inject(page, 'firm-stats', firmStatsBlock(f, { button: !page.includes('class="firm-aside"') }));
                page = inject(page, 'firm-breadcrumb', ldScript({
                    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
                    itemListElement: [
                        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
                        { '@type': 'ListItem', position: 2, name: 'Compare', item: `${SITE}/compare.html` },
                        { '@type': 'ListItem', position: 3, name: `${f.name} Review`, item: `${SITE}/${p}` }
                    ]
                }));
                if (contentDate) {
                    const hash = f.name === 'Vanta Trading' ? vantaBuybackHash() : null;
                    page = inject(page, 'firm-webpage', firmWebPageBlock(p, title, contentDate, hash, hash ? firmPanelDate(f, page) : null));
                    page = stripLoosePanelNotes(page);
                }
                if (f.name === 'Vanta Trading') {
                    page = inject(page, 'firm-buyback', firmBuybackBlock());
                    page = inject(page, 'firm-hl-vault', firmVaultBlock());
                }
                if (f.name === 'Propr') {
                    page = inject(page, 'firm-propr-stats', firmProprBlock());
                    page = inject(page, 'firm-propr-lifetime', firmProprLifetimeText(), 'inline');
                }
                if (f.name === 'Hypernova') {
                    page = inject(page, 'firm-hypernova-dune', firmHypernovaDuneBlock());
                    page = inject(page, 'firm-hypernova-lifetime', firmHypernovaLifetimeBlock());
                }
                if (f.name === 'FUNDED by FOXIFY') {
                    page = ensureGenMarkerBefore(page, 'firm-foxify-activity', '<div class="firm-detail-content">');
                    page = inject(page, 'firm-foxify-activity', firmFoxifyActivityBlock());
                }
                if (f.payoutChecks?.defillama || f.defillamaFees) {
                    page = ensureGenMarkerBefore(page, 'firm-defillama', '<div class="firm-detail-content">');
                    page = inject(page, 'firm-defillama', firmDefillamaBlock(f));
                }
                page = ensureGenMarkerBefore(page, 'firm-footer-extras', '</main>');
                page = inject(page, 'firm-footer-extras', firmFooterExtrasBlock(f));
                page = syncFooterDisclaimer(page, '../');
            } catch (e) {
                throw new Error(`${file}: ${e.message} — ensure required GEN markers exist (see firms/hypernova.html)`);
            }
            const title = decodeEntities(/<title>([^<]*)<\/title>/.exec(page)?.[1] ?? '');
            for (const w of titleDrift(f, title)) firmPageWarnings.push(`${file} <title>: ${w}`);
            if (!f.lastVerified) firmPageWarnings.push(`${f.name}: no lastVerified date in firms.json`);
            write(file, page);
            n++;
        }
        return n;
    };

    return {
        firmPageWarnings,
        firmPayoutWallets,
        hypernovaLifetimeUsd,
        buildFirmPages
    };
};

module.exports = { createPanelsBuilder };
