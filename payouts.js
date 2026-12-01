#!/usr/bin/env node
/**
 * @file payouts.js
 * Incremental onchain payout indexer. Fetches new stablecoin transfers for every firm
 * wallet in firms.json (`payoutWallets`), keeps per-wallet state in payouts-state.json,
 * and derives payouts.json. Zero dependencies (Node 18+ global fetch).
 *
 *   ETHERSCAN_API_KEY=... HELIUS_API_KEY=... node payouts.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DAY = 86400;
const RECENT_DAYS = 31;
const CHECK_TOLERANCE = 0.03;
const EVENT_INDEX_VERSION = 2;
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (n) => Math.round(n * 100) / 100;
const isoDay = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);
const norm = (a) => (/^0x[0-9a-f]{40}$/i.test(a ?? '') ? a.toLowerCase() : a ?? '');
const shortKey = (a) => (a.startsWith('0x') ? a.slice(2, 6) + a.slice(-4) : a.slice(0, 4) + a.slice(-4));
const sumBy = (xs, f = (x) => x) => round2(xs.reduce((s, x) => s + f(x), 0));
const median = (xs) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const units = (raw, decimals) => {
    const v = BigInt(raw === '0x' || raw === '' ? 0 : raw);
    const scale = 10n ** BigInt(decimals);
    return Number(v / scale) + Number(v % scale) / Number(scale);
};
const pool = async (items, limit, fn) => {
    const q = [...items];
    await Promise.all(Array.from({ length: Math.min(limit, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
};

/** Shared JSON-RPC client with URL rotation and retry. */
const rpcClient = (urls, { fetchImpl = fetch, delay = 150, attempts = 6 } = {}) => {
    let idx = 0;
    return async (method, params, { requireResult = false } = {}) => {
        let lastErr;
        for (let a = 1; a <= attempts; a++) {
            const url = urls[idx % urls.length];
            if (delay) await sleep(delay * a);
            try {
                const res = await fetchImpl(url, {
                    method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
                });
                const body = await res.json();
                if (!body.error && (!requireResult || body.result != null)) return body.result;
                lastErr = new Error(`${method}: ${JSON.stringify(body.error ?? 'null result')}`);
            } catch (e) { lastErr = e; }
            idx++;
            if (!delay && a < attempts) await sleep(300 * a);
        }
        throw lastErr;
    };
};

// -----------------------------------------
// Contract payout events & Providers
// -----------------------------------------

const word = (hex, i) => hex.slice(2 + 64 * i, 2 + 64 * (i + 1));
const wordAddr = (hex, i) => '0x' + word(hex, i).slice(24);
const EVENTS = {
    // Propr PayoutEvent: reason 1 = trader payout, 2 = affiliate, other = otherOut
    proprPayout: {
        topic0: '0x1adedce83ef089c73bed3c3c8f8d0645e65fecd86c642dfb1564bf5a4465e93d',
        decode: (log) => {
            const r = parseInt(log.topics[1], 16);
            return {
                kind: r === 1 ? 'payout' : r === 2 ? 'affiliate' : 'otherOut',
                token: wordAddr(log.data, 1), raw: '0x' + word(log.data, 2),
                from: wordAddr(log.data, 3), to: wordAddr(log.data, 4)
            };
        }
    }
};

