#!/usr/bin/env node
// One-off Phase 0 checks for payout-wallets-spec.md (section 10). Read-only Etherscan V2 calls.
//   ETHERSCAN_API_KEY=... node tools/phase0-check.js
'use strict';
const KEY = process.env.ETHERSCAN_API_KEY;
if (!KEY) { console.error('ETHERSCAN_API_KEY is not set.'); process.exit(1); }
const API = 'https://api.etherscan.io/v2/api';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400;
const now = Math.floor(Date.now() / 1000);

const call = async (chainId, params) => {
    const qs = new URLSearchParams({ chainid: String(chainId), ...params, apikey: KEY });
    for (let a = 1; a <= 5; a++) {
        await sleep(400);
        const body = await (await fetch(`${API}?${qs}`)).json();
        if (body.status === '1') return body.result;
        if (/no (transactions|records) found/i.test(body.message) || body.result?.length === 0) return [];
        if (/rate limit/i.test(String(body.result))) { await sleep(1000 * a); continue; }
        throw new Error(`${params.action} on ${chainId}: ${body.message} — ${body.result}`);
    }
    throw new Error('rate limited');
};

/** Up to 10k most recent token transfers (all tokens, or one contract). */
const tokentx = async (chainId, address, contractaddress) => {
    let all = [];
    for (let page = 1; page <= 10; page++) {
        const rows = await call(chainId, { module: 'account', action: 'tokentx', address, ...(contractaddress && { contractaddress }), sort: 'desc', page: String(page), offset: '1000' });
        all = all.concat(rows);
        if (rows.length < 1000) break;
    }
    return all;
};
const day = (ts) => new Date(Number(ts) * 1000).toISOString().slice(0, 10);
const amt = (t) => Number(t.value) / 10 ** Number(t.tokenDecimal);
const r2 = (n) => Math.round(n * 100) / 100;
const short = (a) => a.toLowerCase().slice(2, 6) + a.toLowerCase().slice(-4);

/** Per-token in/out summary of a wallet's token transfers. */
const summarize = (rows, address) => {
    const a = address.toLowerCase();
    const by = {};
    for (const t of rows) {
        const k = `${t.tokenSymbol} ${t.contractAddress}`;
        const s = (by[k] ??= { outN: 0, outZero: 0, outSum: 0, outTo: new Set(), inN: 0, inSum: 0, inFrom: new Set(), first: t.timeStamp, last: t.timeStamp });
        s.first = Math.min(s.first, t.timeStamp); s.last = Math.max(s.last, t.timeStamp);
        if (t.from.toLowerCase() === a) { s.outN++; if (t.value === '0') s.outZero++; s.outSum += amt(t); s.outTo.add(t.to.toLowerCase()); }
        if (t.to.toLowerCase() === a) { s.inN++; s.inSum += amt(t); s.inFrom.add(t.from.toLowerCase()); }
    }
    return Object.fromEntries(Object.entries(by).map(([k, s]) => [k, {
        outN: s.outN, outZero: s.outZero, outSum: r2(s.outSum), outRecipients: s.outTo.size,
        inN: s.inN, inSum: r2(s.inSum), inSenders: s.inFrom.size,
        topRecipients: [...s.outTo].slice(0, 5), topSenders: [...s.inFrom].slice(0, 5),
        range: `${day(s.first)}..${day(s.last)}`
    }]));
};

/** Most-called contracts + methods from a wallet's normal txs (what the EOA actually does). */
const txProfile = async (chainId, address) => {
    const rows = await call(chainId, { module: 'account', action: 'txlist', address, sort: 'desc', page: '1', offset: '1000' });
    const a = address.toLowerCase();
    const sent = rows.filter((t) => t.from.toLowerCase() === a);
    const by = {};
    for (const t of sent) { const k = `${t.to} ${t.functionName?.split('(')[0] || t.methodId}`; by[k] = (by[k] ?? 0) + 1; }
    return {
        txs: rows.length, sent: sent.length,
        range: rows.length ? `${day(rows.at(-1).timeStamp)}..${day(rows[0].timeStamp)}` : null,
        top: Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 8)
    };
};

const section = (t) => console.log(`\n===== ${t} =====`);
const show = (label, v) => console.log(`${label}:\n${JSON.stringify(v, null, 2)}`);

