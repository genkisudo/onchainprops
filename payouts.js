#!/usr/bin/env node
/**
 * @file payouts.js
 * @description Incremental onchain payout indexer. For every firm wallet listed under
 * `payoutWallets` in firms.json it fetches new stablecoin transfers since the last run,
 * keeps per-wallet state in payouts-state.json, and derives payouts.json (24h/7d/30d/
 * lifetime payouts, recipients, balances). build.js renders payouts.json on the firm
 * pages. Zero dependencies (Node 18+ global fetch). Spec: payout-wallets-spec.md.
 *
 *   ETHERSCAN_API_KEY=... HELIUS_API_KEY=... node payouts.js
 *
 * Providers per chain come from chains.json: Etherscan V2 (Ethereum, Arbitrum),
 * public RPC eth_getLogs (Base) and Helius (Solana). A wallet whose provider fails
 * keeps its last good state and gets `error` set; the run fails only if every
 * wallet failed. Changing a firm's wallet config resets that wallet's state, and
 * the next run backfills its full history.
 *
 * Wallet entry in firms.json:
 *   "payoutWallets": [{
 *     "chain": "arbitrum",          // key in chains.json
 *     "address": "0x...",
 *     "role": "payout",             // payout | reserve | internal (exclusion only, never fetched)
 *     "label": "Payout pool",
 *     "source": "published",        // published | inferred
 *     "sourceUrl": "https://...",   // published: where the firm lists it
 *     "evidence": "...",            // inferred: why we think it pays traders
 *     "tokens": ["USDC"],
 *     "startBlock": 123,            // rpc provider only, optional: first backfill starts no earlier
 *                                   // than this (it never goes back more than chain.maxBackfillBlocks)
 *     "showBalance": false,         // optional: never fetch, store or show this wallet's balance
 *     "rules": [                    // optional: which transactions are trader payouts. With rules,
 *       { "selector": "0x47afff3b", "kind": "payout" },     // an outflow counts only if its tx
 *       { "selector": "0xc9d80a52", "kind": "affiliate" }   // matches a rule (selector / txFrom /
 *     ],                            // txTo); anything else is "otherOut" (not a payout)
 *     "outflowKind": "affiliate",   // optional, no rules: every outside outflow is this kind
 *     "event": "proprPayout",       // optional: index the contract's payout event (see EVENTS)
 *                                   // instead of the wallet's token transfers
 *     "show": false,                // optional: index, but keep off the site (unconfirmed wallets)
 *     "exclude": ["0x..."]          // extra firm-owned addresses
 *   }]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const DAY = 86400;
const RECENT_DAYS = 31;
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (n) => Math.round(n * 100) / 100;
const isoDay = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);
/** EVM addresses compare lowercase; base58 (Solana) addresses are case-sensitive. */
const norm = (a) => (/^0x[0-9a-f]{40}$/i.test(a ?? '') ? a.toLowerCase() : a ?? '');
/** First 4 and last 4 address characters, the part a poisoning lookalike copies. */
const shortKey = (a) => (a.startsWith('0x') ? a.slice(2, 6) + a.slice(-4) : a.slice(0, 4) + a.slice(-4));
const median = (xs) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Integer token units (decimal or 0x string) to a float. */
const units = (raw, decimals) => {
    const v = BigInt(raw === '0x' || raw === '' ? 0 : raw);
    const scale = 10n ** BigInt(decimals);
    return Number(v / scale) + Number(v % scale) / Number(scale);
};

// -----------------------------------------
// Providers: each returns { fetchNew(wallet, cursor), balances(wallet) }
// fetchNew → { rows: [{ id, hash, ts, from, to, amount, token }], cursor }
// -----------------------------------------

/**
 * Payout events a firm's own contract emits. Indexing these (as DefiLlama's adapters do) counts
 * every payout the contract makes, whichever wallet funds it, and labels each one.
 * decode(log) → { kind, token, raw, from, to } with `raw` the integer amount.
 */