/** Etherscan V2 (free plan: 3 calls/sec, 10k rows per query window). */
const etherscanProvider = (chain, { key = process.env.ETHERSCAN_API_KEY, fetchImpl = fetch, delay = 400 } = {}) => {
    const call = async (params) => {
        if (!key) throw new Error('ETHERSCAN_API_KEY is not set');
        const qs = new URLSearchParams({ chainid: String(chain.chainId), ...params, apikey: key });
        for (let a = 1; a <= 5; a++) {
            await sleep(delay);
            const res = await fetchImpl(`https://api.etherscan.io/v2/api?${qs}`);
            if (!res.ok) throw new Error(`Etherscan HTTP ${res.status}`);
            const body = await res.json();
            if (body.status === '1') return body.result;
            if (/no (transactions|records) found/i.test(body.message)) return [];
            if (/rate limit/i.test(String(body.result))) { await sleep(1000 * a); continue; }
            throw new Error(`Etherscan ${params.action}: ${body.message} — ${body.result}`);
        }
        throw new Error(`Etherscan ${params.action}: still rate limited after 5 attempts`);
    };

    const tokenTransfers = async (address, token, start, end) => {
        const all = [];
        for (;;) {
            const batch = [];
            for (let page = 1; page <= 10; page++) {
                const rows = await call({
                    module: 'account', action: 'tokentx', address, contractaddress: token.address,
                    startblock: String(start), endblock: String(end), sort: 'asc', page: String(page), offset: '1000'
                });
                batch.push(...rows);
                if (rows.length < 1000) break;
            }
            all.push(...batch);
            if (batch.length < 10000) return all;
            const last = Number(batch[batch.length - 1].blockNumber);
            if (last <= start) throw new Error(`${address}: more than 10000 transfers in block ${last}`);
            start = last;
        }
    };

    const eventLogs = async (address, topic0, start, end) => {
        const all = new Map();
        for (;;) {
            const rows = await call({ module: 'logs', action: 'getLogs', address, topic0, fromBlock: String(start), toBlock: String(end), page: '1', offset: '1000' });
            let added = 0;
            for (const r of rows) {
                const k = `${r.transactionHash}:${parseInt(r.logIndex, 16)}`;
                if (!all.has(k)) { all.set(k, r); added++; }
            }
            if (!rows.length || !added) {
                if (rows.length >= 1000) throw new Error(`${address}: more than 1000 events in block ${start}`);
                return [...all.values()];
            }
            start = Math.max(...rows.map((r) => parseInt(r.blockNumber, 16)));
        }
    };

    return {
        async fetchNew(w, cursor) {
            const head = Number(await call({ module: 'block', action: 'getblocknobytime', timestamp: String(Math.floor(Date.now() / 1000)), closest: 'before' }));
            const start = cursor == null ? 0 : Math.max(0, cursor - chain.marginBlocks);
            const rows = new Map();
            if (w.event) {
                const ev = EVENTS[w.event];
                if (!ev) throw new Error(`unknown event "${w.event}"`);
                const bySym = new Map(w.tokens.map((sym) => [norm(chain.tokens[sym].address), sym]));
                for (const log of await eventLogs(w.address, ev.topic0, start, head)) {
                    const e = ev.decode(log);
                    const sym = bySym.get(norm(e.token));
                    if (!sym) continue;
                    const id = `${log.transactionHash}:${parseInt(log.logIndex, 16)}`;
                    rows.set(id, { id, hash: log.transactionHash, ts: parseInt(log.timeStamp, 16), from: norm(e.from), to: norm(e.to), amount: units(e.raw, chain.tokens[sym].decimals), token: sym, kind: e.kind });
                }
                return { rows: [...rows.values()], cursor: head };
            }
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                const seen = new Map();
                for (const t of await tokenTransfers(w.address, token, start, head)) {
                    if (norm(t.contractAddress) !== norm(token.address)) continue;
                    const base = `${t.hash}:${t.logIndex ?? ''}:${norm(t.from)}:${norm(t.to)}:${t.value}`;
                    const dup = t.logIndex != null ? 0 : (seen.get(base) ?? 0);
                    if (t.logIndex == null) seen.set(base, dup + 1);
                    const id = dup ? `${base}#${dup}` : base;
                    rows.set(id, { id, hash: t.hash, ts: Number(t.timeStamp), from: norm(t.from), to: norm(t.to), amount: units(t.value, token.decimals), token: sym });
                }
            }
            return { rows: [...rows.values()], cursor: head };
        },
        txMeta: (hashes) => rpcTxMeta(chain.rpcUrls, hashes, { fetchImpl }),
        async balances(w) {
            const out = {};
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                out[sym] = round2(units(await call({ module: 'account', action: 'tokenbalance', contractaddress: token.address, address: w.address, tag: 'latest' }), token.decimals));
            }
            return out;
        }
    };
};

