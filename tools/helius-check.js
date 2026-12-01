#!/usr/bin/env node
// One-off read-only check of HELIUS_API_KEY against HyroTrader's payout wallet (payout-wallets-spec.md).
'use strict';
const KEY = process.env.HELIUS_API_KEY;
if (!KEY) { console.error('HELIUS_API_KEY is not set.'); process.exit(1); }
const WALLET = 'Gry8B7fxWo6qce15A1ULPM7bC8YSkWghNDWQgYMNPCsS';
const MINTS = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const since = Date.now() / 1000 - 30 * 86400;
const r2 = (n) => Math.round(n * 100) / 100;

const get = async (url, init) => {
    for (let a = 1; a <= 5; a++) {
        const res = await fetch(url, init);
        if (res.status === 429) { await sleep(1000 * a); continue; }
        const body = await res.json();
        if (!res.ok || body.error) throw new Error(`HTTP ${res.status}: ${JSON.stringify(body.error ?? body).slice(0, 200)}`);
        return body;
    }
    throw new Error('rate limited');
};

(async () => {
    // Balances through Helius RPC
    const rpc = await get(`https://mainnet.helius-rpc.com/?api-key=${KEY}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [WALLET, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }] })
    });
    for (const a of rpc.result.value) {
        const i = a.account.data.parsed.info;
        if (MINTS[i.mint]) console.log(`balance ${MINTS[i.mint]}: ${i.tokenAmount.uiAmount} (token account ${a.pubkey})`);
    }

    // Transfers through the Enhanced Transactions API, newest first, until 30 days back
    const agg = {};
    let before = '', pages = 0, txs = 0, oldest = null, newest = null, other = {};
    for (;;) {
        const url = `https://api.helius.xyz/v0/addresses/${WALLET}/transactions?api-key=${KEY}&limit=100${before ? `&before=${before}` : ''}`;
        const rows = await get(url);
        pages++;
        if (!rows.length) break;
        for (const tx of rows) {
            if (tx.timestamp < since) { before = null; break; }
            txs++; newest ??= tx.timestamp; oldest = tx.timestamp;
            for (const t of tx.tokenTransfers ?? []) {
                const sym = MINTS[t.mint];
                if (!sym) { other[t.mint] = (other[t.mint] ?? 0) + 1; continue; }
                const s = (agg[sym] ??= { outN: 0, outZero: 0, outDust: 0, outSum: 0, to: new Set(), inN: 0, inSum: 0, from: new Set(), amounts: [] });
                if (t.fromUserAccount === WALLET) {
                    s.outN++;
                    if (!t.tokenAmount) s.outZero++; else if (t.tokenAmount < 1) s.outDust++;
                    else { s.outSum += t.tokenAmount; s.to.add(t.toUserAccount); s.amounts.push(t.tokenAmount); }
                }
                if (t.toUserAccount === WALLET) { s.inN++; s.inSum += t.tokenAmount; s.from.add(t.fromUserAccount); }
            }
        }
        if (before === null) break;
        before = rows.at(-1).signature;
        if (pages >= 60) { console.log('stopped at 60 pages'); break; }
        await sleep(250);
    }
    const day = (ts) => ts && new Date(ts * 1000).toISOString().slice(0, 16);
    console.log(`pages ${pages}, txs in 30d ${txs}, range ${day(oldest)} .. ${day(newest)}`);
    for (const [sym, s] of Object.entries(agg)) {
        const a = s.amounts.sort((x, y) => x - y);
        console.log(sym, JSON.stringify({ outN: s.outN, outZero: s.outZero, outDustUnder1: s.outDust, paid: r2(s.outSum), payouts: a.length, recipients: s.to.size, median: r2(a[a.length >> 1] ?? 0), largest: r2(a.at(-1) ?? 0), inN: s.inN, inSum: r2(s.inSum), inSenders: s.from.size }));
    }
    console.log('other mints (transfer count):', JSON.stringify(Object.entries(other).sort((x, y) => y[1] - x[1]).slice(0, 10)));
})().catch((e) => { console.error('ERROR', e.message.replace(KEY, '***')); process.exit(1); });
