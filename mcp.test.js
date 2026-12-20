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
const recentPayouts = JSON.parse(fs.readFileSync(path.join(__dirname, 'recent-payouts.json'), 'utf8'));
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const vanta = { vault: readJson('vault.json'), buyback: readJson('buyback.json'), balance: readJson('balance.json') };
const data = { firms, payouts, recentPayouts, vanta };
const allFirms = [...firms.propFirms, ...firms.predictionMarketFirms, ...firms.cryptoPropFirms];
const visible = allFirms.filter((f) => !f.hidden);
const hidden = allFirms.filter((f) => f.hidden);
const unconfirmed = visible.filter((f) => (f.payoutWallets ?? []).some((w) => w.role === 'payout' && w.show === false));

let handleRpc, worker, clientLabel, SERVER_INFO;
before(async () => {
    ({ handleRpc, SERVER_INFO } = await import('./_mcp/server.mjs'));
    ({ default: worker, clientLabel } = await import('./_mcp/worker.mjs'));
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

test('tools/list exposes the read-only tools', () => {
    const { tools } = handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, data).result;
    assert.deepEqual(tools.map((t) => t.name), ['list_firms', 'get_firm', 'compare_firms', 'get_payout_stats', 'get_recent_payouts']);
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
    for (const f of visible) assert.equal(call('get_firm', { firm: f.name }).structuredContent.websiteIsAffiliateLink === true, f.isAffiliate === true, f.name);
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
    const files = { 'firms.json': firms, 'payouts.json': payouts, 'recent-payouts.json': recentPayouts, 'vault.json': vanta.vault, 'buyback.json': vanta.buyback, 'balance.json': vanta.balance };
    global.fetch = async (url) => {
        const u = new URL(url);
        if (u.hostname === 'api2.amplitude.com') return new Response('{}', { status: 200 });
        return new Response(JSON.stringify(files[u.pathname.slice(1)]), { status: 200 });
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
        assert.equal((await info.json()).tools.length, 5);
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

test('recent-payouts.json is the latest trader payouts of shown wallets, with explorer links', () => {
    const { recentPayoutsJson, RECENT_PAYOUTS_PER_FIRM } = require('./_lib/api');
    const chains = JSON.parse(fs.readFileSync(path.join(__dirname, 'chains.json'), 'utf8'));
    const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'payouts-state.json'), 'utf8'));
    assert.deepEqual(recentPayoutsJson({ visibleFirms: visible, payouts, payoutsState: state, chains }), recentPayouts);
    const visibleNames = new Set(visible.map((f) => f.name));
    for (const [name, { payouts: items }] of Object.entries(recentPayouts.firms)) {
        assert.ok(visibleNames.has(name), `${name} is hidden`);
        assert.ok(!unconfirmed.some((f) => f.name === name), `${name} has an unconfirmed payout wallet`);
        assert.ok(items.length > 0 && items.length <= RECENT_PAYOUTS_PER_FIRM);
        for (const p of items) {
            assert.ok(p.amount > 0, name);
            assert.ok(!p.tx.includes(':'), `${name}: tx ${p.tx} is not a bare hash`);
            if (p.txUrl) assert.ok(p.txUrl.endsWith(`/tx/${p.tx}`), p.txUrl);
        }
        assert.deepEqual(items.map((p) => p.time), [...items.map((p) => p.time)].sort().reverse(), `${name}: newest first`);
    }
});

test('get_recent_payouts filters by firm, limit and minimum amount', () => {
    const all = call('get_recent_payouts').structuredContent;
    assert.equal(all.count, Math.min(10, Object.values(recentPayouts.firms).reduce((n, f) => n + f.payouts.length, 0)));
    const name = Object.keys(recentPayouts.firms)[0];
    const one = call('get_recent_payouts', { firm: name, limit: 3 }).structuredContent;
    assert.equal(one.firm, name);
    assert.equal(one.payouts.length, 3);
    assert.ok(one.payouts.every((p) => p.firm === name));
    for (const p of call('get_recent_payouts', { minAmount: 1000, limit: 25 }).structuredContent.payouts) assert.ok(p.amount >= 1000);
    assert.equal(call('get_recent_payouts', { limit: 999 }).structuredContent.payouts.length <= 25, true);
    const missing = handleRpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_recent_payouts', arguments: {} } }, { firms, payouts, recentPayouts: null }).result;
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /unavailable/);
});

test('firms with an unconfirmed payout wallet get no payout figures, as on the site', () => {
    for (const f of unconfirmed) {
        assert.equal(call('get_recent_payouts', { firm: f.name }).isError, true, f.name);
        assert.equal(typeof call('get_firm', { firm: f.name }).structuredContent.onchainPayouts, 'string', f.name);
        assert.ok(!('traderPayoutsUsd' in call('get_payout_stats', { firm: f.name }).structuredContent), f.name);
        assert.ok(!call('get_payout_stats').structuredContent.firms.some((x) => x.firm === f.name), f.name);
    }
});