/** Public JSON-RPC with eth_getLogs (Base). Block timestamps are fetched concurrently. */
const rpcProvider = (chain, { fetchImpl = fetch, delay = 150 } = {}) => {
    const call = rpcClient(chain.rpcUrls, { fetchImpl, delay });
    const hex = (n) => '0x' + n.toString(16);
    const topic = (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0');

    return {
        async fetchNew(w, cursor) {
            const head = parseInt(await call('eth_blockNumber', []), 16);
            const start = cursor == null
                ? Math.max(w.startBlock ?? 0, head - (chain.maxBackfillBlocks ?? head))
                : Math.max(0, cursor - chain.marginBlocks);
            const logs = [];
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                for (let lo = start; lo <= head; lo += chain.maxRange) {
                    const hi = Math.min(head, lo + chain.maxRange - 1);
                    for (const topics of [[TRANSFER_TOPIC, topic(w.address)], [TRANSFER_TOPIC, null, topic(w.address)]]) {
                        for (const l of await call('eth_getLogs', [{ fromBlock: hex(lo), toBlock: hex(hi), address: token.address, topics }])) {
                            logs.push({ l, sym, token });
                        }
                    }
                }
            }
            const blockTs = new Map();
            await pool(new Set(logs.map(({ l }) => l.blockNumber)), 6, async (b) => {
                blockTs.set(b, parseInt((await call('eth_getBlockByNumber', [b, false])).timestamp, 16));
            });
            const rows = new Map();
            for (const { l, sym, token } of logs) {
                const id = `${l.transactionHash}:${parseInt(l.logIndex, 16)}`;
                rows.set(id, {
                    id, hash: l.transactionHash, ts: blockTs.get(l.blockNumber),
                    from: norm('0x' + l.topics[1].slice(26)), to: norm('0x' + l.topics[2].slice(26)),
                    amount: units(l.data, token.decimals), token: sym
                });
            }
            return { rows: [...rows.values()], cursor: head };
        },
        txMeta: (hashes) => rpcTxMeta(chain.rpcUrls, hashes, { fetchImpl }),
        async balances(w) {
            const out = {};
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                out[sym] = round2(units(await call('eth_call', [{ to: token.address, data: '0x70a08231' + topic(w.address).slice(2) }, 'latest']), token.decimals));
            }
            return out;
        }
    };
};

/** Helius Enhanced Transactions API (Solana). Cursor is the newest timestamp seen. */
const heliusProvider = (chain, { key = process.env.HELIUS_API_KEY, fetchImpl = fetch, delay = 250 } = {}) => {
    const get = async (url, init) => {
        if (!key) throw new Error('HELIUS_API_KEY is not set');
        for (let a = 1; a <= 5; a++) {
            await sleep(delay);
            const res = await fetchImpl(url, init);
            if (res.status === 429 || res.status >= 500) { await sleep(1000 * a); continue; }
            const body = await res.json();
            if (!res.ok || body.error) throw new Error(`Helius HTTP ${res.status}: ${JSON.stringify(body.error ?? body).slice(0, 200)}`);
            return body;
        }
        throw new Error('Helius: still failing after 5 attempts');
    };
    const mints = (w) => new Map(w.tokens.map((sym) => [chain.tokens[sym].mint, sym]));

    return {
        async fetchNew(w, cursor) {
            const bySym = mints(w);
            const stopBefore = cursor == null ? -Infinity : cursor - chain.marginSeconds;
            const rows = new Map();
            let before = '', newest = cursor ?? 0;
            for (let page = 0; page < 5000; page++) {
                const txs = await get(`https://api.helius.xyz/v0/addresses/${w.address}/transactions?api-key=${key}&limit=100${before ? `&before=${before}` : ''}`);
                if (!txs.length) break;
                let done = false;
                for (const tx of txs) {
                    if (tx.timestamp < stopBefore) { done = true; break; }
                    newest = Math.max(newest, tx.timestamp);
                    if (tx.transactionError) continue;
                    (tx.tokenTransfers ?? []).forEach((t, i) => {
                        const sym = bySym.get(t.mint);
                        if (!sym || (t.fromUserAccount !== w.address && t.toUserAccount !== w.address)) return;
                        const id = `${tx.signature}:${i}`;
                        rows.set(id, { id, hash: tx.signature, ts: tx.timestamp, from: t.fromUserAccount ?? '', to: t.toUserAccount ?? '', amount: Number(t.tokenAmount) || 0, token: sym });
                    });
                }
                if (done) break;
                before = txs[txs.length - 1].signature;
            }
            return { rows: [...rows.values()], cursor: newest || null };
        },
        async balances(w) {
            const out = {};
            for (const [mint, sym] of mints(w)) {
                const body = await get(`https://mainnet.helius-rpc.com/?api-key=${key}`, {
                    method: 'POST', headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [w.address, { mint }, { encoding: 'jsonParsed' }] })
                });
                out[sym] = sumBy(body.result.value, (a) => a.account.data.parsed.info.tokenAmount.uiAmount ?? 0);
            }
            return out;
        }
    };
};

