Hidden from the site, kept for restore. Jekyll (GitHub Pages) does not publish _-prefixed folders.
Restore Vest Capital: remove "hidden": true in firms.json, git mv _hidden/firms/vest-capital.html.hidden firms/vest-capital.html, paste compare-card-vest-capital.html.hidden back into compare.html before the Carrot Funding card, run node build.js.

Restore Iceberg (hidden 2026-12-17):
- firms.json: remove "hidden": true and add back "payoutFrequency": "on-demand", "payoutNote": "Varies by plan; pool liquidity", "payoutSource": "https://docs.iceberg.cash/payout-requests", "updated": "<today>" (it was "2026-12-04").
- git mv _hidden/firms/iceberg.html.hidden firms/iceberg.html
- Paste compare-card-iceberg.html.hidden back into compare.html after the Bungee Funded Perps card, and add Iceberg back to the 80% split sentence there.
- posts/are-onchain-prop-firms-legit.md: add back the row `| [Iceberg](../firms/iceberg) | No | No |` after Vanta Trading, and its entry in build.test.js.
- README.md: add back the table row, the firm count and the verified payouts mention.
- Run node build.js, then node --test.
