---
name: verify
description: Run the built site and look at the changed pages in a browser. Use after changing _web/, firms.json, faq.json or posts/, and before opening a pull request.
---

# Verify a change on the running site

Passing tests don't show that a page looks right or shows the right figures, so open it.

1. If you changed `firms.json`, `faq.json` or `posts/`, run `node build.js`.
2. Run `bash scripts/check.sh`. It tests everything and builds `_web/dist`. Stop here if it fails.
3. Serve the build the way GitHub Pages does, as a background command: `cd _web && npm run preview`. It listens on http://127.0.0.1:4330.
4. Open each page you changed at 1440 and 360 pixels wide, with Playwright or a browser tool. Take a screenshot and look at it. On the page, check that:
   - nothing overflows sideways at 360 pixels, because most tables here are wide
   - the browser console has no errors
   - every figure matches `firms.json` or the snapshot it comes from, such as `payouts.json`
   - nothing calls payouts "verified"
5. If you changed a script, use the thing it controls: filter and sort the table, copy a code, open an FAQ answer. Then load the page with JavaScript off and check that the text is still there.
6. Stop the preview server you started.

Don't run the data fetchers (`payouts.js`, `hypernova.js` and the others) or `dune-sync.js` to check a change. They need keys, and they write to data files or to Dune.

In the pull request, say which pages you opened, at which widths, and what you could not check.