/** { selector, txFrom, txTo } per tx hash via public JSON-RPC (used only for wallets with `rules`). */
const rpcTxMeta = async (rpcUrls, hashes, { fetchImpl = fetch, concurrency = 6 } = {}) => {
    const out = new Map();
    await pool(new Set(hashes), concurrency, async (hash) => {
        const call = rpcClient(rpcUrls, { fetchImpl, delay: 0 });
        const tx = await call('eth_getTransactionByHash', [hash], { requireResult: true });
        out.set(hash, { selector: tx.input.slice(0, 10).toLowerCase(), txFrom: norm(tx.from), txTo: norm(tx.to ?? '') });
    });
    return out;
};

const PROVIDERS = { etherscan: etherscanProvider, rpc: rpcProvider, helius: heliusProvider };

// -----------------------------------------
// Classification, state & summaries (pure)
// -----------------------------------------

const matchesRule = (row, r) => (!r.selector || row.selector === r.selector.toLowerCase())
    && (!r.txFrom || row.txFrom === norm(r.txFrom)) && (!r.txTo || row.txTo === norm(r.txTo));

const classify = (row, address, owned, ownedShort, opts = {}) => {
    const { rules, outflowKind } = Array.isArray(opts) ? { rules: opts } : opts;
    if (row.kind) {
        if (!(row.amount > 0)) return 'spam';
        if (owned.has(row.to)) return 'internalOut';
        return ownedShort.has(shortKey(row.to)) ? 'spam' : row.kind;
    }
    const out = row.from === address;
    if (!out && row.to !== address) return null;
    const cp = out ? row.to : row.from;
    if (!(row.amount > 0)) return 'spam';
    if (owned.has(cp)) return out ? 'internalOut' : 'internalIn';
    if (ownedShort.has(shortKey(cp)) || (!out && row.amount < 1)) return 'spam';
    if (!out) return 'fundIn';
    return rules?.length ? (rules.find((r) => matchesRule(row, r))?.kind ?? 'otherOut') : (outflowKind ?? 'payout');
};

const ownedSets = (firm) => {
    const owned = new Set((firm.payoutWallets ?? []).flatMap((w) => [w.address, ...(w.exclude ?? [])]).map(norm));
    return { owned, ownedShort: new Set([...owned].map(shortKey)) };
};

const configHash = (w, owned) => crypto.createHash('sha256')
    .update(JSON.stringify([w.event ? EVENT_INDEX_VERSION : null, w.chain, norm(w.address), w.role, [...w.tokens].sort(), w.startBlock ?? null, [...owned].sort(), w.rules ?? null, w.event ?? null, w.outflowKind ?? null]))
    .digest('hex').slice(0, 16);

const emptyState = (hash) => ({ configHash: hash, cursor: null, recent: [], daily: {}, recipients: [], spamDropped: 0, lastPayoutTs: null, balances: {}, lastSuccessAt: null, error: null });

const applyRows = (ws, rows, address, sets, nowTs, opts) => {
    const seen = new Set(ws.recent.map((r) => r.id));
    const recipients = new Set(ws.recipients);
    for (const row of [...rows].sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        const kind = classify(row, address, sets.owned, sets.ownedShort, opts);
        if (!kind) continue;
        const cp = row.kind || row.from === address ? row.to : row.from;
        if (row.ts >= nowTs - RECENT_DAYS * DAY) ws.recent.push({ id: row.id, ts: row.ts, kind, cp, amount: row.amount, token: row.token });
        if (kind === 'spam') { ws.spamDropped++; continue; }
        const d = (ws.daily[isoDay(row.ts)] ??= { payout: 0, payoutCount: 0, internalOut: 0, fundIn: 0, internalIn: 0 });
        d[kind] = round2((d[kind] ?? 0) + row.amount);
        if (kind === 'affiliate' || kind === 'otherOut') d[`${kind}Count`] = (d[`${kind}Count`] ?? 0) + 1;
        if (kind === 'payout') { d.payoutCount++; recipients.add(cp); ws.lastPayoutTs = Math.max(ws.lastPayoutTs ?? 0, row.ts); }
    }
    ws.recent = ws.recent.filter((r) => r.ts >= nowTs - (r.kind === 'spam' ? 2 : RECENT_DAYS) * DAY).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
    ws.recipients = [...recipients].sort();
    ws.daily = Object.fromEntries(Object.entries(ws.daily).sort(([a], [b]) => a.localeCompare(b)));
    return ws;
};