const word = (hex, i) => hex.slice(2 + 64 * i, 2 + 64 * (i + 1));
const wordAddr = (hex, i) => '0x' + word(hex, i).slice(24);
const EVENTS = {
    // Propr distributor: PayoutEvent(uint8 indexed reason, bytes12 indexed payoutId, bytes12 indexed userId,
    //   bytes12 accountId, address token, uint256 amount, address from, address to, address signer)
    // reason 1 = trader profit payout, 2 = referral/affiliate commission, other = other payouts to users
    proprPayout: {
        topic0: '0x1adedce83ef089c73bed3c3c8f8d0645e65fecd86c642dfb1564bf5a4465e93d',
        decode: (log) => {
            const reason = parseInt(log.topics[1], 16);
            return {
                kind: reason === 1 ? 'payout' : reason === 2 ? 'affiliate' : 'otherOut',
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
        for (let attempt = 1; attempt <= 5; attempt++) {
            await sleep(delay);
            const res = await fetchImpl(`https://api.etherscan.io/v2/api?${qs}`);
            if (!res.ok) throw new Error(`Etherscan HTTP ${res.status}`);
            const body = await res.json();
            if (body.status === '1') return body.result;
            if (/no (transactions|records) found/i.test(body.message)) return [];
            if (/rate limit/i.test(String(body.result))) { await sleep(1000 * attempt); continue; }
            throw new Error(`Etherscan ${params.action}: ${body.message} — ${body.result}`);
        }
        throw new Error(`Etherscan ${params.action}: still rate limited after 5 attempts`);
    };

    /** All transfers of one token from `start` to `end`, oldest first, across 10k windows. */
    const tokenTransfers = async (address, token, start, end) => {
        const all = [];
        for (;;) {
            let batch = [];
            for (let page = 1; page <= 10; page++) {
                const rows = await call({
                    module: 'account', action: 'tokentx', address, contractaddress: token.address,
                    startblock: String(start), endblock: String(end), sort: 'asc', page: String(page), offset: '1000'
                });
                batch = batch.concat(rows);
                if (rows.length < 1000) break;
            }
            all.push(...batch);
            if (batch.length < 10000) return all;
            // Window cap hit: restart from the last block seen (its rows come back again and dedupe by id).
            const last = Number(batch[batch.length - 1].blockNumber);
            if (last <= start) throw new Error(`${address}: more than 10000 transfers in block ${last}`);
            start = last;
        }
    };

    /**
     * All logs of one event from `start` to `end`, oldest first. Etherscan caps a getLogs
     * query at ~1000 rows and may return fewer than that (it trims to whole blocks), so a
     * short page does not mean the end: keep querying from the last block returned until a
     * query adds nothing new. Duplicates of that boundary block are removed by key.
     */
    const eventLogs = async (address, topic0, start, end) => {
        const all = new Map();
        for (;;) {
            const rows = await call({ module: 'logs', action: 'getLogs', address, topic0, fromBlock: String(start), toBlock: String(end), page: '1', offset: '1000' });
            let added = 0;
            for (const r of rows) {
                const key = `${r.transactionHash}:${parseInt(r.logIndex, 16)}`;
                if (!all.has(key)) { all.set(key, r); added++; }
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
                    if (!sym) continue; // only the configured stablecoins
                    const id = `${log.transactionHash}:${parseInt(log.logIndex, 16)}`;
                    rows.set(id, { id, hash: log.transactionHash, ts: parseInt(log.timeStamp, 16), from: norm(e.from), to: norm(e.to), amount: units(e.raw, chain.tokens[sym].decimals), token: sym, kind: e.kind });
                }
                return { rows: [...rows.values()], cursor: head };
            }
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                for (const t of await tokenTransfers(w.address, token, start, head)) {
                    if (norm(t.contractAddress) !== norm(token.address)) continue; // never trust the symbol
                    const id = `${t.hash}:${t.logIndex ?? ''}:${norm(t.from)}:${norm(t.to)}:${t.value}`;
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

/** Public JSON-RPC with eth_getLogs (Base). Block timestamps are looked up per block. */
const rpcProvider = (chain, { fetchImpl = fetch, delay = 150 } = {}) => {
    let urlIndex = 0;
    const call = async (method, params) => {
        let lastError;
        for (let attempt = 1; attempt <= 6; attempt++) {
            const url = chain.rpcUrls[urlIndex % chain.rpcUrls.length];
            await sleep(delay * attempt);
            try {
                const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
                const body = await res.json();
                if (!body.error) return body.result;
                lastError = new Error(`${method}: ${JSON.stringify(body.error)}`);
            } catch (e) {
                lastError = e;
            }
            urlIndex++; // rotate to the next URL on any failure
        }
        throw lastError;
    };
    const hex = (n) => '0x' + n.toString(16);
    const topic = (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0');

    return {
        async fetchNew(w, cursor) {
            const head = parseInt(await call('eth_blockNumber', []), 16);
            // Public RPCs prune old blocks, so the first backfill only reaches back maxBackfillBlocks.
            const start = cursor == null
                ? Math.max(w.startBlock ?? 0, head - (chain.maxBackfillBlocks ?? head))
                : Math.max(0, cursor - chain.marginBlocks);
            const logs = [];
            for (const sym of w.tokens) {
                const token = chain.tokens[sym];
                for (let lo = start; lo <= head; lo += chain.maxRange) {
                    const hi = Math.min(head, lo + chain.maxRange - 1);
                    for (const topics of [[TRANSFER_TOPIC, topic(w.address)], [TRANSFER_TOPIC, null, topic(w.address)]]) {
                        const found = await call('eth_getLogs', [{ fromBlock: hex(lo), toBlock: hex(hi), address: token.address, topics }]);
                        for (const l of found) logs.push({ l, sym, token });
                    }
                }
            }
            const blockTs = new Map();
            for (const b of new Set(logs.map(({ l }) => l.blockNumber))) {
                blockTs.set(b, parseInt((await call('eth_getBlockByNumber', [b, false])).timestamp, 16));
            }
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
                const raw = await call('eth_call', [{ to: token.address, data: '0x70a08231' + topic(w.address).slice(2) }, 'latest']);
                out[sym] = round2(units(raw, token.decimals));
            }
            return out;
        }
    };
};

/** Helius Enhanced Transactions API (Solana). Cursor is the newest timestamp seen. */
const heliusProvider = (chain, { key = process.env.HELIUS_API_KEY, fetchImpl = fetch, delay = 250 } = {}) => {
    const get = async (url, init) => {
        if (!key) throw new Error('HELIUS_API_KEY is not set');
        for (let attempt = 1; attempt <= 5; attempt++) {
            await sleep(delay);
            const res = await fetchImpl(url, init);
            if (res.status === 429 || res.status >= 500) { await sleep(1000 * attempt); continue; }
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
            let before = '';
            let newest = cursor ?? 0;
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
                out[sym] = round2(body.result.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0));
            }
            return out;
        }
    };
};

/**
 * { selector, txFrom, txTo } for each tx hash, from public JSON-RPC eth_getTransactionByHash
 * (a few lookups in parallel). Used only for wallets with `rules`.
 * @returns {Promise<Map<string, {selector: string, txFrom: string, txTo: string}>>}
 */
const rpcTxMeta = async (rpcUrls, hashes, { fetchImpl = fetch, concurrency = 6 } = {}) => {
    const out = new Map();
    const queue = [...new Set(hashes)];
    const one = async (hash) => {
        for (let attempt = 1; attempt <= 6; attempt++) {
            const url = rpcUrls[(attempt - 1) % rpcUrls.length];
            try {
                const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionByHash', params: [hash] }) });
                const body = await res.json();
                if (body.result) {
                    out.set(hash, { selector: body.result.input.slice(0, 10).toLowerCase(), txFrom: norm(body.result.from), txTo: norm(body.result.to ?? '') });
                    return;
                }
            } catch {}
            await sleep(300 * attempt);
        }
        throw new Error(`eth_getTransactionByHash failed for ${hash}`);
    };
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        while (queue.length) await one(queue.shift());
    });
    await Promise.all(workers);
    return out;
};

const PROVIDERS = { etherscan: etherscanProvider, rpc: rpcProvider, helius: heliusProvider };

// -----------------------------------------
// Classification and state (pure)
// -----------------------------------------

/** Does a transfer's tx match a wallet rule ({ selector, txFrom, txTo }, all given fields must match)? */
const matchesRule = (row, rule) => (!rule.selector || row.selector === rule.selector.toLowerCase())
    && (!rule.txFrom || row.txFrom === norm(rule.txFrom))
    && (!rule.txTo || row.txTo === norm(rule.txTo));

/**
 * What a transfer means for wallet `w`.
 * @returns {'payout'|'affiliate'|'otherOut'|'internalOut'|'fundIn'|'internalIn'|'spam'|null}
 *   payout: out to an address the firm does not own (and, when the wallet has `rules`, sent by a
 *   tx matching a payout rule); affiliate: matches an affiliate rule; otherOut: an outside outflow
 *   that matches no rule. fundIn: in from outside.
 *   spam: zero value, a lookalike of a firm address, or inbound dust under 1 unit.
 */
const classify = (row, address, owned, ownedShort, opts = {}) => {
    const { rules, outflowKind } = Array.isArray(opts) ? { rules: opts } : opts;
    if (row.kind) {
        // Decoded payout event: the kind comes from the event; the payer is a firm wallet.
        if (!(row.amount > 0)) return 'spam';
        if (owned.has(row.to)) return 'internalOut';
        if (ownedShort.has(shortKey(row.to))) return 'spam';
        return row.kind;
    }
    const out = row.from === address;
    if (!out && row.to !== address) return null;
    const cp = out ? row.to : row.from;
    if (!(row.amount > 0)) return 'spam';
    if (owned.has(cp)) return out ? 'internalOut' : 'internalIn';
    if (ownedShort.has(shortKey(cp))) return 'spam';
    if (!out && row.amount < 1) return 'spam';
    if (!out) return 'fundIn';
    if (!rules?.length) return outflowKind ?? 'payout';
    return rules.find((r) => matchesRule(row, r))?.kind ?? 'otherOut';
};

/** Firm-owned addresses (every listed wallet plus `exclude`) and their lookalike keys. */
const ownedSets = (firm) => {
    const owned = new Set((firm.payoutWallets ?? []).flatMap((w) => [w.address, ...(w.exclude ?? [])]).map(norm));
    return { owned, ownedShort: new Set([...owned].map(shortKey)) };
};

/** Wallet state is reset (full re-backfill) whenever this changes. */
// Bump to force a re-backfill of event wallets after an indexing fix.
const EVENT_INDEX_VERSION = 2;
const configHash = (w, owned) => crypto.createHash('sha256')
    .update(JSON.stringify([w.event ? EVENT_INDEX_VERSION : null, w.chain, norm(w.address), w.role, [...w.tokens].sort(), w.startBlock ?? null, [...owned].sort(), w.rules ?? null, w.event ?? null, w.outflowKind ?? null]))
    .digest('hex').slice(0, 16);

const emptyState = (hash) => ({ configHash: hash, cursor: null, recent: [], daily: {}, recipients: [], spamDropped: 0, lastPayoutTs: null, balances: {}, lastSuccessAt: null, error: null });

/**
 * Add fetched rows to a wallet's state (dedupes by id against the recent window),
 * then prune `recent` to RECENT_DAYS. Mutates and returns `ws`.
 */
const applyRows = (ws, rows, address, sets, nowTs, opts) => {
    const seen = new Set(ws.recent.map((r) => r.id));
    const recipients = new Set(ws.recipients);
    for (const row of [...rows].sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        const kind = classify(row, address, sets.owned, sets.ownedShort, opts);
        if (!kind) continue;
        const cp = row.kind || row.from === address ? row.to : row.from;
        const recent = row.ts >= nowTs - RECENT_DAYS * DAY;
        if (kind === 'spam') {
            // Kept in `recent` only so a re-fetched overlap is not counted twice.
            ws.spamDropped++;
            if (recent) ws.recent.push({ id: row.id, ts: row.ts, kind, cp, amount: row.amount, token: row.token });
            continue;
        }
        const d = (ws.daily[isoDay(row.ts)] ??= { payout: 0, payoutCount: 0, internalOut: 0, fundIn: 0, internalIn: 0 });
        d[kind] = round2((d[kind] ?? 0) + row.amount);
        if (kind === 'affiliate' || kind === 'otherOut') d[`${kind}Count`] = (d[`${kind}Count`] ?? 0) + 1;
        if (kind === 'payout') {
            d.payoutCount++;
            recipients.add(cp);
            ws.lastPayoutTs = Math.max(ws.lastPayoutTs ?? 0, row.ts);
        }
        if (recent) ws.recent.push({ id: row.id, ts: row.ts, kind, cp, amount: row.amount, token: row.token });
    }
    // Spam rows only matter for deduping the next run's overlap, so they are kept for 2 days.
    ws.recent = ws.recent.filter((r) => r.ts >= nowTs - (r.kind === 'spam' ? 2 : RECENT_DAYS) * DAY).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
    ws.recipients = [...recipients].sort();
    ws.daily = Object.fromEntries(Object.entries(ws.daily).sort(([a], [b]) => a.localeCompare(b)));
    return ws;
};

/** payouts.json entry for one wallet. */
const walletSummary = (w, ws, nowTs) => {
    const since = (days) => nowTs - days * DAY;
    const sum = (rows) => round2(rows.reduce((s, r) => s + r.amount, 0));
    const of = (kind, days) => ws.recent.filter((r) => r.kind === kind && r.ts >= since(days));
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
            in30d: round2(sum(of('fundIn', 30)) + sum(of('internalIn', 30))),
            out30d: round2(['payout', 'affiliate', 'otherOut', 'internalOut'].reduce((t, k) => t + sum(of(k, 30)), 0)),
            ...status
        };
    }
    const p30 = of('payout', 30);
    const largest = p30.reduce((a, r) => (!a || r.amount > a.amount ? r : a), null);
    const days = Object.values(ws.daily);
    return {
        ...base,
        paidOut: { '24h': sum(of('payout', 1)), '7d': sum(of('payout', 7)), '30d': sum(p30), lifetime: round2(days.reduce((s, d) => s + d.payout, 0)) },
        payoutCount: { '30d': p30.length, lifetime: days.reduce((s, d) => s + d.payoutCount, 0) },
        uniqueRecipients: { '30d': new Set(p30.map((r) => r.cp)).size, lifetime: ws.recipients.length },
        tokensPaid30d: [...new Set(p30.map((r) => r.token))].sort(),
        medianPayout30d: round2(median(p30.map((r) => r.amount))),
        largestPayout30d: largest && { amount: round2(largest.amount), hash: largest.id.split(':')[0], date: isoDay(largest.ts) },
        // Outflows that are not trader payouts (only with `rules`): referral commissions and other moves
        affiliatePaid: { '30d': sum(of('affiliate', 30)), count30d: of('affiliate', 30).length, lifetime: round2(days.reduce((s, d) => s + (d.affiliate ?? 0), 0)) },
        otherOut: { '30d': sum(of('otherOut', 30)), count30d: of('otherOut', 30).length, lifetime: round2(days.reduce((s, d) => s + (d.otherOut ?? 0), 0)) },
        fundedIn30d: sum(of('fundIn', 30)),
        internalOut30d: sum(of('internalOut', 30)),
        firstActivity: Object.keys(ws.daily)[0] ?? null,
        lastPayout: ws.lastPayoutTs ? new Date(ws.lastPayoutTs * 1000).toISOString() : null,
        ...status
    };
};

