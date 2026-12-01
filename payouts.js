#!/usr/bin/env node
/** Fetches onchain payout stats for payoutWallets in firms.json → payouts.json. */
'use strict';

const fs = require('fs');
const path = require('path');
const { sleep } = require('./fetch-util');

const ROOT = __dirname;
const API = 'https://api.etherscan.io/v2/api';
const WINDOW_DAYS = 30, PAGE_SIZE = 1000, MAX_PAGES = 10;
const KEY = process.env.ETHERSCAN_API_KEY;
if (!KEY) { console.error('ETHERSCAN_API_KEY is not set.'); process.exit(1); }

const call = async (chainId, params) => {
    const qs = new URLSearchParams({ chainid: String(chainId), ...params, apikey: KEY });
    for (let attempt = 1; attempt <= 5; attempt++) {
        await sleep(400);
        const res = await fetch(`${API}?${qs}`);
        if (!res.ok) throw new Error(`Etherscan HTTP ${res.status}`);
        const body = await res.json();
        if (body.status === '1') return body.result;
        if (/no transactions found/i.test(body.message)) return [];
        if (/rate limit/i.test(String(body.result))) { await sleep(1000 * attempt); continue; }
        throw new Error(`Etherscan ${params.action}: ${body.message} — ${body.result}`);
    }
    throw new Error(`Etherscan ${params.action}: still rate limited after 5 attempts`);
};

const tokenTransfers = async (w, startBlock) => {
    const all = [];
    let endBlock = 999999999;
    for (;;) {
        let batch = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
            const rows = await call(w.chainId, {
                module: 'account', action: 'tokentx', address: w.address,
                contractaddress: w.tokenAddress, startblock: String(startBlock),
                endblock: String(endBlock), sort: 'desc', page: String(page), offset: String(PAGE_SIZE)
            });
            batch = batch.concat(rows);
            if (rows.length < PAGE_SIZE) break;
        }
        if (batch.length < PAGE_SIZE * MAX_PAGES) return all.concat(batch);
        const oldest = Number(batch[batch.length - 1].blockNumber);
        if (oldest >= endBlock) throw new Error(`${w.address}: more than ${PAGE_SIZE * MAX_PAGES} transfers in block ${oldest}`);
        all.push(...batch.filter((t) => Number(t.blockNumber) > oldest));
        endBlock = oldest;
    }
};

const round2 = (n) => Math.round(n * 100) / 100;
const median = (xs) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const walletStats = async (w) => {
    const addr = w.address.toLowerCase();
    const exclude = new Set((w.exclude ?? []).map((a) => a.toLowerCase()));
    const since = Math.floor(Date.now() / 1000) - WINDOW_DAYS * 86400;
    const startBlock = await call(w.chainId, { module: 'block', action: 'getblocknobytime', timestamp: String(since), closest: 'after' });
    const rows = await tokenTransfers(w, startBlock);
    const scale = 10 ** w.decimals;
    const out = rows.filter((t) => t.from.toLowerCase() === addr && !exclude.has(t.to.toLowerCase()));
    const inc = rows.filter((t) => t.to.toLowerCase() === addr);
    const amounts = out.map((t) => Number(t.value) / scale);
    const largest = out.reduce((a, t) => (!a || BigInt(t.value) > BigInt(a.value) ? t : a), null);
    const balance = await call(w.chainId, { module: 'account', action: 'tokenbalance', contractaddress: w.tokenAddress, address: w.address, tag: 'latest' });
    return {
        chainId: w.chainId, chain: w.chain, address: w.address, token: w.token, windowDays: WINDOW_DAYS,
        paidOut: round2(amounts.reduce((a, b) => a + b, 0)),
        payoutCount: out.length,
        uniqueRecipients: new Set(out.map((t) => t.to.toLowerCase())).size,
        medianPayout: round2(median(amounts)),
        largestPayout: largest && {
            amount: round2(Number(largest.value) / scale),
            hash: largest.hash,
            date: new Date(Number(largest.timeStamp) * 1000).toISOString().slice(0, 10)
        },
        lastPayout: out[0] ? new Date(Number(out[0].timeStamp) * 1000).toISOString().slice(0, 10) : null,
        fundedIn: round2(inc.reduce((a, t) => a + Number(t.value) / scale, 0)),
        excludedTransfers: rows.filter((t) => t.from.toLowerCase() === addr && exclude.has(t.to.toLowerCase())).length,
        balance: round2(Number(balance) / scale)
    };
};

(async () => {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'firms.json'), 'utf8'));
    const firms = [...(data.propFirms ?? []), ...(data.predictionMarketFirms ?? []), ...(data.cryptoPropFirms ?? [])];
    const result = { generatedAt: new Date().toISOString(), firms: {} };
    for (const f of firms) {
        for (const w of f.payoutWallets ?? []) {
            const s = await walletStats(w);
            (result.firms[f.name] ??= []).push(s);
            console.log(`${f.name} ${w.chain} ${w.token}: ${s.paidOut} paid to ${s.uniqueRecipients} wallets in ${s.payoutCount} transfers (${WINDOW_DAYS}d), balance ${s.balance}`);
        }
    }
    fs.writeFileSync(path.join(ROOT, 'payouts.json'), JSON.stringify(result, null, 2) + '\n');
    console.log('Wrote payouts.json');
})().catch((e) => { console.error(e.message); process.exit(1); });
