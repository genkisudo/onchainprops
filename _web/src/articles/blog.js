// Blog posts, read from /posts/*.md in the repository root. To publish an article, add a file there (see posts/_template.md).
// Files whose name starts with "_" are skipped. Newest first.
import fs from 'node:fs';
import path from 'node:path';
import { typo } from '../typo.js';

const DIR = path.resolve(process.cwd(), '../posts');
const CATS = { general: 'general', guides: 'guides', 'payout-safety': 'payout-safety', reviews: 'firm-reviews' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MON[m - 1]} ${d}, ${y}`; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // same anchors as in _lib/helpers.js

const inline = (raw) => typo(esc(raw)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const text = label.replace(/\\\*/g, '*'); // a backslash-escaped asterisk in a link label is a literal asterisk
    if (/^https?:\/\//.test(href) && !href.startsWith('https://onchainprops.xyz')) return `<a href="${href}" target="_blank" rel="${/[?&]ref=/.test(href) ? 'sponsored noopener' : 'noopener'}">${text}</a>`;
    if (/^(mailto:|#)/.test(href)) return `<a href="${href}">${text}</a>`;
    // links between pages: any form used in the posts becomes a path from the site root
    const u = new URL(href, 'https://onchainprops.xyz/blog/x');
    if (u.origin !== 'https://onchainprops.xyz') return text;
    return `<a href="${u.pathname.replace(/\.html$/, '').replace(/\/?$/, '/')}${u.search}${u.hash}">${text}</a>`;
  }));

const LIST = /^\s*([-*]|\d+\.)\s+/;
const blocks = (body) => {
  const lines = body.split('\n'), out = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    const take = (test, clean = (x) => x) => { const a = []; while (i < lines.length && test(lines[i])) a.push(clean(lines[i++])); return a; };
    if (!l.trim() || /^-{3,}\s*$/.test(l)) { i++; continue; }
    if (/^###\s/.test(l)) { out.push({ h: typo(l.slice(4).trim()) }); i++; continue; }
    if (/^\s*\|/.test(l)) {
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      const [head, , ...rows] = take((x) => /^\s*\|/.test(x));
      out.push({ table: { head: cells(head), rows: rows.map(cells) } });
    } else if (LIST.test(l)) {
      out.push({ [/^\s*\d/.test(l) ? 'ol' : 'ul']: take((x) => LIST.test(x), (x) => inline(x.replace(LIST, ''))) });
    } else if (/^>/.test(l)) {
      out.push({ quote: inline(take((x) => /^>/.test(x), (x) => x.replace(/^>\s?/, '').trim()).filter(Boolean).join(' ')) });
    } else {
      out.push({ html: inline(take((x) => x.trim() && !/^(#{2,3}\s|-{3,}\s*$|\s*\||>)/.test(x) && !LIST.test(x), (x) => x.trim()).join(' ')) });
    }
  }
  return out;
};

const section = (md) => {
  const [, title, body] = md.match(/^## (.+)\n?([\s\S]*)$/);
  const id = slugify(title);
  if (!/^(faq|frequently asked questions)$/i.test(title.trim())) return [id, typo(title.trim()), blocks(body).map((b) => (b.ul && /red flag/i.test(title) ? { ...b, red: true } : b))];
  const [before, ...qa] = body.split(/\n(?=### )/);
  const items = [before, ...qa].filter((x) => x.startsWith('### ')).map((x) => {
    const [, q, a] = x.match(/^### (.+)\n?([\s\S]*)$/);
    return [typo(q.trim()), blocks(a.split(/\n-{3,}\s*(?:\n|$)/)[0]).map((b) => b.html).filter(Boolean)];
  });
  const after = body.split(/\n-{3,}\s*(?:\n|$)/)[1];
  return [id, typo(title.trim()), [...(before.startsWith('### ') ? [] : blocks(before)), { faq: items }, ...(after ? blocks(after) : [])]];
};

// values may be quoted, as YAML requires for text with a colon
const unquote = (v) => (/^".*"$/.test(v) ? v.slice(1, -1).replace(/\\(["\\])/g, '$1') : /^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v);

export default fs.readdirSync(DIR).filter((f) => f.endsWith('.md') && !f.startsWith('_')).map((f) => {
  const m = fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r/g, '').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`posts/${f}: no frontmatter`);
  const meta = Object.fromEntries(m[1].split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf(':')).trim(), unquote(l.slice(l.indexOf(':') + 1).trim())]));
  for (const k of ['title', 'description', 'category', 'date', 'tldr']) if (!meta[k]) throw new Error(`posts/${f}: "${k}" is missing`);
  if (!CATS[meta.category]) throw new Error(`posts/${f}: category must be one of ${Object.keys(CATS).join(', ')}`);
  const [intro, ...rest] = `\n${m[2].trim()}`.split(/\n(?=## )/);
  return {
    slug: f.slice(0, -3), cat: CATS[meta.category], title: typo(meta.title), seo: meta.seoTitle || `${meta.title} | OnchainProps`, desc: meta.description,
    iso: meta.date, date: day(meta.date), updated: meta.updated && meta.updated !== meta.date ? [meta.updated, day(meta.updated)] : null,
    min: Math.max(1, Math.round(m[2].trim().split(/\s+/).length / 200)), lead: typo(meta.tldr),
    intro: blocks(intro), sections: rest.map(section),
  };
}).sort((a, b) => b.iso.localeCompare(a.iso));
