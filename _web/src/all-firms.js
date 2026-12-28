export const STALE_DAYS = 60;

export const EVIDENCE = {
  tracked: { label: 'Tracked by us', text: 'We follow a payout wallet and see transfers leave it. We can’t see who receives them.' },
  published: { label: 'Firm publishes it', text: 'The firm publishes payout wallets, transactions or a payout list. We haven’t checked it in full.' },
  none: { label: 'No public record found', text: 'We found no payout wallet, transactions or payout list on the firm’s site. The firm may still pay its traders.' },
  unchecked: { label: 'Not checked yet', text: 'We couldn’t open the firm’s site to look for a record.' },
};

export const CHECKS = {
  'Bungee Funded Perps': { status: 'published', record: 'https://dtf.socket.tech/v1/public/payouts', pays: 'USDC on Base', checked: '2026-12-28' },
  'Vanta Trading': { status: 'published', record: 'https://www.vantatrading.io/transparency', pays: 'USDC on Base, or bank', checked: '2026-12-28' },
  'Vest Capital': { status: 'published', record: 'https://docs.vestmarkets.com/vest-capital/payout-balance', pays: 'USDC on Arbitrum or Base', checked: '2026-12-28' },
  Northbook: { status: 'none', pays: 'USDC, chain not named', checked: '2026-12-28' },
  'o2 Turbo': { status: 'none', pays: 'USDC on Fuel', checked: '2026-12-23' },
  'FUNDED by FOXIFY': { status: 'none', pays: 'USDC, wallet not named', checked: '2026-12-24' },
  Breakout: { status: 'none', pays: 'USDC on Ethereum', checked: '2026-12-23' },
  SizeProp: { status: 'none', pays: 'USDT', checked: '2026-12-28' },
};

export const MORE = [
  { name: 'Upscale', site: 'https://upscale.trade/', status: 'published', record: 'https://upscale.trade/transparency', pays: 'USDT on TON, Base or BNB Chain', checked: '2026-12-28' },
  { name: 'Bitfunded', site: 'https://www.bitfunded.com/', status: 'none', pays: 'USDT on Tron, Ethereum or BNB Chain', checked: '2026-12-28' },
  { name: 'Crypto Fund Trader', site: 'https://cryptofundtrader.com/', status: 'none', pays: 'Crypto or bank', checked: '2026-12-28' },
  { name: 'Mubite', site: 'https://mubite.com/en', status: 'none', pays: 'USDC on Ethereum, or bank', checked: '2026-12-28' },
  { name: 'MyFundedPerps', site: 'https://myfundedperpetuals.com/', status: 'none', pays: 'Through Rise', checked: '2026-12-28' },
  { name: 'Tradeify Perps', site: 'https://www.tradeifyperps.co/', status: 'none', pays: 'Through Rise or Plane', checked: '2026-12-28' },
  { name: 'Klein Funding', site: 'https://kleinfunding.com/', status: 'unchecked', pays: '', checked: null },
];

const ORDER = Object.keys(EVIDENCE);
const either = (list) => [...new Set(list)].join(' or ');

const trackedRow = (name, pay, chains) => {
  const wallets = (pay.firms[name]?.wallets ?? []).filter((w) => w.role === 'payout' && w.show !== false && w.lastPayout);
  if (!wallets.length) return null;
  return {
    status: 'tracked',
    pays: `${either(wallets.flatMap((w) => w.tokens))} on ${either(wallets.map((w) => chains[w.chain].name))}`,
    last: wallets.map((w) => w.lastPayout).sort().at(-1),
    checked: pay.generatedAt,
  };
};

export const allFirms = ({ db, pay, chains, vanta }) => {
  const reviewed = [...db.propFirms, ...db.cryptoPropFirms].filter((f) => !f.hidden).map((f) => {
    const row = trackedRow(f.name, pay, chains) ?? CHECKS[f.name];
    if (!row) throw new Error(`${f.name}: add its payout check to _web/src/all-firms.js`);
    const last = f.name === 'Vanta Trading' ? vanta.lastPayout : row.last;
    return { name: f.name, site: f.publicUrl ?? f.website, reviewed: true, ...row, last };
  });
  const more = MORE.filter((m) => !reviewed.some((f) => f.name === m.name));
  const now = Date.parse(pay.generatedAt);
  return [...reviewed, ...more]
    .map((f) => ({ ...f, due: !!f.checked && now - Date.parse(f.checked) > STALE_DAYS * 864e5 }))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
};