const round2 = async () => {
    const AU = '0xaf88d065e77c8cc2239327c5edb3a432268e5831';
    section('Carrot Arbitrum Safes behind the executor (Zodiac Roles avatars)');
    for (const safe of ['0xa6287941fd8f70194ec253722dff1519946f368f', '0xaed7e2302a101b7e5b5f0183c623eac7772ce0d8']) {
        try {
            const rows = await tokentx(42161, safe, AU);
            const s = safe.toLowerCase();
            const out = rows.filter((t) => t.from.toLowerCase() === s && t.value !== '0');
            const byMonth = {};
            for (const t of out) { const m = day(t.timeStamp).slice(0, 7); byMonth[m] = r2((byMonth[m] ?? 0) + amt(t)); }
            const topTo = {};
            for (const t of out) topTo[t.to.toLowerCase()] = (topTo[t.to.toLowerCase()] ?? 0) + 1;
            show(`safe ${safe}`, {
                ...summarize(rows, safe), realOut: out.length, byMonth,
                topRecipientsByCount: Object.entries(topTo).sort((x, y) => y[1] - x[1]).slice(0, 8),
                balanceUSDC: Number(await call(42161, { module: 'account', action: 'tokenbalance', contractaddress: AU, address: safe, tag: 'latest' })) / 1e6
            });
        } catch (e) { console.log(`safe ${safe}: ERROR ${e.message}`); }
    }
    section('Carrot HyperEVM via public RPC');
    const RPC = 'https://rpc.hyperliquid.xyz/evm';
    const rpc = async (method, params) => {
        for (let a = 1; a <= 5; a++) {
            await sleep(1500 * a);
            const j = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
            if (!j.error) return j.result;
            if (a === 5) throw new Error(JSON.stringify(j.error));
        }
    };
    const tokens = { USDC: '0xb88339CB7199b77E23DB6E890353E22632Ba630f', USDT0: '0xB8CE59FC3717ada4C02eaDF9682A9e934F625ebb' };
    for (const [role, addr] of Object.entries({ executor: '0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e', multisig: '0xada3df31614438ec8c96470148d52ce30a037071', vault: '0xb3dca456864678b906854b3d118369c021b0df66', integrations: '0xe081b03dbaca5f0dacdd4c61e5bb665db1c2396d' })) {
        try {
            const res = { nonce: parseInt(await rpc('eth_getTransactionCount', [addr, 'latest'])), hype: parseInt(await rpc('eth_getBalance', [addr, 'latest'])) / 1e18 };
            for (const [sym, tok] of Object.entries(tokens)) res[sym] = parseInt(await rpc('eth_call', [{ to: tok, data: '0x70a08231' + addr.slice(2).padStart(64, '0') }, 'latest']), 16) / 1e6;
            show(`HyperEVM ${role} ${addr}`, res);
        } catch (e) { console.log(`HyperEVM ${role}: ERROR ${e.message}`); }
    }
};

(async () => {
    if (process.env.PHASE === '2') return round2();
    // 1. Carrot: what and where does the payout executor pay?
    section('Carrot Funding');
    const carrot = {
        executor: '0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e',
        multisig: '0xada3df31614438ec8c96470148d52ce30a037071',
        vault: '0xb3dca456864678b906854b3d118369c021b0df66'
    };
    for (const [chainId, chain] of [[42161, 'Arbitrum'], [999, 'HyperEVM']]) {
        for (const [role, addr] of Object.entries(carrot)) {
            try {
                show(`${chain} ${role} ${addr} token transfers`, summarize(await tokentx(chainId, addr), addr));
                if (role === 'executor') show(`${chain} executor tx profile`, await txProfile(chainId, addr));
            } catch (e) { console.log(`${chain} ${role}: ERROR ${e.message}`); }
        }
    }

    // 2. Propr: how much of the current 30-day payout data is spam?
    section('Propr (Ethereum USDC, last 30 days)');
    const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
    const own = ['0x0353f53BD55b8011BAD3dE1D939FF4D8335cbB1d', '0x6E810d5c33a4355cE1b4107F5722787bFD7AcF24', '0x3b9e9c9f82eb1C321535FD2Bc48d8DB9E8E8c503'].map((x) => x.toLowerCase());
    const ownShort = new Set(own.map(short));
    for (const w of own.slice(0, 2)) {
        try {
            const rows = (await tokentx(1, w, USDC)).filter((t) => now - t.timeStamp <= 30 * DAY);
            const out = rows.filter((t) => t.from.toLowerCase() === w);
            const zero = out.filter((t) => t.value === '0');
            const internal = out.filter((t) => own.includes(t.to.toLowerCase()));
            const lookalike = out.filter((t) => t.value !== '0' && !own.includes(t.to.toLowerCase()) && ownShort.has(short(t.to)));
            const dust = out.filter((t) => t.value !== '0' && amt(t) < 1);
            const real = out.filter((t) => t.value !== '0' && !own.includes(t.to.toLowerCase()) && !ownShort.has(short(t.to)));
            const amts = real.map(amt).sort((x, y) => x - y);
            show(`wallet ${w}`, {
                outAll: out.length, recipientsAll: new Set(out.map((t) => t.to.toLowerCase())).size, paidAll: r2(out.reduce((s, t) => s + amt(t), 0)),
                zeroValue: zero.length, zeroValueRecipients: new Set(zero.map((t) => t.to.toLowerCase())).size,
                internal: internal.length, internalSum: r2(internal.reduce((s, t) => s + amt(t), 0)),
                lookalikeNonZero: lookalike.length, dustUnder1: dust.length,
                clean: { count: real.length, recipients: new Set(real.map((t) => t.to.toLowerCase())).size, paid: r2(amts.reduce((s, x) => s + x, 0)), median: r2(amts[Math.floor(amts.length / 2)] ?? 0), largest: r2(amts.at(-1) ?? 0) },
                inflows: rows.filter((t) => t.to.toLowerCase() === w).length
            });
        } catch (e) { console.log(`Propr ${w}: ERROR ${e.message}`); }
    }

    // 3. Iceberg treasury: what does it hold and move?
    section('Iceberg treasury (Arbitrum)');
    const treasury = '0xcc3278659a5b221af51752d50b441d02f9da0d9b';
    try {
        const rows = await tokentx(42161, treasury);
        show('token transfers', summarize(rows, treasury));
        const tokens = [...new Map(rows.map((t) => [t.contractAddress, t])).values()];
        for (const t of tokens) {
            const bal = await call(42161, { module: 'account', action: 'tokenbalance', contractaddress: t.contractAddress, address: treasury, tag: 'latest' });
            console.log(`balance ${t.tokenSymbol} (${t.contractAddress}): ${Number(bal) / 10 ** Number(t.tokenDecimal)}`);
        }
        const eth = await call(42161, { module: 'account', action: 'balance', address: treasury, tag: 'latest' });
        console.log(`balance ETH: ${Number(eth) / 1e18}`);
    } catch (e) { console.log(`Iceberg treasury: ERROR ${e.message}`); }
})().catch((e) => { console.error(e); process.exit(1); });