const walletSummary = (w, ws, nowTs) => {
    const of = (kind, days) => ws.recent.filter((r) => r.kind === kind && r.ts >= nowTs - days * DAY);
    const sum = (xs) => sumBy(xs, (r) => r.amount);
    const base = {
        chain: w.chain, address: w.address, role: w.role, label: w.label ?? null, source: w.source ?? 'published',
        ...(w.sourceUrl && { sourceUrl: w.sourceUrl }), ...(w.evidence && { evidence: w.evidence }),
        tokens: w.tokens, balances: w.showBalance === false ? null : ws.balances ?? {},
        ...(w.show === false && { show: false })
    };
    const status = { spamDropped: ws.spamDropped, lastSuccessAt: ws.lastSuccessAt, error: ws.error };
    if (w.role === 'reserve') {
        return {
            ...base,
            in30d: sumBy(['fundIn', 'internalIn'], (k) => sum(of(k, 30))),
            out30d: sumBy(['payout', 'affiliate', 'otherOut', 'internalOut'], (k) => sum(of(k, 30))),
            ...status
        };
    }
    const p30 = of('payout', 30);
    const days = Object.values(ws.daily);
    const largest = p30.reduce((a, r) => (!a || r.amount > a.amount ? r : a), null);
    const kindStats = (k) => { const r = of(k, 30); return { '30d': sum(r), count30d: r.length, lifetime: sumBy(days, (d) => d[k] ?? 0) }; };
    return {
        ...base,
        paidOut: { '24h': sum(of('payout', 1)), '7d': sum(of('payout', 7)), '30d': sum(p30), lifetime: sumBy(days, (d) => d.payout) },
        payoutCount: { '30d': p30.length, lifetime: days.reduce((s, d) => s + d.payoutCount, 0) },
        uniqueRecipients: { '30d': new Set(p30.map((r) => r.cp)).size, lifetime: ws.recipients.length },
        tokensPaid30d: [...new Set(p30.map((r) => r.token))].sort(),
        medianPayout30d: round2(median(p30.map((r) => r.amount))),
        largestPayout30d: largest && { amount: round2(largest.amount), hash: largest.id.split(':')[0], date: isoDay(largest.ts) },
        affiliatePaid: kindStats('affiliate'),
        otherOut: kindStats('otherOut'),
        fundedIn30d: sum(of('fundIn', 30)),
        internalOut30d: sum(of('internalOut', 30)),
        firstActivity: Object.keys(ws.daily)[0] ?? null,
        lastPayout: ws.lastPayoutTs ? new Date(ws.lastPayoutTs * 1000).toISOString() : null,
        ...status
    };
};

const firmTotals = (summaries, states, nowTs) => {
    const payout = summaries.map((s, i) => [s, states[i]]).filter(([s]) => s.role === 'payout');
    const add = (f) => sumBy(payout, ([s]) => f(s));
    const recent30 = new Set(payout.flatMap(([, ws]) => ws.recent.filter((r) => r.kind === 'payout' && r.ts >= nowTs - 30 * DAY).map((r) => r.cp)));
    return {
        paidOut: Object.fromEntries(['24h', '7d', '30d', 'lifetime'].map((k) => [k, add((s) => s.paidOut[k])])),
        payoutCount: { '30d': add((s) => s.payoutCount['30d']), lifetime: add((s) => s.payoutCount.lifetime) },
        uniqueRecipients: { '30d': recent30.size, lifetime: new Set(payout.flatMap(([, ws]) => ws.recipients)).size },
        affiliatePaid: { '30d': add((s) => s.affiliatePaid['30d']), lifetime: add((s) => s.affiliatePaid.lifetime) },
        otherOut: { '30d': add((s) => s.otherOut['30d']), lifetime: add((s) => s.otherOut.lifetime) },
        reserves: sumBy(summaries, (s) => sumBy(Object.values(s.balances ?? {}))),
        lastPayout: payout.map(([s]) => s.lastPayout).filter(Boolean).sort().pop() ?? null
    };
};

