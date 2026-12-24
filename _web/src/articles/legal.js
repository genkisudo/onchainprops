const x = '<a href="https://x.com/onchain_props" target="_blank" rel="noopener">@onchain_props</a>';
export const disclaimer = {
  sub: 'OnchainProps (onchainprops.xyz) is an independent information aggregator and directory for onchain and crypto proprietary trading firms and related trading tools. By using this site, you acknowledge and agree to the terms below.',
  sections: [
    ['aggregator', 'Independent Information Aggregator', ['OnchainProps is not a proprietary trading firm, broker, exchange, or trading platform. We do not own, operate, or control any of the firms, protocols, or tools listed on this site. Inclusion in our directory, comparison tables, or articles is for informational purposes only and is not an endorsement or recommendation.']],
    ['no-custody', 'No Custody or Management of User Funds', ['OnchainProps never accepts deposits, holds or custodies user funds, manages trading accounts, or processes evaluation fees or trader payouts. All evaluations, deposits, smart-contract interactions, and payout requests take place strictly between you and the third-party firm you choose to use.']],
    ['not-advisor', 'Not a Financial Advisor', ['Nothing on OnchainProps constitutes financial, investment, trading, tax, or legal advice. OnchainProps is not a registered financial advisor, broker-dealer, or fiduciary. Trading leveraged products, cryptocurrencies, and prop firm evaluations carries a high risk of loss, including the loss of evaluation fees. Past payouts or performance do not guarantee future results.']],
    ['data-accuracy', 'Data Accuracy & Third‑Party Risk', ['Firm rules, profit splits, drawdown limits, discount codes, and onchain payout figures are compiled from public documentation and blockchain data on a best-effort basis and may change without notice. You are solely responsible for verifying current terms directly on each firm’s official website and assessing smart-contract, counterparty, and regulatory risks before committing funds.']],
    ['affiliate', 'Affiliate Disclosure', ['Some outbound links and discount codes on this site are affiliate or referral links. We may earn a commission if you sign up through them, at no extra cost to you. Affiliate relationships never influence our data, payout tracking, or editorial rankings.']],
    ['contact', 'Contact', [{ html: `Questions or corrections: ${x} on X.` }]],
  ],
};
export const privacy = {
  sub: 'Onchain Props (onchainprops.xyz) is a static site. It has no accounts, and the only thing it runs on a server is the small relay behind the free AI audit form, described below. The HTML does not set cookies. Data leaves the browser only through the scripts below, and only as those scripts are written.',
  sections: [
    ['analytics', 'Analytics', [
      { html: 'After the page has rendered, <code>script.js</code> loads Amplitude Analytics from <code>amplitude.min.js</code>. That file is the Amplitude browser SDK without session replay. The init call leaves Amplitude’s other autocapture on, so Amplitude records page views, sessions, attribution and clicks. The same script also sends events for firm-list views, firm-card views, firm clicks, clicks on links to firm websites, FAQ opens and closes, resource-link opens, blog filters, newsletter signups, sent audit requests (not what you typed) and page errors.' },
      'The site does not set an identity-storage option, so Amplitude uses its default and stores a device identifier in a cookie. That cookie is how Amplitude recognizes the same browser on a later visit.',
    ]],
    ['email', 'Email', ['The newsletter form posts the email address you submit to Kit at app.kit.com. Nothing is sent unless you submit the form.']],
    ['audit', 'Free AI audit form', ['The form on the growth page sends your company website, the email address or Telegram username you enter, and your optional notes to our team in Telegram, through a relay hosted on Cloudflare. We use them to prepare your audit and send it to you. The relay does not store them. Nothing is sent unless you submit the form.']],
    ['third-party-links', 'Third‑party links', ['Links to prop firms, tools and other sites leave onchainprops.xyz. Some of those links are affiliate links. The other site has its own cookies and its own privacy policy. Onchain Props does not control that site.']],
    ['contact', 'Contact', [{ html: `Questions about this page: ${x} on X.` }]],
  ],
};
