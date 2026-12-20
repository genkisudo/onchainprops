# Onchain Props MCP server

A read-only [Model Context Protocol](https://modelcontextprotocol.io) server that lets AI assistants query the firm data on onchainprops.xyz. It runs as a Cloudflare Worker at `https://onchainprops.xyz/mcp` using Streamable HTTP, with no sessions and no auth.

It reads the published `https://onchainprops.xyz/firms.json` and `/payouts.json` (cached for 10 minutes). After a data change you only need to run `node build.js` and push. Redeploy only when `_mcp/` or `_lib/helpers.js` / `_lib/config.js` change.

## Tools

| Tool | What it returns |
|------|-----------------|
| `list_firms` | Every visible firm. Optional filters: `category` (`onchain` / `prediction-markets` / `offchain`), `chain`, `payout` (`instant` / `within-24h`), `verifiedPayoutsOnly`, `sortBy` (`split` / `account` / `price100k` / `payoutSpeed`) |
| `get_firm` | One firm's full public profile by name or slug, plus onchain payout stats when indexed |
| `compare_firms` | 2 to 6 firms side by side |
| `get_payout_stats` | Indexed trader payouts (24h / 7d / 30d / lifetime), unique traders paid, reserves, wallets; with no firm, a summary of all indexed firms |

Hidden firms and internal fields (`priceCheckedAt`, `lastVerified`, `payoutChecks` and their cross-check results, wallet `rules`, `internal` wallets) are never returned.

## Deploy

```bash
cd _mcp
npx wrangler login
npx wrangler deploy worker.mjs --name onchainprops-mcp --compatibility-date 2026-12-01 --route 'onchainprops.xyz/mcp*'
```

(`wrangler.toml` is gitignored in this repo, so the settings are passed as flags.) The `onchainprops.xyz/mcp*` route is more specific than the security-header worker's `onchainprops.xyz/*`, so Cloudflare sends `/mcp` requests here and the two don't conflict.

Check that it works:

```bash
curl https://onchainprops.xyz/mcp
curl -s https://onchainprops.xyz/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_firms","arguments":{"payout":"instant"}}}'
npx @modelcontextprotocol/inspector   # connect to https://onchainprops.xyz/mcp
```

## Connecting clients

- **Claude** (claude.ai or desktop): Settings → Connectors → Add custom connector → `https://onchainprops.xyz/mcp`
- **Claude Code**: `claude mcp add --transport http onchainprops https://onchainprops.xyz/mcp`
- **ChatGPT**: developer mode → add a connector with the URL
- **xAI API (Grok)**: pass it as a remote MCP tool (`server_url: https://onchainprops.xyz/mcp`) in an API request
- **Cursor / VS Code**: add `{ "url": "https://onchainprops.xyz/mcp" }` to the MCP config

## Tests

`mcp.test.js` (part of `node --test`) runs every tool against the committed JSON and drives the Worker's HTTP handling with a stubbed `fetch`.
