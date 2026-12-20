/**
 * @file _mcp/worker.mjs
 * Cloudflare Worker serving the Onchain Props MCP server over Streamable HTTP (stateless, JSON responses).
 *
 * Reads the published https://onchainprops.xyz/firms.json and /payouts.json (cached for 10 minutes),
 * so it always serves what the site shows and needs no redeploy when data changes.
 * Deploy: see _mcp/README.md.
 */
import { handleRpc, SERVER_INFO, TOOLS } from './server.mjs';

const DATA_ORIGIN = 'https://onchainprops.xyz';
const CACHE_SECONDS = 600;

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
    async fetch(request) {
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

        // GET: a short human/agent-readable description. This server opens no SSE stream.
        if (request.method === 'GET') {
            if ((request.headers.get('Accept') ?? '').includes('text/event-stream')) return new Response(null, { status: 405, headers: { Allow: 'POST', ...CORS } });
            return json({
                ...SERVER_INFO,
                transport: 'streamable-http',
                endpoint: new URL(request.url).href,
                tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
                rawData: [`${DATA_ORIGIN}/firms.json`, `${DATA_ORIGIN}/payouts.json`, `${DATA_ORIGIN}/llms.txt`]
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
            const [firms, payouts] = await Promise.all([loadJson('firms.json', true), loadJson('payouts.json', false)]);
            data = { firms, payouts };
        } catch (e) {
            return json({ jsonrpc: '2.0', id: body?.id ?? null, error: { code: -32603, message: `Could not load firm data: ${e.message}` } }, 502);
        }

        const messages = Array.isArray(body) ? body : [body];
        const responses = messages.map((m) => {
            try {
                return handleRpc(m, data);
            } catch (e) {
                return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32603, message: 'Internal error' } };
            }
        }).filter(Boolean);

        // Only notifications or responses: 202 Accepted with no body.
        if (!responses.length) return new Response(null, { status: 202, headers: CORS });
        return json(Array.isArray(body) ? responses : responses[0]);
    }
};