// -----------------------------------------
// Cross-checks & Run
// -----------------------------------------

const sumDays = (states, days, fields) => sumBy(states, (ws) => days.reduce((s, d) => s + fields.reduce((a, f) => a + (ws.daily[d]?.[f] ?? 0), 0), 0));

const reconcile = (states, selfDays, llamaChart, nowTs, tolerance = CHECK_TOLERANCE, selfFields = ['payout']) => {
    const today = isoDay(nowTs);
    const out = {};
    const check = (ours, reported, days) => {
        const diffPct = reported ? round2((ours / reported - 1) * 100) : null;
        return { from: days[0], to: days[days.length - 1], days: days.length, ours, reported: round2(reported), diffPct, ok: diffPct != null && Math.abs(diffPct) <= tolerance * 100 };
    };
    const selfWin = (selfDays ?? []).filter((d) => d.date < today).slice(-30);
    if (selfWin.length) {
        const days = selfWin.map((d) => d.date);
        out.selfReport = check(sumDays(states, days, selfFields), sumBy(selfWin, (d) => d.payoutUsd), days);
    }
    if (llamaChart?.length) {
        const byDay = new Map(llamaChart.map(([t, v]) => [isoDay(t), v]));
        const days = (selfWin.length ? selfWin.map((d) => d.date) : [...byDay.keys()].filter((d) => d < today).slice(-30)).filter((d) => byDay.has(d));
        if (days.length) out.defillama = check(sumDays(states, days, ['payout', 'affiliate', 'otherOut']), sumBy(days, (d) => byDay.get(d)), days);
    }
    return out;
};

const fetchLlama = async (slug, fetchImpl = fetch) => {
    const res = await fetchImpl(`https://api.llama.fi/summary/fees/${encodeURIComponent(slug)}?dataType=dailySupplySideRevenue`);
    if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body.totalDataChart)) throw new Error('DefiLlama: no totalDataChart');
    return body.totalDataChart;
};

const allFirms = (d) => [...(d.propFirms ?? []), ...(d.predictionMarketFirms ?? []), ...(d.cryptoPropFirms ?? [])];
const walletKey = (w) => `${w.chain}:${norm(w.address)}`;

