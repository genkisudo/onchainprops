/**
 * @file _lib/config.js
 * Shared site constants, brand metadata, payout labels, and static-page lastmod dates.
 */
'use strict';

const BRAND = 'OnchainProps';
const SITE = 'https://onchainprops.xyz';
const ORG_ID = `${SITE}/#organization`;
const WEBSITE_ID = `${SITE}/#website`;
const BLOG_ID = `${SITE}/blog.html#blog`;
const SCHEMA_NAME = 'Onchain Props';
const SCHEMA_ALTERNATE_NAMES = ['OnchainProps', 'onchainprops.xyz'];
const SCHEMA_DESCRIPTION = 'Onchain Props (onchainprops.xyz) is an independent prop firm directory and onchain analytics platform for crypto prop firms. It is not a prop firm and not a general whale-tracking terminal.';
const DIRECTORY_DESCRIPTION = 'Onchain Props is an independent prop firm directory and onchain analytics platform. Compare evaluations, profit splits, payout rules, and live onchain flows.';
if (DIRECTORY_DESCRIPTION.length > 160) throw new Error(`Directory description is ${DIRECTORY_DESCRIPTION.length} characters (max 160)`);
const TWITTER_SITE = '@onchain_props';
const SAME_AS = [
    'https://x.com/onchain_props',
    'https://dev.to/pankratovtoly',
    'https://github.com/genkisudo/onchainprops',
    'https://www.hypurr.co/ecosystem-projects/onchain-props',
    'https://t.me/wtfonchain'
];
const KIT_FORM_ID = '10146847';
const KIT_ACTION = `https://app.kit.com/forms/${KIT_FORM_ID}/subscriptions`;
const FIRM_DESC_MAX = 160;
const DAILY_PANEL_FIRMS = new Set(['Hypernova', 'Propr', 'Vanta Trading']);
const CATEGORIES = { general: 'General', 'payout-safety': 'Payout Safety', guides: 'Guides', reviews: 'Firm Reviews' };
const VERIFIED_LABEL = { Yes: 'Live', No: 'None yet', 'Work in progress': 'In progress' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PAYOUT_FREQUENCY = { instant: 'Instant', 'on-demand': 'On demand', daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', milestone: 'At each level', 'one-time': 'One-time on pass', unknown: 'TBC' };

// Payout categories for the main table: Instant / Within 24h / Scheduled (anything slower than a day).
const PAYOUT_TIERS = {
    instant: { label: 'Instant', bars: 3, rank: 1 },
    day: { label: 'Within 24h', bars: 2, rank: 2 },
    scheduled: { label: 'Scheduled', bars: 1, rank: 3 }
};

// Hand-written pages. lastmod is the last significant edit of the page itself.
// siteContentDate tracks firm, payout, and post data and must not be used here.
const ABOUT_LASTMOD = '2026-12-20';
const DISCLAIMER_LASTMOD = '2026-12-05';
const PRIVACY_LASTMOD = '2026-12-13';
// Hand-written pages that also carry GEN blocks: last real edit (prose, CTAs or rows),
// or lastUpdated if that is later. Bump the constant when you edit the page by hand.
const COMPARE_LASTMOD = '2026-12-24';
const DISCOUNT_CODES_LASTMOD = '2026-12-22';
const RESOURCES_LASTMOD = '2026-12-09';
const EV_CALCULATOR_LASTMOD = '2026-12-24';
const GLITCH_LASTMOD = '2026-12-23';

module.exports = {
    BRAND,
    SITE,
    ORG_ID,
    WEBSITE_ID,
    BLOG_ID,
    SCHEMA_NAME,
    SCHEMA_ALTERNATE_NAMES,
    SCHEMA_DESCRIPTION,
    DIRECTORY_DESCRIPTION,
    TWITTER_SITE,
    SAME_AS,
    KIT_FORM_ID,
    KIT_ACTION,
    FIRM_DESC_MAX,
    DAILY_PANEL_FIRMS,
    CATEGORIES,
    VERIFIED_LABEL,
    MONTHS,
    PAYOUT_FREQUENCY,
    PAYOUT_TIERS,
    ABOUT_LASTMOD,
    DISCLAIMER_LASTMOD,
    PRIVACY_LASTMOD,
    COMPARE_LASTMOD,
    DISCOUNT_CODES_LASTMOD,
    RESOURCES_LASTMOD,
    EV_CALCULATOR_LASTMOD,
    GLITCH_LASTMOD
};
