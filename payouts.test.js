/**
 * @file payouts.test.js
 * Unit tests for the incremental payout indexer (payouts.js): provider
 * normalisation from recorded-shape fixtures, spam/internal classification,
 * windows, lifetime totals, incremental equivalence and failure isolation.
 * No network. Run with `node --test`.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
    classify, applyRows, walletSummary, firmTotals, ownedSets, emptyState, run, units, shortKey, rpcTxMeta, EVENTS, reconcile,
    etherscanProvider, rpcProvider, heliusProvider
} = require('./payouts');

const DAY = 86400;
const NOW = Date.parse('2026-12-01T12:00:00Z');
const NOW_TS = NOW / 1000;
const W = '0x0353f53bd55b8011bad3de1d939ff4d8335cbb1d';
const HEDGE = '0x3b9e9c9f82eb1c321535fd2bc48d8db9e8e8c503';
const TRADER_A = '0x1111111111111111111111111111111111111111';
const TRADER_B = '0x2222222222222222222222222222222222222222';
const FUNDER = '0x9999999999999999999999999999999999999999';

const firm = {
    name: 'Testfirm',
    payoutWallets: [
        { chain: 'ethereum', address: W, role: 'payout', tokens: ['USDC'] },
        { chain: 'hyperliquid', address: HEDGE, role: 'internal', tokens: ['USDC'] }
    ]
};
const sets = ownedSets(firm);
let n = 0;
const tx = (from, to, amount, ageDays, id = `0xh${++n}:0`) => ({ id, hash: id.split(':')[0], ts: NOW_TS - ageDays * DAY, from, to, amount, token: 'USDC' });

test('units converts integer token amounts without float drift', () => {
    assert.equal(units('13776680000', 6), 13776.68);
    assert.equal(units('0x0', 6), 0);
    assert.equal(units('0x', 6), 0);
    assert.equal(units('0x' + (1234567n).toString(16), 6), 1.234567);
});

test('classify: payouts, internal moves, funding and spam', () => {
    const lookalike = '0x3b9e' + 'f'.repeat(32) + 'c503';
    assert.equal(shortKey(lookalike), shortKey(HEDGE));
    assert.equal(classify(tx(W, TRADER_A, 100, 0), W, sets.owned, sets.ownedShort), 'payout');
    assert.equal(classify(tx(W, HEDGE, 100, 0), W, sets.owned, sets.ownedShort), 'internalOut');
    assert.equal(classify(tx(HEDGE, W, 100, 0), W, sets.owned, sets.ownedShort), 'internalIn');
    assert.equal(classify(tx(FUNDER, W, 5000, 0), W, sets.owned, sets.ownedShort), 'fundIn');
    assert.equal(classify(tx(W, TRADER_A, 0, 0), W, sets.owned, sets.ownedShort), 'spam', 'zero value');
    assert.equal(classify(tx(W, lookalike, 5, 0), W, sets.owned, sets.ownedShort), 'spam', 'lookalike of a firm address');
    assert.equal(classify(tx(FUNDER, W, 0.001, 0), W, sets.owned, sets.ownedShort), 'spam', 'inbound dust');
    assert.equal(classify(tx(TRADER_A, TRADER_B, 5, 0), W, sets.owned, sets.ownedShort), null, 'unrelated');
});

test('a transfer re-fetched with or without its logIndex is counted once', () => {
    const id = (i, dup = '') => `0xabc:${i}:${W}:${TRADER_A}:100000000${dup}`;
    const paid = (...batches) => {
        const ws = emptyState('h');
        for (const ids of batches) applyRows(ws, ids.map((x) => tx(W, TRADER_A, 100, 1, x)), W, sets, NOW_TS);
        const s = walletSummary(firm.payoutWallets[0], ws, NOW_TS);
        return [s.paidOut.lifetime, s.payoutCount.lifetime, ws.recent.length];
    };
    assert.deepEqual(paid([id(2)], [id('')]), [100, 1, 1], 'index lost');
    assert.deepEqual(paid([id('')], [id(2)], [id('')], [id(2)]), [100, 1, 1], 'index gained, then flapping');
    // Two identical transfers in one transaction are both real.
    assert.deepEqual(paid([id(2), id(5)], [id(''), id('', '#1')]), [200, 2, 2], 'pair, index lost');
    assert.deepEqual(paid([id(''), id('', '#1')], [id(2), id(5)]), [200, 2, 2], 'pair, index gained');
});

test('windows, lifetime and recipients', () => {
    const ws = emptyState('h');
    applyRows(ws, [
        tx(W, TRADER_A, 100, 0.5),       // 24h
        tx(W, TRADER_B, 200, 3),         // 7d
        tx(W, TRADER_A, 300, 20),        // 30d
        tx(W, TRADER_B, 1000, 100),      // lifetime only (dropped from recent)
        tx(W, HEDGE, 50000, 2),          // internal
        tx(W, TRADER_A, 0, 1),           // spam
        tx(FUNDER, W, 7000, 4)           // funding
    ], W, sets, NOW_TS);
    const s = walletSummary({ chain: 'ethereum', address: W, role: 'payout', tokens: ['USDC'] }, ws, NOW_TS);
    assert.deepEqual(s.paidOut, { '24h': 100, '7d': 300, '30d': 600, lifetime: 1600 });
    assert.deepEqual(s.payoutCount, { '30d': 3, lifetime: 4 });
    assert.deepEqual(s.uniqueRecipients, { '30d': 2, lifetime: 2 });
    assert.equal(s.medianPayout30d, 200);
    assert.equal(s.largestPayout30d.amount, 300);
    assert.equal(s.internalOut30d, 50000);
    assert.equal(s.fundedIn30d, 7000);
    assert.equal(s.spamDropped, 1);
    assert.ok(ws.recent.every((r) => r.ts >= NOW_TS - 31 * DAY), 'recent is pruned');
});

test('two overlapping runs equal one run over the union', () => {
    const rows = [tx(W, TRADER_A, 10, 5), tx(W, TRADER_B, 20, 4), tx(W, TRADER_A, 0, 1.5), tx(W, TRADER_B, 40, 1), tx(FUNDER, W, 99, 0.5)];
    const once = applyRows(emptyState('h'), rows, W, sets, NOW_TS);
    const twice = applyRows(applyRows(emptyState('h'), rows.slice(0, 4), W, sets, NOW_TS), rows.slice(1), W, sets, NOW_TS);
    assert.deepEqual(twice, once);
});

test('reserve wallets report in/out, not payouts; firm totals cover payout wallets only', () => {
    const reserve = { chain: 'ethereum', address: FUNDER, role: 'reserve', tokens: ['USDC'] };
    const rs = applyRows(emptyState('r'), [tx(FUNDER, W, 500, 1), tx(TRADER_A, FUNDER, 900, 2)], FUNDER, sets, NOW_TS);
    rs.balances = { USDC: 1000 };
    const rsum = walletSummary(reserve, rs, NOW_TS);
    assert.equal(rsum.paidOut, undefined);
    assert.equal(rsum.out30d, 500);
    assert.equal(rsum.in30d, 900);
    const ps = applyRows(emptyState('p'), [tx(W, TRADER_A, 100, 1)], W, sets, NOW_TS);
    ps.balances = { USDC: 50 };
    const psum = walletSummary({ chain: 'ethereum', address: W, role: 'payout', tokens: ['USDC'] }, ps, NOW_TS);
    const t = firmTotals([psum, rsum], [ps, rs], NOW_TS);
    assert.equal(t.paidOut['30d'], 100);
    assert.equal(t.uniqueRecipients['30d'], 1);
    assert.equal(t.reserves, 1050);
});

test('two chains sum amounts once each and share the recipient set; firm-owned and yield venues are not payouts', () => {
    const sender = '0x4aabfcc667caf17275624044ca0d96fad11e2571';
    const felix = '0x8a862fd6c12f9ad34c9c2ff45ab2b6712e8cea27';
    const firm2 = {
        name: 'Carrot',
        payoutWallets: [
            { chain: 'hyperevm', address: sender, role: 'payout', tokens: ['USDC'] },
            { chain: 'arbitrum', address: sender, role: 'payout', tokens: ['USDC'] },
            { chain: 'hyperevm', address: felix, role: 'internal' }
        ]
    };
    const owned = ownedSets(firm2);
    assert.equal(classify(tx(sender, TRADER_A, 100, 1), sender, owned.owned, owned.ownedShort), 'payout');
    assert.equal(classify(tx(sender, felix, 5000, 1), sender, owned.owned, owned.ownedShort), 'internalOut');
    assert.equal(classify(tx(sender, sender, 10, 1), sender, owned.owned, owned.ownedShort), 'internalOut');
    const hyper = applyRows(emptyState('h'), [tx(sender, TRADER_A, 100, 1), tx(sender, felix, 5000, 1)], sender, owned, NOW_TS);
    const arb = applyRows(emptyState('a'), [tx(sender, TRADER_A, 40, 2), tx(sender, TRADER_B, 7, 3)], sender, owned, NOW_TS);
    const summaries = [
        walletSummary({ chain: 'hyperevm', address: sender, role: 'payout', tokens: ['USDC'] }, hyper, NOW_TS),
        walletSummary({ chain: 'arbitrum', address: sender, role: 'payout', tokens: ['USDC'] }, arb, NOW_TS)
    ];
    const totals = firmTotals(summaries, [hyper, arb], NOW_TS);
    assert.equal(totals.paidOut.lifetime, 147);
    assert.equal(totals.payoutCount.lifetime, 3);
    assert.equal(totals.uniqueRecipients.lifetime, 2);
    assert.equal(summaries[0].internalOut30d, 5000);
});

test('Carrot Funding indexes the payout sender on HyperEVM and Arbitrum and excludes yield venues', () => {
    const firms = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'firms.json'), 'utf8'));
    const carrot = firms.propFirms.find((f) => f.name === 'Carrot Funding');
    const payouts = carrot.payoutWallets.filter((w) => w.role === 'payout');
    const chains = new Set(payouts.map((w) => `${w.chain}:${w.address.toLowerCase()}`));
    assert.ok(chains.has('hyperevm:0x4aabfcc667caf17275624044ca0d96fad11e2571'));
    assert.ok(chains.has('arbitrum:0x4aabfcc667caf17275624044ca0d96fad11e2571'));
    assert.ok(chains.has('arbitrum:0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e'));
    const internal = new Set(carrot.payoutWallets.filter((w) => w.role === 'internal').map((w) => w.address.toLowerCase()));
    assert.ok(internal.has('0x8a862fd6c12f9ad34c9c2ff45ab2b6712e8cea27'));
    assert.ok(internal.has('0x00a89d7a5a02160f20150ebea7a2b5e4879a1a8b'));
    assert.ok(internal.has('0xd47426c7801e406cf5418f981c97a8e571864dc3'));
    assert.equal(classify(tx('0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e', '0xd47426c7801e406cf5418f981c97a8e571864dc3', 2750.87, 1), '0x77f252b5a4c1192efe09fcd7f9934a39c62ec85e', ownedSets(carrot).owned, ownedSets(carrot).ownedShort), 'internalOut');
});

// -----------------------------------------
// Providers against fixture responses
// -----------------------------------------

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('etherscan provider: normalises tokentx, ignores fake-symbol tokens, reads head and balance', async () => {
    const chain = { chainId: 1, marginBlocks: 300, tokens: { USDC: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 } } };
    const calls = [];
    const fetchImpl = async (url) => {
        const q = new URL(url).searchParams;
        calls.push(Object.fromEntries(q));
        if (q.get('action') === 'getblocknobytime') return json({ status: '1', message: 'OK', result: '21000000' });
        if (q.get('action') === 'tokenbalance') return json({ status: '1', message: 'OK', result: '93822280000' });
        return json({ status: '1', message: 'OK', result: [
            { blockNumber: '20999990', timeStamp: String(NOW_TS - 60), hash: '0xaa', from: W, to: TRADER_A, value: '286890000', contractAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', logIndex: '5' },
            { blockNumber: '20999991', timeStamp: String(NOW_TS - 30), hash: '0xbb', from: W, to: TRADER_B, value: '1000000', contractAddress: '0xdeadbeef00000000000000000000000000000000', logIndex: '1' }
        ] });
    };
    const p = etherscanProvider(chain, { key: 'k', fetchImpl, delay: 0 });
    const { rows, cursor } = await p.fetchNew({ address: W, tokens: ['USDC'] }, 20999000);
    assert.equal(cursor, 21000000);
    assert.equal(calls.find((c) => c.action === 'tokentx').startblock, String(20999000 - 300));
    assert.deepEqual(rows, [{ id: `0xaa:5:${W}:${TRADER_A}:286890000`, hash: '0xaa', ts: NOW_TS - 60, from: W, to: TRADER_A, amount: 286.89, token: 'USDC' }]);
    assert.deepEqual(await p.balances({ address: W, tokens: ['USDC'] }), { USDC: 93822.28 });
});

test('rpc provider: two log queries per window, block timestamps, exact ids', async () => {
    const chain = { rpcUrls: ['https://rpc.test'], maxRange: 1000, marginBlocks: 100, maxBackfillBlocks: 500, tokens: { USDC: { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6 } } };
    const pad = (a) => '0x' + a.slice(2).padStart(64, '0');
    const logQueries = [];
    const fetchImpl = async (_url, init) => {
        const { method, params } = JSON.parse(init.body);
        if (method === 'eth_blockNumber') return json({ result: '0x7d0' }); // 2000
        if (method === 'eth_getBlockByNumber') return json({ result: { timestamp: '0x' + (NOW_TS - 100).toString(16) } });
        if (method === 'eth_call') return json({ result: '0x' + (172140000n).toString(16) });
        logQueries.push(params[0]);
        const out = params[0].topics[1] !== null;
        return json({ result: out && params[0].fromBlock === '0x5dc' ? [{
            blockNumber: '0x600', transactionHash: '0xcc', logIndex: '0x3',
            topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad(W), pad(TRADER_A)],
            data: '0x' + (172140000n).toString(16)
        }] : [] });
    };
    const p = rpcProvider(chain, { fetchImpl, delay: 0 });
    const { rows, cursor } = await p.fetchNew({ address: W, tokens: ['USDC'] }, null);
    assert.equal(cursor, 2000);
    assert.equal(logQueries.length, 2, 'backfill capped to maxBackfillBlocks: one window (1500-2000) × from/to queries');
    assert.deepEqual(rows, [{ id: '0xcc:3', hash: '0xcc', ts: NOW_TS - 100, from: W, to: TRADER_A, amount: 172.14, token: 'USDC' }]);
    assert.deepEqual(await p.balances({ address: W, tokens: ['USDC'] }), { USDC: 172.14 });
});

test('rpc provider: bulk log node is discovery only, every transfer is receipt-checked on the canonical RPC', async () => {
    const USDC = '0xb88339CB7199b77E23DB6E890353E22632Ba630f';
    const chain = { rpcUrls: ['https://canon.test'], bulkLogRpc: { url: 'https://bulk.test', maxRange: 100000 }, maxRange: 1000, marginBlocks: 100, tokens: { USDC: { address: USDC, decimals: 6 } } };
    const pad = (a) => '0x' + a.slice(2).padStart(64, '0');
    const TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
    const mk = (hash, amount, idx = '0x0') => ({ address: USDC, blockNumber: '0x10', transactionHash: hash, logIndex: idx, topics: [TOPIC, pad(W), pad(TRADER_A)], data: '0x' + BigInt(amount).toString(16) });
    const bulkLogs = [mk('0xgood', 5000000), mk('0xforged', 9000000000), mk('0xsystem', 1000000)];
    const receipts = { '0xgood': { status: '0x1', logs: [mk('0xgood', 5000000)] }, '0xforged': { status: '0x1', logs: [mk('0xforged', 1)] } };
    const bulkWindows = [];
    const fetchImpl = async (url, init) => {
        const { method, params } = JSON.parse(init.body);
        if (method === 'eth_blockNumber') return json({ result: '0x7d0' });
        if (method === 'eth_getLogs') {
            assert.equal(url, 'https://bulk.test', 'discovery goes to the bulk node only');
            bulkWindows.push(params[0]);
            return json({ result: params[0].topics[1] !== null ? bulkLogs : [] });
        }
        assert.equal(url, 'https://canon.test');
        if (method === 'eth_getTransactionReceipt') return json({ result: receipts[params[0]] ?? null });
        if (method === 'eth_getBlockByNumber') return json({ result: { timestamp: '0x' + (NOW_TS - 100).toString(16) } });
        throw new Error(method);
    };
    const p = rpcProvider(chain, { fetchImpl, delay: 0 });
    const { rows, verification } = await p.fetchNew({ address: W, tokens: ['USDC'] }, null);
    assert.equal(bulkWindows.length, 2, 'one 100k window covers the whole range, from/to queries');
    assert.deepEqual(rows.map((r) => [r.hash, r.amount]), [['0xgood', 5]]);
    assert.deepEqual({ ...verification }, { method: 'receipt-check', transactions: 3, verified: 1, rejected: 1, unverifiable: 1, status: 'rejected-some' });
});

test('helius provider: owner-level transfers of tracked mints, stops at the cursor margin', async () => {
    const OWNER = 'Gry8B7fxWo6qce15A1ULPM7bC8YSkWghNDWQgYMNPCsS';
    const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
    const chain = { marginSeconds: 3600, tokens: { USDT: { mint: USDT, decimals: 6 } } };
    const pages = [
        [
            { signature: 's3', timestamp: NOW_TS - 60, tokenTransfers: [{ mint: USDT, fromUserAccount: OWNER, toUserAccount: 'TraderA', tokenAmount: 390 }, { mint: 'OtherMint', fromUserAccount: OWNER, toUserAccount: 'X', tokenAmount: 1 }] },
            { signature: 's2', timestamp: NOW_TS - 120, transactionError: { x: 1 }, tokenTransfers: [{ mint: USDT, fromUserAccount: OWNER, toUserAccount: 'TraderB', tokenAmount: 5 }] }
        ],
        [{ signature: 's1', timestamp: NOW_TS - 10 * 3600, tokenTransfers: [{ mint: USDT, fromUserAccount: OWNER, toUserAccount: 'TraderC', tokenAmount: 7 }] }]
    ];
    let page = 0;
    const fetchImpl = async (url) => {
        if (url.includes('helius-rpc')) return json({ result: { value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: 883.971915 } } } } } }] } });
        return json(pages[page++] ?? []);
    };
    const p = heliusProvider(chain, { key: 'k', fetchImpl, delay: 0 });
    const { rows, cursor } = await p.fetchNew({ address: OWNER, tokens: ['USDT'] }, NOW_TS - 2 * 3600);
    assert.equal(cursor, NOW_TS - 60);
    assert.deepEqual(rows, [{ id: 's3:0', hash: 's3', ts: NOW_TS - 60, from: OWNER, to: 'TraderA', amount: 390, token: 'USDT' }]);
    assert.equal(page, 2, 'second page read, stopped at the transfer older than cursor minus margin');
    assert.deepEqual(await p.balances({ address: OWNER, tokens: ['USDT'] }), { USDT: 883.97 });
});

test('rules: only outflows sent through the payout function count; referrals and other moves are split out', async () => {
    const PAY = '0x47afff3b';
    const REF = '0xc9d80a52';
    const ruled = { name: 'Ruled', payoutWallets: [{ chain: 'ethereum', address: W, role: 'payout', tokens: ['USDC'], rules: [{ selector: PAY, kind: 'payout' }, { selector: REF, kind: 'affiliate' }] }] };
    const rows = [
        { ...tx(W, TRADER_A, 500, 1, '0xp1:0') },   // via payout()
        { ...tx(W, TRADER_B, 40, 1, '0xr1:0') },    // via deliver() (referral)
        { ...tx(W, FUNDER, 10000, 2, '0xo1:0') },   // plain transfer from the wallet itself
        { ...tx(FUNDER, W, 9000, 3, '0xi1:0') }     // funding: never looked up
    ];
    const asked = [];
    const meta = { '0xp1': { selector: PAY, txFrom: TRADER_A, txTo: HEDGE }, '0xr1': { selector: REF, txFrom: TRADER_A, txTo: W }, '0xo1': { selector: '0xa9059cbb', txFrom: W, txTo: W } };
    const providers = {
        etherscan: () => ({
            fetchNew: async () => ({ rows: rows.map((r) => ({ ...r })), cursor: 1 }),
            txMeta: async (hashes) => { asked.push(...hashes); return new Map(hashes.map((h) => [h, meta[h]])); },
            balances: async () => ({ USDC: 0 })
        })
    };
    const { output } = await run({ firmsData: { propFirms: [ruled] }, chains: { ethereum: { provider: 'etherscan' } }, state: { wallets: {} }, providers, now: NOW });
    const w = output.firms.Ruled.wallets[0];
    assert.deepEqual(asked.sort(), ['0xo1', '0xp1', '0xr1'], 'only outside outflows are looked up');
    assert.equal(w.paidOut['30d'], 500);
    assert.equal(w.payoutCount['30d'], 1);
    assert.equal(w.uniqueRecipients['30d'], 1);
    assert.deepEqual(w.affiliatePaid, { '30d': 40, count30d: 1, lifetime: 40 });
    assert.deepEqual(w.otherOut, { '30d': 10000, count30d: 1, lifetime: 10000 });
    assert.equal(output.firms.Ruled.totals.paidOut['30d'], 500);
});

test('rpcTxMeta reads selector/from/to and falls back to the next URL when one has no tx', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push(url);
        const { params } = JSON.parse(init.body);
        if (url === 'https://pruned.test') return json({ result: null });
        return json({ result: { hash: params[0], input: '0x47AFFF3B' + '0'.repeat(64), from: '0xAbC0000000000000000000000000000000000001', to: '0x6E810d5c33a4355cE1b4107F5722787bFD7AcF24' } });
    };
    const meta = await rpcTxMeta(['https://pruned.test', 'https://archive.test'], ['0xaa', '0xaa'], { fetchImpl });
    assert.deepEqual(meta.get('0xaa'), { selector: '0x47afff3b', txFrom: '0xabc0000000000000000000000000000000000001', txTo: '0x6e810d5c33a4355ce1b4107f5722787bfd7acf24' });
    assert.deepEqual(calls, ['https://pruned.test', 'https://archive.test'], 'deduped hashes, rotated after a null result');
});

test('proprPayout event: decodes the real PayoutEvent layout and labels reasons', () => {
    // Log from tx 0xed3b1219…aaa1 (reason 1, 488.17523 USDC from the hot wallet to 0x36c4…4aa3)
    const log = {
        topics: ['0x1adedce83ef089c73bed3c3c8f8d0645e65fecd86c642dfb1564bf5a4465e93d', '0x' + '1'.padStart(64, '0'),
            '0x75774d4663437033697247410000000000000000000000000000000000000000', '0x35594e3655764a52717274700000000000000000000000000000000000000000'],
        data: '0x' + ['53354e61336e6b776d4e4d680000000000000000000000000000000000000000',
            '000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', '000000000000000000000000000000000000000000000000000000001d18f67e',
            '0000000000000000000000000353f53bd55b8011bad3de1d939ff4d8335cbb1d', '00000000000000000000000036c4955124544f8670707c9594260b3044414aa3',
            '0000000000000000000000000353f53bd55b8011bad3de1d939ff4d8335cbb1d'].join('')
    };
    const e = EVENTS.proprPayout.decode(log);
    assert.equal(e.kind, 'payout');
    assert.equal(e.token, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48');
    assert.equal(units(e.raw, 6), 488.17523);
    assert.equal(e.from, W);
    assert.equal(e.to, '0x36c4955124544f8670707c9594260b3044414aa3');
    const reason = (r) => EVENTS.proprPayout.decode({ ...log, topics: [log.topics[0], '0x' + r.toString(16).padStart(64, '0'), ...log.topics.slice(2)] }).kind;
    assert.equal(reason(2), 'affiliate');
    assert.equal(reason(3), 'otherOut');
});

test('etherscan event fetch: does not stop at a short (block-trimmed) page', async () => {
    // 2,500 PayoutEvents, 5 per block; the fake API returns at most 1000 rows trimmed to whole
    // blocks (so 999-row pages happen), like Etherscan getLogs.
    const enc = (n) => n.toString(16).padStart(64, '0');
    const logs = Array.from({ length: 2500 }, (_, i) => ({
        blockNumber: '0x' + (1000 + Math.floor(i / 5)).toString(16), logIndex: '0x' + (i % 5).toString(16),
        transactionHash: `0xt${i}`, timeStamp: '0x' + (NOW_TS - 3600).toString(16),
        topics: [EVENTS.proprPayout.topic0, '0x' + enc(1), '0x' + enc(0), '0x' + enc(0)],
        data: '0x' + [enc(0), enc(0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48n), enc(1000000), enc(BigInt(W)), enc(BigInt(TRADER_A)), enc(0)].join('')
    }));
    const fetchImpl = async (url) => {
        const q = new URL(url).searchParams;
        if (q.get('action') === 'getblocknobytime') return json({ status: '1', message: 'OK', result: '5000' });
        const from = Number(q.get('fromBlock'));
        let page = logs.filter((l) => parseInt(l.blockNumber, 16) >= from).slice(0, 1000);
        if (page.length === 1000) { const lastBlock = page[999].blockNumber; page = page.filter((l) => l.blockNumber !== lastBlock); page.push(...logs.filter((l) => l.blockNumber === lastBlock).slice(0, 4)); }
        return json(page.length ? { status: '1', message: 'OK', result: page } : { status: '0', message: 'No records found', result: [] });
    };
    const chain = { chainId: 1, marginBlocks: 300, tokens: { USDC: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6 } } };
    const p = etherscanProvider(chain, { key: 'k', fetchImpl, delay: 0 });
    const { rows } = await p.fetchNew({ address: '0x6e810d5c33a4355ce1b4107f5722787bfd7acf24', tokens: ['USDC'], event: 'proprPayout' }, null);
    assert.equal(rows.length, 2500);
    assert.ok(rows.every((r) => r.kind === 'payout' && r.amount === 1 && r.to === TRADER_A));
});

test('event rows: kind from the event, recipient is the counterparty, firm-owned recipients are internal', () => {
    const DIST = '0x6e810d5c33a4355ce1b4107f5722787bfd7acf24';
    const ws = applyRows(emptyState('e'), [
        { ...tx(W, TRADER_A, 300, 1, '0xe1:0'), kind: 'payout' },
        { ...tx(W, TRADER_B, 25, 1, '0xe2:0'), kind: 'affiliate' },
        { ...tx(W, HEDGE, 900, 1, '0xe3:0'), kind: 'payout' }
    ], DIST, sets, NOW_TS);
    const s = walletSummary({ chain: 'ethereum', address: DIST, role: 'payout', tokens: ['USDC'] }, ws, NOW_TS);
    assert.equal(s.paidOut['30d'], 300);
    assert.deepEqual(ws.recipients, [TRADER_A]);
    assert.equal(s.affiliatePaid['30d'], 25);
    assert.equal(s.internalOut30d, 900);
});

test('outflowKind: a referral wallet reports affiliates, not trader payouts', () => {
    const ws = applyRows(emptyState('a'), [tx(W, TRADER_A, 80, 1), tx(W, HEDGE, 5000, 1)], W, sets, NOW_TS, { outflowKind: 'affiliate' });
    const s = walletSummary({ chain: 'arbitrum', address: W, role: 'payout', tokens: ['USDC'] }, ws, NOW_TS);
    assert.equal(s.paidOut['30d'], 0);
    assert.equal(s.affiliatePaid['30d'], 80);
});

test('reconcile: compares complete days with the self-report (traders) and DefiLlama (traders + affiliates)', () => {
    const ws = emptyState('c');
    ws.daily = {
        '2026-11-28': { payout: 100, payoutCount: 1, affiliate: 10 },
        '2026-11-29': { payout: 200, payoutCount: 2 },
        '2026-11-30': { payout: 50, payoutCount: 1 },
        '2026-12-01': { payout: 999, payoutCount: 9 } // today: never compared
    };
    const selfDays = [{ date: '2026-11-28', payoutUsd: 100 }, { date: '2026-11-29', payoutUsd: 200 }, { date: '2026-11-30', payoutUsd: 60 }, { date: '2026-12-01', payoutUsd: 5 }];
    const chart = [['2026-11-28', 110], ['2026-11-29', 200], ['2026-11-30', 50]].map(([d, v]) => [Date.parse(d) / 1000, v]);
    const c = reconcile([ws], selfDays, chart, NOW_TS);
    assert.deepEqual(c.selfReport, { from: '2026-11-28', to: '2026-11-30', days: 3, ours: 350, reported: 360, diffPct: -2.78, ok: true });
    assert.deepEqual(c.defillama, { from: '2026-11-28', to: '2026-11-30', days: 3, ours: 360, reported: 360, diffPct: 0, ok: true });
    const off = reconcile([ws], [{ date: '2026-11-29', payoutUsd: 150 }], null, NOW_TS);
    assert.equal(off.selfReport.ok, false, '200 vs 150 is outside 3%');
});

test('showBalance: false never fetches, stores or outputs a balance', async () => {
    let balanceCalls = 0;
    const providers = {
        helius: () => ({
            fetchNew: async () => ({ rows: [tx(W, TRADER_A, 390, 1, 'sig1:0')], cursor: NOW_TS }),
            balances: async () => { balanceCalls++; return { USDT: 884 }; }
        })
    };
    const hidden = { name: 'Hidden', payoutWallets: [{ chain: 'solana', address: W, role: 'payout', tokens: ['USDT'], showBalance: false }] };
    const { output, state } = await run({ firmsData: { cryptoPropFirms: [hidden] }, chains: { solana: { provider: 'helius' } }, state: { wallets: {} }, providers, now: NOW });
    assert.equal(balanceCalls, 0);
    assert.equal(output.firms.Hidden.wallets[0].balances, null);
    assert.equal(output.firms.Hidden.totals.reserves, 0);
    assert.deepEqual(Object.values(state.wallets)[0].balances, {});
    assert.equal(output.firms.Hidden.wallets[0].paidOut['30d'], 390);
});

// -----------------------------------------
// run(): failure isolation and config resets
// -----------------------------------------

test('run keeps a failed wallet\'s last good state, resets on config change', async () => {
    const chains = { ethereum: { provider: 'etherscan' }, hyperliquid: { provider: 'none' } };
    const firmsData = { propFirms: [firm] };
    let fail = false;
    const providers = {
        etherscan: () => ({
            fetchNew: async (w, cursor) => {
                if (fail) throw new Error('boom');
                return { rows: cursor == null ? [tx(W, TRADER_A, 100, 1, '0xr1:0')] : [tx(W, TRADER_B, 50, 0.1, '0xr2:0')], cursor: (cursor ?? 0) + 10 };
            },
            balances: async () => ({ USDC: 5 })
        })
    };
    const first = await run({ firmsData, chains, state: { wallets: {} }, providers, now: NOW });
    assert.equal(first.failures, 0);
    assert.equal(first.output.firms.Testfirm.totals.paidOut['30d'], 100);
    assert.equal(Object.keys(first.state.wallets).length, 1, 'internal wallets are never fetched');

    fail = true;
    const failed = await run({ firmsData, chains, state: first.state, providers, now: NOW + 3600e3 });
    assert.equal(failed.failures, 1);
    const key = Object.keys(failed.state.wallets)[0];
    assert.equal(failed.state.wallets[key].error, 'boom');
    assert.equal(failed.state.wallets[key].cursor, 10);
    assert.equal(failed.output.firms.Testfirm.wallets[0].paidOut.lifetime, 100);

    fail = false;
    const second = await run({ firmsData, chains, state: failed.state, providers, now: NOW + 7200e3 });
    assert.equal(second.output.firms.Testfirm.wallets[0].paidOut.lifetime, 150);
    assert.equal(second.output.firms.Testfirm.wallets[0].error, null);

    const changed = { propFirms: [{ ...firm, payoutWallets: [...firm.payoutWallets, { chain: 'ethereum', address: TRADER_B, role: 'internal', tokens: ['USDC'] }] }] };
    const reset = await run({ firmsData: changed, chains, state: second.state, providers, now: NOW + 7200e3 });
    const w = reset.output.firms.Testfirm.wallets[0];
    assert.equal(w.paidOut.lifetime, 100, 'state reset and re-backfilled');
});
