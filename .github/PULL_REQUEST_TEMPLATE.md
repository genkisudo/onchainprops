## What changed

## Sources

For a firm-data or discount change, link the docs, rule page, or transaction you used.

## Checklist

- [ ] Ran `node build.js` if `firms.json`, `faq.json`, or `posts/` changed, and committed the generated files
- [ ] Left `GEN:BEGIN` / `GEN:END` regions to the build
- [ ] Ran `node --test`
- [ ] Updated `lastVerified` if firm terms were re-checked
