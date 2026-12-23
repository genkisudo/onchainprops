// Page for a firm that is in firms.json but has no review in src/firms yet: only the facts from firms.json
import db from './client/firms.json';
import { firms } from './live.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const raw = [...db.propFirms, ...db.cryptoPropFirms, ...db.predictionMarketFirms];

export const autoPage = (f) => {
  const r = raw.find((x) => x.name === f.name);
  const rows = [['Profit split', r.split], ['Max account', r.maxAccount], ['Profit target', r.profitTarget], ['Daily drawdown', r.dailyDrawdown], ['Max drawdown', r.maxDrawdown],
    ['$100K challenge', r.price100k], ['Payout speed', r.payoutSpeed], ['Chain', r.chain], ['Country', r.country], ['Rules onchain', r.rulesOnchain]].filter(([, v]) => v);
  const stats = f.verified
    ? [['Lifetime paid', ''], ['Payouts, 30 days', ''], ['Recipients, 30 days', '']]
    : [['Payout speed', r.payoutSpeed || 'Not listed'], ['Network', r.chain || 'Not published'], ['Rules onchain', r.rulesOnchain || 'Not listed']];
  return {
    name: f.name, title: `${f.name} Review ${new Date().getUTCFullYear()} | OnchainProps`,
    desc: `${f.name}: ${r.split} profit split${r.maxAccount ? `, max account ${r.maxAccount}` : ''}. Rules, drawdown and payout terms.`,
    verified: f.verified,
    tags: [f.verified ? 'Payouts tracked onchain' : 'Payouts not tracked', { onchain: 'Crypto onchain', offchain: 'Crypto offchain', prediction: 'Prediction markets' }[f.cat], ...(r.chain ? [r.chain] : [])],
    lead: r.pageHook || `${r.split} profit split${r.maxAccount ? `, accounts up to ${r.maxAccount}` : ''}.`,
    cta: `Visit ${f.name}`, small: r.isAffiliate ? undefined : 'Official site',
    paid: { label: f.verified ? 'Paid to traders, 30 days' : 'Onchain analytics', sum: 'None yet', stats, note: f.verified ? 'Read from public payout wallets.' : 'We do not track payouts from this firm onchain yet.' },
    terms: [['profit split', r.split], ['max account', r.maxAccount], ['profit target', r.profitTarget], ['max drawdown', r.maxDrawdown]].filter(([, v]) => v).map(([t, v]) => ({ v, t })),
    sections: [['overview', 'Overview', [{ html: esc(r.pageHook || `${f.name} is listed in our directory. A full review is on the way.`) }, { table: { head: ['Term', 'Value'], rows: rows.map(([t, v]) => [t, esc(v)]) } }]]],
    alternatives: firms.filter((x) => x.verified && x.name !== f.name).slice(0, 3).map((x) => [x.name, x.max, 'Yes']),
  };
};
