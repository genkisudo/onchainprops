/**
 * @file _mcp/worker.mjs
 * Cloudflare Worker serving the Onchain Props MCP server over Streamable HTTP (stateless, JSON responses).
 *
 * Reads the published https://onchainprops.xyz/firms.json, /payouts.json, /recent-payouts.json and
 * Vanta's /vault.json, /buyback.json and /balance.json
 * (cached for 10 minutes), so it always serves what the site shows and needs no redeploy when data changes.
 * Tool calls are sent to the site's Amplitude project as `MCP Tool Called` / `MCP Client Connected`
 * events: tool, filters, firms named, result size and client app; never IPs or personal data.
 * Set the Worker variable MCP_ANALYTICS=off to stop them.
 * Deploy: see _mcp/README.md.
 */
import { handleRpc, SERVER_INFO, TOOLS } from './server.mjs';

const DATA_ORIGIN = 'https://onchainprops.xyz';
const CACHE_SECONDS = 600;
// The site's public browser key (also in script.js); the HTTP API takes the same key.
const AMPLITUDE_KEY = '488e252410ff9dc7ba7cfd5efac999f1';
const AMPLITUDE_URL = 'https://api2.amplitude.com/2/httpapi';

/** The client app, from the User-Agent (or initialize's clientInfo.name), as a short label. */
export const clientLabel = (s) => {
    const ua = String(s ?? '').toLowerCase();
    for (const [label, re] of [['claude', /claude|anthropic/], ['chatgpt', /openai|chatgpt/], ['grok', /grok|xai/], ['cursor', /cursor/], ['vscode', /vscode|visual studio code|copilot/], ['inspector', /inspector/], ['perplexity', /perplexity/], ['gemini', /gemini|google/]]) {
        if (re.test(ua)) return label;
    }
    return ua ? 'other' : 'unknown';
};

const sendAnalytics = async (events) => {
    try {
        await fetch(AMPLITUDE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ api_key: AMPLITUDE_KEY, events })
        });
    } catch {
        // Analytics must never affect a response.
    }
};

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Authorization',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id'
};

const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS }
});

const loadJson = async (file, required) => {
    try {
        const res = await fetch(`${DATA_ORIGIN}/${file}`, { cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true } });
        if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
        return await res.json();
    } catch (e) {
        if (required) throw e;
        return null;
    }
};

export default {
    async fetch(request, env = {}, ctx) {
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

        // GET: a short human/agent-readable description. This server opens no SSE stream.
        if (request.method === 'GET') {
            if ((request.headers.get('Accept') ?? '').includes('text/event-stream')) return new Response(null, { status: 405, headers: { Allow: 'POST', ...CORS } });
            return json({
                ...SERVER_INFO,
                transport: 'streamable-http',
                endpoint: new URL(request.url).href,
                tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
                rawData: [`${DATA_ORIGIN}/firms.json`, `${DATA_ORIGIN}/payouts.json`, `${DATA_ORIGIN}/recent-payouts.json`, `${DATA_ORIGIN}/llms.txt`]
            });
        }
        if (request.method === 'DELETE') return new Response(null, { status: 405, headers: { Allow: 'GET, POST', ...CORS } });
        if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST', ...CORS } });

        let body;
        try {
            body = await request.json();
        } catch {
            return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
        }

        let data;
        try {
            const [firms, payouts, recentPayouts, vault, buyback, balance] = await Promise.all([
                loadJson('firms.json', true), loadJson('payouts.json', false), loadJson('recent-payouts.json', false),
                loadJson('vault.json', false), loadJson('buyback.json', false), loadJson('balance.json', false)
            ]);
            data = { firms, payouts, recentPayouts, vanta: { vault, buyback, balance } };
        } catch (e) {
            return json({ jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32603, message: `Could not load firm data: ${e.message}` } }, 502);
        }

        const userAgent = request.headers.get('User-Agent') ?? '';
        const events = [];
        const event = (type, client, props) => events.push({
            event_type: type,
            device_id: `mcp-${client}`,
            platform: 'MCP',
            time: Date.now(),
            event_properties: { client, user_agent: userAgent.slice(0, 120), ...props }
        });
        const hooks = {
            onInitialize: (params) => event('MCP Client Connected', clientLabel(params?.clientInfo?.name || userAgent), {
                client_name: String(params?.clientInfo?.name ?? '').slice(0, 60),
                client_version: String(params?.clientInfo?.version ?? '').slice(0, 30),
                protocol_version: String(params?.protocolVersion ?? '').slice(0, 20)
            }),
            onToolCall: ({ tool, firms, query, filters, resultCount, isError }) => event('MCP Tool Called', clientLabel(userAgent), {
                tool, firms, query, ...filters, result_count: resultCount, is_error: isError
            })
        };

        const messages = Array.isArray(body) ? body : [body];
        const responses = messages.map((m) => {
            try {
                return handleRpc(m, data, hooks);
            } catch (e) {
                return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32603, message: 'Internal error' } };
            }
        }).filter(Boolean);

        if (events.length && env.MCP_ANALYTICS !== 'off') {
            const sending = sendAnalytics(events);
            if (ctx?.waitUntil) ctx.waitUntil(sending); else await sending;
        }

        // Only notifications or responses: 202 Accepted with no body.
        if (!responses.length) return new Response(null, { status: 202, headers: CORS });
        return json(Array.isArray(body) ? responses : responses[0]);
    }
};