/** Firm totals over its payout-role wallets (recipients deduped across wallets). */
const firmTotals = (summaries, states, nowTs) => {
    const payout = summaries.map((s, i) => [s, states[i]]).filter(([s]) => s.role === 'payout');
    const add = (f) => round2(payout.reduce((t, [s]) => t + f(s), 0));
    const recent30 = new Set(payout.flatMap(([, ws]) => ws.recent.filter((r) => r.kind === 'payout' && r.ts >= nowTs - 30 * DAY).map((r) => r.cp)));
    const lifetime = new Set(payout.flatMap(([, ws]) => ws.recipients));
    const last = payout.map(([s]) => s.lastPayout).filter(Boolean).sort().pop() ?? null;
    return {
        paidOut: Object.fromEntries(['24h', '7d', '30d', 'lifetime'].map((k) => [k, add((s) => s.paidOut[k])])),
        payoutCount: { '30d': add((s) => s.payoutCount['30d']), lifetime: add((s) => s.payoutCount.lifetime) },
        uniqueRecipients: { '30d': recent30.size, lifetime: lifetime.size },
        affiliatePaid: { '30d': add((s) => s.affiliatePaid['30d']), lifetime: add((s) => s.affiliatePaid.lifetime) },
        otherOut: { '30d': add((s) => s.otherOut['30d']), lifetime: add((s) => s.otherOut.lifetime) },
        reserves: round2(summaries.reduce((t, s) => t + Object.values(s.balances ?? {}).reduce((a, b) => a + b, 0), 0)),
        lastPayout: last
    };
};

