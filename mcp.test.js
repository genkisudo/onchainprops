/**
 * Tests for the Onchain Props MCP server (_mcp/server.mjs and the Worker transport in _mcp/worker.mjs),
 * run against the committed firms.json and payouts.json.
 */
'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const firms = JSON.parse(fs.readFileSync(path.join(__dirname, 'firms.json'), 'utf8'));
const payouts = JSON.parse(fs.readFileSync(path.join(__dirname, 'payouts.json'), 'utf8'));
const data = { firms, payouts };
const allFirms = [...firms.propFirms, ...firms.predictionMarketFirms, ...firms.cryptoPropFirms];
const visible = allFirms.filter((f) => !f.hidden);
const hidden = allFirms.filter((f) => f.hidden);

let handleRpc, worker;
before(async () => {
    ({ handleRpc } = await import('./_mcp/server.mjs'));
    worker = (await import('./_mcp/worker.mjs')).default;
});

let nextId = 1;
const call = (name, args = {}) => {
    const res = handleRpc({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }, data);
    assert.ok(res.result, JSON.stringify(res));
    return res.result;
};

test('initialize negotiates the protocol version and advertises tools', () => {
    const res = handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, data);
    assert.equal(res.result.protocolVersion, '2025-06-18');
    assert.ok(res.result.capabilities.tools);
    assert.equal(res.result.serverInfo.name, 'onchainprops');
    const unknown = handleRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, data);
    assert.match(unknown.result.protocolVersion, /^\d{4}-\d{2}-\d{2}$/);
});

test('notifications get no response; unknown methods and tools are errors', () => {
    assert.equal(handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, data), null);
    assert.equal(handleRpc({ jsonrpc: '2.0', id: 1, method: 'nope' }, data).error.code, -32601);
    assert.equal(handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nope' } }, data).error.code, -32602);
    assert.equal(handleRpc({ id: 1, method: 'ping' }, data).error.code, -32600);
});

test('tools/list exposes the four read-only tools', () => {
    const { tools } = handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, data).result;
    assert.deepEqual(tools.map((t) => t.name), ['list_firms', 'get_firm', 'compare_firms', 'get_payout_stats']);
    for (const t of tools) assert.equal(t.inputSchema.type, 'object');
});

test('list_firms returns every visible firm and never a hidden one', () => {
    const out = call('list_firms').structuredContent;
    assert.deepEqual(out.firms.map((f) => f.name).sort(), visible.map((f) => f.name).sort());
    for (const f of hidden) assert.ok(!JSON.stringify(out).includes(f.name), `${f.name} is hidden`);
    for (const f of out.firms) assert.match(f.reviewUrl, /^https:\/\/onchainprops\.xyz\/firms\/[a-z0-9-]+$/);
    for (const f of out.firms) assert.ok(fs.existsSync(path.join(__dirname, `${f.reviewUrl.replace('https://onchainprops.xyz/', '')}.html`)), f.reviewUrl);
});

test('list_firms filters and sorts', () => {
    const instant = call('list_firms', { payout: 'instant' }).structuredContent.firms;
    assert.ok(instant.length > 0);
    for (const f of instant) assert.equal(f.payoutCategory, 'Instant');
    const pm = call('list_firms', { category: 'prediction-markets' }).structuredContent.firms;
    assert.deepEqual(pm.map((f) => f.name).sort(), firms.predictionMarketFirms.filter((f) => !f.hidden).map((f) => f.name).sort());
    for (const f of call('list_firms', { verifiedPayoutsOnly: true }).structuredContent.firms) assert.equal(f.payoutsVerifiedOnchain, 'Yes');
    for (const f of call('list_firms', { chain: 'hyperliquid' }).structuredContent.firms) assert.match(f.chain, /hyperliquid/i);
    const bySplit = call('list_firms', { sortBy: 'split' }).structuredContent.firms;
    assert.ok(bySplit.length === visible.length);
});

