// Links, menu, resources, blog categories and pictures. Firms, discounts, payouts and questions come from the data files in the repository root (src/live.js)
import { firms, codes, payouts, paidTop, faq } from './live.js';
export { firms, codes, payouts, paidTop, faq };

export const resources = [
  { tag: 'Ecosystem', cat: 'tools', title: 'Hyperliquid Ecosystem', text: 'Browse ecosystem projects on Hypurr', url: '/resources/#hyperliquid-ecosystem' },
  { tag: 'Data', cat: 'data', title: 'Loris Trade', text: 'Free data for perps and funding rate arbitrage', url: '/resources/#loris-trade' },
  { tag: 'Data', cat: 'data', title: 'Onchain Divers', text: 'Onchain data for ML and backtesting', url: '/resources/#onchain-divers' },
  { tag: 'Guide', cat: 'guides', title: 'How Crypto Works', text: 'Comprehensive guide to DeFi, perpetuals, MEV, and HLP', url: '/resources/#how-crypto-works' },
  { tag: 'Guide', cat: 'guides', title: 'Intro to Quant Finance', text: 'Statistical arbitrage and funding rate strategies', url: '/resources/#quant-finance' },
  { tag: 'Dev', cat: 'dev', title: 'Build a Bot on Hyperliquid', text: 'Automating trades with quantitative models', url: '/resources/#build-a-bot' },
  { tag: 'Dev', cat: 'dev', title: 'Polymarket Copy Trading Bot', text: 'Step-by-step Python trading agent guide', url: '/resources/#polymarket-bot' },
  { tag: 'Research', cat: 'research', title: 'Onchain Divers Research', text: 'Data-driven blockchain trading insights', url: '/resources/#onchain-divers-research' },
  { tag: 'Data', cat: 'data', title: 'Hypearnings', text: 'Live calendar, listings & watchlist for HIP-3 equity', url: '/resources/#hypearnings' },
  { tag: 'Analytics', cat: 'analytics', title: 'HyperTracker', text: 'Hyperliquid wallets, cohorts, positions & order flow', url: '/resources/#hypertracker' },
  { tag: 'Data', cat: 'data', title: 'Hydromancer', text: 'Market data for builders and traders, orderbook streaming, free historical data on S3', url: '/resources/#hydromancer' },
  { tag: 'Cashback', cat: 'tools', title: 'ether.fi Cash', text: 'Traders can earn cashback on every purchase made with ether.fi', url: 'https://www.ether.fi/@327dc90e' },
];

export const resTabs = [
  ['all', 'All', 13], ['data', 'Data', 4], ['guides', 'Guides', 2], ['dev', 'Dev', 2],
  ['analytics', 'Analytics', 1], ['research', 'Research', 1], ['tools', 'Tools', 3],
];


export const links = {
  home: '/', firms: '/#firms', allFirms: '/all-firms/', resources: '/resources/', faq: '/faq/',
  compare: '/compare/', discounts: '/discount-codes/', blog: '/blog/', about: '/about/',
  disclaimer: '/disclaimer/', privacy: '/privacy/', calc: '/ev-calculator/', glitch: '/tools/glitch/', suggest: 'https://t.me/wtfonchain', forFirms: '/growth/', contact: 'https://t.me/wtfonchain', x: 'https://x.com/onchain_props',
  // CALENDAR LINK: "Book a call" buttons on /growth take the address from here
  call: 'https://calendly.com/alextopchishvili/30min',
};
export const repo = 'https://github.com/genkisudo/onchainprops';
// Telegram account that gets the "Report incorrect data" messages. A person, not the channel: nobody can write to a channel
export const reportChat = 'https://t.me/genki1322';
// "Get a free AI audit" on /growth opens a Telegram message to the first account; the second is shown as a backup
const auditText = '?text=' + encodeURIComponent('Hi! I’d like a free AI audit.\nWebsite: \nCompany name: \nWhat we do, in one line: ');
export const auditChats = ['alextops', 'genki1322'].map((name) => ({ name: '@' + name, url: `https://t.me/${name}${auditText}` }));
export const nav = [
  ['Prop Firms', links.firms], ['Discounts', links.discounts], ['Blog', links.blog],
  ['Resources', links.resources], ['FAQ', links.faq], ['Grow Your Firm', 'https://onchainprops.xyz/growth'], ['About', links.about],
];

const inside = { [links.blog]: /^\/blog\/./, [links.firms]: /^\/firms\//, [links.resources]: /^\/(tools\/|ev-calculator\/)/, 'https://onchainprops.xyz/growth': /^\/growth\/?$/ };
export const menuItem = (href, path) => {
  const here = path.replace(/\/?$/, '/');
  const on = here === href || (href === 'https://onchainprops.xyz/growth' && here === '/growth/');
  return on ? { 'aria-current': 'page' } : { href, 'aria-current': inside[href]?.test(path) ? 'true' : undefined };
};

export const slug = (f) => f.name.toLowerCase().replace(/[\s/]+/g, '-').replace(/[^a-z0-9-]/g, '');
export const firmUrl = (f) => `/firms/${slug(f)}/`;
// every visible firm has a page: a review from src/firms or the facts from firms.json (src/firms-auto.js)
export const hasReview = (f) => firms.some((x) => x.name === f.name);

export const blogCats = { guides: 'Guides', 'payout-safety': 'Payout Safety', general: 'General', 'firm-reviews': 'Firm Reviews' };

// Pictures for posts: 'address of the post': 'name of a figure from public/img/glass-<name>-350.webp'. No picture is fine
export const blogArt = {
  'prop-firm-evaluation-math-no-edge': 'dice',
  'how-to-check-onchain-prop-firm-payouts': 'wallet',
  'how-do-prop-firms-make-money': 'coin',
  'what-is-hyperliquid': 'candles',
};

// Address of the Kit form. While it is empty, the form says that sign-up is not open yet
export const subscribeUrl = 'https://app.kit.com/forms/10146847/subscriptions';