// -----------------------------------------
// Cross-checks against the firm's own stats and DefiLlama
// -----------------------------------------

const CHECK_TOLERANCE = 0.03;

/** Sum of daily bucket fields over payout-role wallets for the given UTC days. */
const sumDays = (states, days, fields) => round2(states.reduce((t, ws) => t + days.reduce((s, d) => s + fields.reduce((a, f) => a + (ws.daily[d]?.[f] ?? 0), 0), 0), 0));

/**
 * Compare our figures with the firm's self-reported daily payouts and DefiLlama's daily
 * supply-side revenue, over the same complete UTC days (the self-report's window, ending
 * before today). Self-reports are trader payouts; DefiLlama counts traders + affiliates + other.
 * @param {object[]} states - payout-role wallet states
 * @param {{ date: string, payoutUsd: number }[]|null} selfDays
 * @param {[number, number][]|null} llamaChart - DefiLlama totalDataChart ([unix, usd])
 */
const reconcile = (states, selfDays, llamaChart, nowTs, tolerance = CHECK_TOLERANCE, selfFields = ['payout']) => {
    const today = isoDay(nowTs);
    const out = {};
    const check = (ours, reported, days) => {
        const diffPct = reported ? round2((ours / reported - 1) * 100) : null;
        return { from: days[0], to: days[days.length - 1], days: days.length, ours, reported: round2(reported), diffPct, ok: diffPct != null && Math.abs(diffPct) <= tolerance * 100 };
    };
    const selfWindow = (selfDays ?? []).filter((d) => d.date < today).slice(-30);
    if (selfWindow.length) {
        const days = selfWindow.map((d) => d.date);
        out.selfReport = check(sumDays(states, days, selfFields), selfWindow.reduce((s, d) => s + d.payoutUsd, 0), days);
    }
    if (llamaChart?.length) {
        const byDay = new Map(llamaChart.map(([t, v]) => [isoDay(t), v]));
        const window = selfWindow.length ? selfWindow.map((d) => d.date) : [...byDay.keys()].filter((d) => d < today).slice(-30);
        const days = window.filter((d) => byDay.has(d));
        if (days.length) out.defillama = check(sumDays(states, days, ['payout', 'affiliate', 'otherOut']), days.reduce((s, d) => s + byDay.get(d), 0), days);
    }
    return out;
};