test('get_firm finds firms by name or slug and leaves internal fields out', () => {
    for (const q of ['Hypernova', 'hypernova', 'HYPERNOVA', 'vanta-trading', 'Vanta']) {
        const r = call('get_firm', { firm: q });
        assert.ok(!r.isError, q);
    }
    const hn = call('get_firm', { firm: 'hypernova' }).structuredContent;
    assert.equal(hn.name, 'Hypernova');
    assert.equal(typeof hn.onchainPayouts.traderPayoutsUsd['30d'], 'number');
    const text = JSON.stringify(hn);
    for (const k of ['priceCheckedAt', 'lastVerified', 'payoutChecks', 'selector', 'hidden', 'pageHook']) assert.ok(!text.includes(`"${k}"`), k);
});

test('get_firm refuses hidden and unknown firms with a helpful error', () => {
    for (const q of [...hidden.map((f) => f.name), 'not a real firm']) {
        const r = call('get_firm', { firm: q });
        assert.equal(r.isError, true, q);
        assert.match(r.content[0].text, /Known firms:/);
    }
});

test('compare_firms and get_payout_stats', () => {
    const cmp = call('compare_firms', { firms: ['hypernova', 'propr', 'Propr'] }).structuredContent;
    assert.deepEqual(cmp.firms.map((f) => f.name), ['Hypernova', 'Propr']);
    assert.equal(call('compare_firms', { firms: ['hypernova'] }).isError, true);
    const all = call('get_payout_stats').structuredContent;
    const visibleNames = new Set(visible.map((f) => f.name));
    for (const f of all.firms) assert.ok(visibleNames.has(f.firm), f.firm);
    const one = call('get_payout_stats', { firm: 'propr' }).structuredContent;
    assert.equal(one.firm, 'Propr');
    assert.ok(one.wallets.length > 0);
    assert.ok(one.wallets.every((w) => w.role !== 'internal'));
    for (const r of [one, call('get_firm', { firm: 'hypernova' }).structuredContent]) {
        assert.ok(!/crossCheck|selfReport|defillama/i.test(JSON.stringify(r)), 'cross-checks stay off the MCP until the methodology is published');
    }
});

test('worker speaks Streamable HTTP over the published JSON', async () => {
    const realFetch = global.fetch;
    global.fetch = async (url) => {
        const file = new URL(url).pathname.slice(1);
        return new Response(JSON.stringify(data[file.replace('.json', '')]), { status: 200 });
    };
    try {
        const post = (body) => worker.fetch(new Request('https://onchainprops.xyz/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) }));
        const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
        assert.equal(init.status, 200);
        assert.equal((await init.json()).result.serverInfo.name, 'onchainprops');
        assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
        const listed = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_firms', arguments: {} } })).json();
        assert.equal(listed.result.structuredContent.count, visible.length);
        const batch = await (await post([{ jsonrpc: '2.0', id: 3, method: 'ping' }, { jsonrpc: '2.0', id: 4, method: 'tools/list' }])).json();
        assert.equal(batch.length, 2);
        const info = await worker.fetch(new Request('https://onchainprops.xyz/mcp'));
        assert.equal((await info.json()).tools.length, 4);
        assert.equal((await worker.fetch(new Request('https://onchainprops.xyz/mcp', { headers: { Accept: 'text/event-stream' } }))).status, 405);
        const bad = await worker.fetch(new Request('https://onchainprops.xyz/mcp', { method: 'POST', body: '{' }));
        assert.equal(bad.status, 400);
    } finally {
        global.fetch = realFetch;
    }
});

test('no tool returns payout cross-checks for any firm', () => {
    const outputs = [call('list_firms'), call('get_payout_stats')];
    for (const f of visible) {
        outputs.push(call('get_firm', { firm: f.name }), call('get_payout_stats', { firm: f.name }));
    }
    outputs.push(call('compare_firms', { firms: visible.slice(0, 6).map((f) => f.name) }));
    const text = JSON.stringify(outputs);
    assert.ok(!/crossCheck|selfReport|defillama|diffPct/i.test(text), 'cross-checks stay off the MCP until the methodology is published');
});