const run = async ({ firmsData, chains, state, providers = PROVIDERS, now = Date.now(), log = () => {}, selfReports = {}, llama = null }) => {
    const nowTs = Math.floor(now / 1000);
    const next = { wallets: {} };
    const output = { generatedAt: new Date(now).toISOString(), firms: {} };
    let failures = 0, attempted = 0;
    const made = {};

    for (const firm of allFirms(firmsData)) {
        const wallets = (firm.payoutWallets ?? []).filter((w) => w.role !== 'internal');
        if (!wallets.length) continue;
        const sets = ownedSets(firm);
        const summaries = [], states = [];
        for (const w of wallets) {
            const chain = chains[w.chain];
            if (!chain) throw new Error(`${firm.name}: unknown chain "${w.chain}" (add it to chains.json)`);
            if (!PROVIDERS[chain.provider]) continue;
            const key = walletKey(w);
            const hash = configHash(w, sets.owned);
            const prev = state.wallets?.[key];
            let ws = prev?.configHash === hash ? JSON.parse(JSON.stringify(prev)) : emptyState(hash);
            attempted++;
            try {
                const provider = (made[w.chain] ??= providers[chain.provider](chain));
                const { rows, cursor } = await provider.fetchNew(w, ws.cursor);
                if (w.rules?.length && !w.event) {
                    const known = new Set(ws.recent.map((r) => r.id));
                    const addr = norm(w.address);
                    const need = rows.filter((r) => r.from === addr && r.amount > 0 && !known.has(r.id) && !sets.owned.has(r.to));
                    if (!provider.txMeta) throw new Error(`${w.chain}: rules need tx metadata, which this provider does not support`);
                    const meta = await provider.txMeta(need.map((r) => r.hash));
                    for (const r of need) Object.assign(r, meta.get(r.hash));
                }
                applyRows(ws, rows, norm(w.address), sets, nowTs, { rules: w.rules, outflowKind: w.outflowKind });
                ws.balances = w.showBalance === false ? {} : await provider.balances(w);
                ws.cursor = cursor ?? ws.cursor;
                ws.lastSuccessAt = new Date(now).toISOString();
                ws.error = null;
            } catch (e) {
                failures++;
                ws = prev?.configHash === hash ? JSON.parse(JSON.stringify(prev)) : emptyState(hash);
                ws.error = e.message;
                log(`ERROR ${firm.name} ${key}: ${e.message}`);
            }
            next.wallets[key] = ws;
            const s = walletSummary(w, ws, nowTs);
            if (s.paidOut) s.historyLimited = Boolean(chain.maxBackfillBlocks);
            summaries.push(s);
            states.push(ws);
            log(s.paidOut
                ? `${firm.name} ${w.chain} ${w.address}: ${s.paidOut['30d']} paid to ${s.uniqueRecipients['30d']} wallets in ${s.payoutCount['30d']} payouts (30d), lifetime ${s.paidOut.lifetime}, spam dropped ${s.spamDropped}`
                : `${firm.name} ${w.chain} ${w.address}: reserve, in ${s.in30d} / out ${s.out30d} (30d)`);
        }
        if (!summaries.length) continue;
        const entry = { totals: firmTotals(summaries, states, nowTs), wallets: summaries };
        const pc = firm.payoutChecks;
        if (pc) {
            const payoutStates = states.filter((_, i) => summaries[i].role === 'payout');
            let chart = null, llamaError = null;
            if (pc.defillama && llama) {
                try { chart = await llama(pc.defillama); } catch (e) { llamaError = e.message; }
            }
            entry.checks = {
                ...reconcile(payoutStates, pc.selfReport ? selfReports[pc.selfReport]?.days ?? null : null, chart, nowTs, CHECK_TOLERANCE, pc.selfReportCounts ?? ['payout']),
                ...(pc.selfReport && { selfReportSource: pc.selfReport }),
                ...(pc.selfReportCounts && { selfReportCounts: pc.selfReportCounts }),
                ...(pc.defillama && { defillamaSlug: pc.defillama }),
                ...(llamaError && { defillamaError: llamaError })
            };
            for (const [k, c] of Object.entries(entry.checks)) {
                if (c?.diffPct !== undefined) log(`${firm.name} check ${k}: ours ${c.ours} vs ${c.reported} (${c.diffPct}%) ${c.ok ? 'OK' : 'MISMATCH'} [${c.from}..${c.to}]`);
            }
        }
        output.firms[firm.name] = entry;
    }
    return { state: next, output, failures, attempted };
};

if (require.main === module) {
    (async () => {
        const read = (f, fallback) => (fs.existsSync(path.join(ROOT, f)) ? JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) : fallback);
        const result = await run({
            firmsData: read('firms.json'),
            chains: read('chains.json'),
            state: read('payouts-state.json', { wallets: {} }),
            log: console.log,
            selfReports: Object.fromEntries(['hypernova.json', 'propr.json'].map((f) => [f, read(f, null)])),
            llama: (slug) => fetchLlama(slug)
        });
        fs.writeFileSync(path.join(ROOT, 'payouts-state.json'), JSON.stringify(result.state) + '\n');
        fs.writeFileSync(path.join(ROOT, 'payouts.json'), JSON.stringify(result.output, null, 2) + '\n');
        console.log(`Wrote payouts.json and payouts-state.json (${result.attempted - result.failures}/${result.attempted} wallets ok)`);
        if (result.attempted && result.failures === result.attempted) process.exit(1);
    })().catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { EVENTS, reconcile, classify, matchesRule, rpcTxMeta, applyRows, walletSummary, firmTotals, ownedSets, configHash, emptyState, run, units, shortKey, norm, etherscanProvider, rpcProvider, heliusProvider };