/** DefiLlama daily supply-side revenue (what a firm paid to users) for a protocol slug. */
const fetchLlama = async (slug, fetchImpl = fetch) => {
    const res = await fetchImpl(`https://api.llama.fi/summary/fees/${encodeURIComponent(slug)}?dataType=dailySupplySideRevenue`);
    if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body.totalDataChart)) throw new Error('DefiLlama: no totalDataChart');
    return body.totalDataChart;
};

// -----------------------------------------
// Run
// -----------------------------------------

const allFirms = (data) => [...(data.propFirms ?? []), ...(data.predictionMarketFirms ?? []), ...(data.cryptoPropFirms ?? [])];
const walletKey = (w) => `${w.chain}:${norm(w.address)}`;

/**
 * One indexing pass. Returns { state, output, failures, attempted }.
 * @param {{ firmsData: object, chains: object, state: object, providers?: object, now?: number, log?: Function }} opts
 */
const run = async ({ firmsData, chains, state, providers = PROVIDERS, now = Date.now(), log = () => {}, selfReports = {}, llama = null }) => {
    const nowTs = Math.floor(now / 1000);
    const next = { wallets: {} };
    const output = { generatedAt: new Date(now).toISOString(), firms: {} };
    let failures = 0;
    let attempted = 0;
    const made = {};
    for (const firm of allFirms(firmsData)) {
        const wallets = (firm.payoutWallets ?? []).filter((w) => w.role !== 'internal');
        if (!wallets.length) continue;
        const sets = ownedSets(firm);
        const summaries = [];
        const states = [];
        for (const w of wallets) {
            const chain = chains[w.chain];
            if (!chain) throw new Error(`${firm.name}: unknown chain "${w.chain}" (add it to chains.json)`);
            if (!PROVIDERS[chain.provider]) continue; // external/none: shown from other data, never fetched here
            const key = walletKey(w);
            const hash = configHash(w, sets.owned);
            let ws = state.wallets?.[key];
            if (!ws || ws.configHash !== hash) ws = emptyState(hash);
            else ws = JSON.parse(JSON.stringify(ws));
            attempted++;
            try {
                const provider = (made[w.chain] ??= providers[chain.provider](chain));
                const { rows, cursor } = await provider.fetchNew(w, ws.cursor);
                if (w.rules?.length && !w.event) {
                    // Rules match on the tx that moved the funds: look up new outflows only.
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
                const prev = state.wallets?.[key];
                ws = prev?.configHash === hash ? JSON.parse(JSON.stringify(prev)) : emptyState(hash);
                ws.error = e.message;
                log(`ERROR ${firm.name} ${key}: ${e.message}`);
            }
            next.wallets[key] = ws;
            const s = walletSummary(w, ws, nowTs);
            // Lifetime figures only reach back as far as the provider keeps history (Base public RPC).
            if (s.paidOut) s.historyLimited = Boolean(chain.maxBackfillBlocks);
            summaries.push(s);
            states.push(ws);
            if (s.paidOut) log(`${firm.name} ${w.chain} ${w.address}: ${s.paidOut['30d']} paid to ${s.uniqueRecipients['30d']} wallets in ${s.payoutCount['30d']} payouts (30d), lifetime ${s.paidOut.lifetime}, spam dropped ${s.spamDropped}`);
            else log(`${firm.name} ${w.chain} ${w.address}: reserve, in ${s.in30d} / out ${s.out30d} (30d)`);
        }
        if (!summaries.length) continue;
        const entry = { totals: firmTotals(summaries, states, nowTs), wallets: summaries };
        const pc = firm.payoutChecks;
        if (pc) {
            const payoutStates = states.filter((_, i) => summaries[i].role === 'payout');
            let chart = null;
            let llamaError = null;
            if (pc.defillama && llama) {
                try { chart = await llama(pc.defillama); } catch (e) { llamaError = e.message; }
            }
            // selfReportCounts: what the firm's own figure includes (Propr's counts affiliates too)
            entry.checks = reconcile(payoutStates, pc.selfReport ? selfReports[pc.selfReport]?.days ?? null : null, chart, nowTs, CHECK_TOLERANCE, pc.selfReportCounts ?? ['payout']);
            if (pc.selfReport) entry.checks.selfReportSource = pc.selfReport;
            if (pc.selfReportCounts) entry.checks.selfReportCounts = pc.selfReportCounts;
            if (pc.defillama) entry.checks.defillamaSlug = pc.defillama;
            if (llamaError) entry.checks.defillamaError = llamaError;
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
            // Firms' own daily payout stats (fetched by hypernova.js / propr.js) for the cross-check
            selfReports: Object.fromEntries(['hypernova.json', 'propr.json'].map((f) => [f, read(f, null)])),
            llama: (slug) => fetchLlama(slug)
        });
        fs.writeFileSync(path.join(ROOT, 'payouts-state.json'), JSON.stringify(result.state) + '\n');
        fs.writeFileSync(path.join(ROOT, 'payouts.json'), JSON.stringify(result.output, null, 2) + '\n');
        console.log(`Wrote payouts.json and payouts-state.json (${result.attempted - result.failures}/${result.attempted} wallets ok)`);
        if (result.attempted && result.failures === result.attempted) process.exit(1);
    })().catch((e) => {
        console.error(e.message);
        process.exit(1);
    });
}

module.exports = { EVENTS, reconcile, classify, matchesRule, rpcTxMeta, applyRows, walletSummary, firmTotals, ownedSets, configHash, emptyState, run, units, shortKey, norm, etherscanProvider, rpcProvider, heliusProvider };
