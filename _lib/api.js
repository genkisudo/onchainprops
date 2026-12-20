/**
 * @file _lib/api.js
 * Small public JSON files for machines (the MCP server in _mcp/ reads them from the live site).
 */
'use strict';

const { firmSlug } = require('./helpers');

const RECENT_PAYOUTS_PER_FIRM = 25;

/**
 * recent-payouts.json: each visible firm's latest trader payouts from payouts-state.json (which keeps
 * the last 31 days of transfers), newest first, each with its explorer link. Only payout wallets the
 * site shows count, and only transfers the indexer classed as trader payouts: affiliate, internal and
 * spam transfers never appear. A firm with any unconfirmed payout wallet (show: false) is left out,
 * as its figures are kept off the site.
 * @returns {object|null} null when there is no payout state
 */
const recentPayoutsJson = ({ visibleFirms, payouts, payoutsState, chains }) => {
    if (!payoutsState?.wallets) return null;
    const firms = {};
    for (const f of visibleFirms) {
        if ((f.payoutWallets ?? []).some((w) => w.role === 'payout' && w.show === false)) continue;
        const items = (f.payoutWallets ?? [])
            .filter((w) => w.role === 'payout' && w.show !== false && !w.outflowKind)
            .flatMap((w) => {
                const txUrl = chains[w.chain]?.txUrl;
                const state = payoutsState.wallets[`${w.chain}:${w.address}`] ?? payoutsState.wallets[`${w.chain}:${w.address.toLowerCase()}`];
                return (state?.recent ?? [])
                    .filter((t) => t.kind === 'payout')
                    .map((t) => {
                        // ids are `<hash>::…` (Etherscan), `<hash>:<logIndex>:…` (RPC) or `<signature>:<n>` (Solana)
                        const hash = t.id.split(':')[0];
                        return {
                            time: new Date(t.ts * 1000).toISOString(),
                            amount: Math.round(t.amount * 100) / 100,
                            token: t.token,
                            chain: w.chain,
                            to: t.cp,
                            tx: hash,
                            ...(txUrl ? { txUrl: txUrl.replace('{hash}', hash) } : {})
                        };
                    });
            })
            .sort((a, b) => b.time.localeCompare(a.time) || a.tx.localeCompare(b.tx))
            .slice(0, RECENT_PAYOUTS_PER_FIRM);
        if (items.length) firms[f.name] = { slug: firmSlug(f), payouts: items };
    }
    return {
        asOf: payouts?.generatedAt ?? null,
        note: 'Latest trader payouts indexed from each firm\'s published payout wallets (last 31 days kept). Affiliate, internal and spam transfers are excluded.',
        firms
    };
};

module.exports = { recentPayoutsJson, RECENT_PAYOUTS_PER_FIRM };
