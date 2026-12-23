// Tells IndexNow which pages changed. Runs in .github/workflows/pages.yml:
//   node scripts/indexnow.mjs before old.json   before publishing: saves the list of pages that is live now
//   node scripts/indexnow.mjs after old.json    after publishing: waits for the new list and submits the difference
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { submitIndexNow } = createRequire(import.meta.url)('../../indexnow.js');

const SITE = 'https://onchainprops.xyz';
const [, , when, file] = process.argv;
const live = async () => {
  try {
    const r = await fetch(`${SITE}/pages.json?t=${Date.now()}`, { signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};

if (when === 'before') {
  fs.writeFileSync(file, JSON.stringify((await live()) ?? { pages: {} }));
} else {
  const old = JSON.parse(fs.readFileSync(file, 'utf8')).pages;
  let now;
  for (let i = 0; i < 48 && now?.build !== process.env.GITHUB_RUN_ID; i++) {
    if (i) await new Promise((r) => setTimeout(r, 15000));
    now = await live();
  }
  if (now?.build !== process.env.GITHUB_RUN_ID) throw new Error('The new version is still not live after 12 minutes');
  const changed = [...new Set([...Object.keys(old), ...Object.keys(now.pages)])].filter((p) => old[p] !== now.pages[p]).map((p) => SITE + p);
  console.log(changed.length ? `Changed pages:\n${changed.join('\n')}` : 'No page changed');
  if (changed.length) await submitIndexNow({ key: fs.readFileSync(new URL('../../_indexnow/key.txt', import.meta.url), 'utf8').trim(), urlList: changed });
}