test('tool calls reach the usage hook without personal data', () => {
    const seen = [];
    handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'compare_firms', arguments: { firms: ['hypernova', 'propr'] } } }, data, { onToolCall: (x) => seen.push(x) });
    handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_firms', arguments: { payout: 'instant' } } }, data, { onToolCall: (x) => seen.push(x) });
    handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_firm', arguments: { firm: 'nope' } } }, data, { onToolCall: (x) => seen.push(x) });
    assert.deepEqual(seen[0].firms, ['Hypernova', 'Propr']);
    assert.deepEqual(seen[1].filters, { payout: 'instant' });
    assert.equal(seen[1].resultCount, call('list_firms', { payout: 'instant' }).structuredContent.count);
    assert.equal(seen[2].isError, true);
    assert.equal(clientLabel('Claude-User'), 'claude');
    assert.equal(clientLabel('openai-mcp/1.0'), 'chatgpt');
    assert.equal(clientLabel(''), 'unknown');
});

test('worker sends one Amplitude batch per request, and none when MCP_ANALYTICS=off', async () => {
    const realFetch = global.fetch;
    const files = { 'firms.json': firms, 'payouts.json': payouts, 'recent-payouts.json': recentPayouts, 'vault.json': vanta.vault, 'buyback.json': vanta.buyback, 'balance.json': vanta.balance };
    const sent = [];
    global.fetch = async (url, init) => {
        const u = new URL(url);
        if (u.hostname === 'api2.amplitude.com') { sent.push(JSON.parse(init.body)); return new Response('{}'); }
        return new Response(JSON.stringify(files[u.pathname.slice(1)]));
    };
    const req = () => new Request('https://onchainprops.xyz/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'Claude-User' },
        body: JSON.stringify([
            { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1.0' } } },
            { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_firm', arguments: { firm: 'propr' } } }
        ])
    });
    try {
        await worker.fetch(req(), {});
        assert.equal(sent.length, 1);
        assert.deepEqual(sent[0].events.map((e) => e.event_type), ['MCP Client Connected', 'MCP Tool Called']);
        const called = sent[0].events[1];
        assert.equal(called.device_id, 'mcp-claude');
        assert.equal(called.event_properties.tool, 'get_firm');
        assert.deepEqual(called.event_properties.firms, ['Propr']);
        assert.ok(!('ip' in called) && !('user_id' in called));
        await worker.fetch(req(), { MCP_ANALYTICS: 'off' });
        assert.equal(sent.length, 1);
    } finally {
        global.fetch = realFetch;
    }
});

test('server.json is a valid registry entry that matches the server', () => {
    const entry = JSON.parse(fs.readFileSync(path.join(__dirname, '_mcp', 'server.json'), 'utf8'));
    assert.match(entry.name, /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/);
    assert.ok(entry.description.length <= 100);
    assert.equal(entry.version, SERVER_INFO.version, 'bump _mcp/server.json and SERVER_INFO.version together');
    assert.deepEqual(entry.remotes, [{ type: 'streamable-http', url: 'https://onchainprops.xyz/mcp' }]);
});

test('get_firm adds Vanta reserve, buybacks and Hyperliquid vault figures, as on its page', () => {
    const v = call('get_firm', { firm: 'vanta' }).structuredContent;
    assert.equal(v.name, 'Vanta Trading');
    const { reserve, lifetimeBuybacks, hyperliquidVault } = v.firmFigures;
    assert.equal(reserve.usd, Math.round(Number(vanta.balance.totalUsd) * 100) / 100);
    assert.equal(reserve.chain, 'Bittensor');
    assert.equal(reserve.asOf, vanta.balance.updatedAt);
    assert.equal(lifetimeBuybacks.usd, vanta.buyback.buybackValueUsd);
    assert.equal(hyperliquidVault.valueUsd, vanta.vault.accountValueUsd);
    assert.equal(hyperliquidVault.pnl30dUsd, vanta.vault.pnl30dUsd);
    assert.match(hyperliquidVault.sourceUrl, /^https:\/\/app\.hyperliquid\.xyz\/vaults\/0x[0-9a-f]{40}$/);
    // The page doesn't show these, so neither does the MCP.
    for (const k of ['apr', 'pnl7dUsd', 'pnl24hUsd', 'volumeAllTimeUsd', 'positions', 'hotkey']) assert.ok(!JSON.stringify(v).includes(k), k);
    // Other firms get no firmFigures, and missing or malformed files are left out, not errors.
    assert.ok(!('firmFigures' in call('get_firm', { firm: 'propr' }).structuredContent));
    const partial = handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_firm', arguments: { firm: 'vanta' } } },
        { ...data, vanta: { vault: null, buyback: { invalid: true }, balance: vanta.balance } }).result.structuredContent;
    assert.deepEqual(Object.keys(partial.firmFigures), ['reserve']);
    const none = handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_firm', arguments: { firm: 'vanta' } } },
        { firms, payouts, recentPayouts }).result.structuredContent;
    assert.ok(!('firmFigures' in none));
});

test('llms.txt and llms-full.txt point AI agents to the MCP endpoint', () => {
    const { MCP_URL } = require('./_lib/config');
    assert.equal(MCP_URL, 'https://onchainprops.xyz/mcp');
    assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '_mcp', 'server.json'), 'utf8')).remotes[0].url, MCP_URL);
    for (const f of ['llms.txt', 'llms-full.txt']) assert.ok(fs.readFileSync(path.join(__dirname, f), 'utf8').includes(`\`${MCP_URL}\``), f);
});
