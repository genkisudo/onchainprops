/**
 * @file _lib/blog.js
 * Blog markdown parser, post loader, blog page HTML/schema renderer, and RSS 2.0 feed generator.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const {
    BRAND,
    SITE,
    ORG_ID,
    BLOG_ID,
    TWITTER_SITE,
    CATEGORIES
} = require('./config');
const {
    fmtDate,
    stripTags,
    escHtml,
    escAttr,
    decodeEntities,
    slugify,
    jsonLd,
    newsletterForm,
    footerDisclaimerBlock
} = require('./helpers');

const SITE_ORIGIN = new URL(SITE).origin;

const mdInline = (raw) => escHtml(raw)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
        if (!/^(https?:\/\/|mailto:|\/|\.\.?\/|#|[\w-]+(\.html)?(#.*)?$)/.test(href)) return text;
        const ext = /^https?:\/\//.test(href) && !href.startsWith(SITE);
        const rel = /[?&]ref=/.test(href) ? 'sponsored noopener noreferrer' : 'noopener noreferrer';
        // A backslash-escaped asterisk in a link label is a literal asterisk.
        return `<a href="${href}"${ext ? ` target="_blank" rel="${rel}"` : ''}>${text.replace(/\\\*/g, '*')}</a>`;
    });

const mdBlocks = (body) => {
    const lines = body.replace(/\r/g, '').split('\n'), out = [];
    for (let i = 0; i < lines.length;) {
        const line = lines[i];
        let m;
        if (!line.trim()) { i++; continue; }
        if (/^-{3,}\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
        if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) {
            out.push(`<h${m[1].length} id="${slugify(m[2])}">${mdInline(m[2])}</h${m[1].length}>`);
            i++;
        } else if (/^\s*\|/.test(line)) {
            const rows = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
            const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => mdInline(c.trim()));
            const [head, , ...rest] = rows;
            out.push(`<div class="table-scroll"><table class="prop-table"><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rest.map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
            const tag = /^\s*\d+\./.test(line) ? 'ol' : 'ul', items = [];
            while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
            out.push(`<${tag}>${items.map((t) => `<li>${mdInline(t)}</li>`).join('')}</${tag}>`);
        } else if (/^>\s?/.test(line)) {
            const q = [];
            while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
            out.push(`<blockquote><p>${mdInline(q.join(' '))}</p></blockquote>`);
        } else {
            const p = [];
            while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|-{3,}\s*$|\s*\||\s*([-*]|\d+\.)\s|>)/.test(lines[i])) p.push(lines[i++].trim());
            out.push(`<p>${mdInline(p.join(' '))}</p>`);
        }
    }
    return out.join('\n');
};

const mdPlain = (raw) => String(raw)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();

// "## 1. Heading" sections. Used when a post opts in with `howto: true`.
const howToSteps = (body) => body.split(/\n(?=## )/).reduce((steps, block) => {
    const h = /^## (\d+)\.\s+(.+)\n([\s\S]*)$/.exec(block);
    if (h) steps.push({ position: Number(h[1]), name: `${h[1]}. ${h[2].trim()}`, text: stripTags(mdBlocks(h[3].trim())).replace(/\s+/g, ' ').trim() });
    return steps;
}, []);

// `howtoSection` names one ## heading. Only its `1. **Name.** text` lines become
// steps, so a later numbered list in the same post is left out.
const howToListSteps = (body, section, file) => {
    const blocks = body.split(/\n(?=## )/).filter((b) => /^## ([^\n]+)/.exec(b)?.[1].trim() === section);
    if (blocks.length !== 1) return [];
    const lines = blocks[0].split('\n').filter((l) => /^\s*\d+\.\s+/.test(l));
    if (!lines.length) return [];
    return lines.map((line) => {
        const m = /^\s*(\d+)\.\s+\*\*(.+?)\*\*\s+(\S.*)$/.exec(line);
        if (!m) throw new Error(`${file}: HowTo list item needs a bold name and text: ${line.trim()}`);
        const name = mdPlain(m[2]);
        const text = mdPlain(m[3]);
        if (!name || !text) throw new Error(`${file}: HowTo list item needs a bold name and text: ${line.trim()}`);
        return { position: Number(m[1]), name, text };
    });
};

const howToStepsReady = (steps) => steps.length > 0 && steps.every((s, i) => s.position === i + 1 && s.name && s.text);
const wantsHowTo = (meta) => meta.howto !== 'false' && (meta.howto === 'true' || Boolean(meta.howtoSection));

// Spaces at block, list, and table-cell boundaries. Inline tags stay adjacent.
const articleWordCount = (html) => {
    const text = decodeEntities(String(html)
        .replace(/<\/(?:p|h[1-6]|li|td|th|tr|blockquote|div|table|thead|tbody|ul|ol)>/gi, ' ')
        .replace(/<hr\b[^>]*>/gi, ' ')
        .replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
    return text ? text.split(' ').length : 0;
};

// Same acceptance as mdInline: a scheme the renderer would not turn into an <a> is not a firm link.
const firmSlugFromHref = (href, articleUrl) => {
    const raw = String(href).trim();
    if (!/^(https?:\/\/|\/|\.\.?\/)/.test(raw)) return null;
    let url;
    try { url = new URL(raw, articleUrl); } catch { return null; }
    if (url.origin !== SITE_ORIGIN) return null;
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { return null; }
    return /^\/firms\/([a-z0-9-]+)(?:\.html)?\/?$/.exec(pathname)?.[1] ?? null;
};

const tableCells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

// A markdown table whose first column is entirely links to firm pages.
const firmItemLists = (body, file, articleUrl, root) => {
    // Same files GitHub Pages will serve for /firms/<slug>: firms/<slug>.html or firms/<slug>/index.html.
    const firmPageResolves = (slug) => [path.join(root, 'firms', `${slug}.html`), path.join(root, 'firms', slug, 'index.html')]
        .some((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    const lists = [];
    for (const block of body.split(/\n(?=## )/)) {
        const h = /^## ([^\n]+)\n([\s\S]*)$/.exec(block);
        const sectionName = h && mdPlain(h[1]);
        if (!sectionName) continue;
        const lines = h[2].split('\n');
        let i = 0;
        while (i < lines.length) {
            if (!/^\s*\|/.test(lines[i])) { i++; continue; }
            const rows = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
            if (rows.length < 3 || !/^\s*\|?\s*:?-{3,}/.test(rows[1])) continue;
            const head = tableCells(rows[0]).slice(1);
            const items = [];
            let firmTable = true;
            for (const row of rows.slice(2)) {
                const cells = tableCells(row);
                const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(cells[0] ?? '');
                const slug = link && firmSlugFromHref(link[2], articleUrl);
                const name = link && mdPlain(link[1]);
                if (!link || !slug || !name) { firmTable = false; break; }
                const description = head.map((label, n) => {
                    const field = mdPlain(label);
                    const value = mdPlain(cells[n + 1] ?? '');
                    if (!field || !value) return '';
                    return /[.!?]$/.test(value) ? `${field}: ${value}` : `${field}: ${value}.`;
                }).filter(Boolean).join(' ');
                const item = { name, url: `${SITE}/firms/${slug}`, slug };
                if (description) item.description = description;
                items.push(item);
            }
            if (!firmTable || !items.length) continue;
            const missing = items.find((item) => !firmPageResolves(item.slug));
            if (missing) {
                console.warn(`⚠ ${file}: skipping ItemList "${sectionName}"; firms/${missing.slug} does not resolve to a page`);
                continue;
            }
            for (const item of items) delete item.slug;
            lists.push({ name: sectionName, items });
        }
    }
    return lists;
};

const parseYamlScalar = (raw, context) => {
    const val = raw.trim();
    if (val.startsWith('"')) {
        if (val.length < 2 || !val.endsWith('"')) throw new Error(`${context}: unterminated double-quoted YAML value`);
        return JSON.parse(val);
    }
    if (val.startsWith("'")) {
        if (val.length < 2 || !val.endsWith("'")) throw new Error(`${context}: unterminated single-quoted YAML value`);
        return val.slice(1, -1).replace(/''/g, "'");
    }
    return val;
};

const parseFrontmatter = (block, context = 'frontmatter') => Object.fromEntries(
    block.split('\n').filter(Boolean).map((l) => {
        const i = l.indexOf(':');
        if (i === -1) throw new Error(`${context}: invalid frontmatter line "${l}"`);
        const key = l.slice(0, i).trim();
        return [key, parseYamlScalar(l.slice(i + 1), `${context} (${key})`)];
    })
);

const loadPosts = (root) => {
    const dir = path.join(root, 'posts');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !f.startsWith('_')).map((f) => {
        const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(fs.readFileSync(path.join(root, 'posts', f), 'utf8').replace(/\r/g, ''));
        if (!m) throw new Error(`posts/${f}: missing frontmatter`);
        const meta = parseFrontmatter(m[1], `posts/${f}`);
        for (const k of ['title', 'description', 'category', 'date', 'tldr']) if (!meta[k]) throw new Error(`posts/${f}: frontmatter "${k}" is required`);
        if (!CATEGORIES[meta.category]) throw new Error(`posts/${f}: category must be one of ${Object.keys(CATEGORIES).join(', ')}`);
        if (meta.howto != null && meta.howto !== 'true' && meta.howto !== 'false') throw new Error(`posts/${f}: howto must be true or false`);
        if (meta.howto === 'true' && meta.howtoSection) throw new Error(`posts/${f}: set howto or howtoSection, not both`);
        if (meta.aboutSameAs && !meta.about) throw new Error(`posts/${f}: aboutSameAs requires about`);
        if (meta.aboutSameAs && !/^https:\/\/\S+$/.test(meta.aboutSameAs)) throw new Error(`posts/${f}: aboutSameAs must be an https URL`);
        const body = m[2].trim(), faq = [];
        let inFaq = false;
        for (const block of body.split(/\n(?=#{2,3}\s)/)) {
            const h = /^(#{2,3})\s+(.+)\n?([\s\S]*)$/.exec(block);
            if (!h) continue;
            if (h[1] === '##') inFaq = /^(faq|frequently asked questions)$/i.test(h[2].trim());
            else if (inFaq) faq.push({ q: h[2].trim(), a: stripTags(mdBlocks(h[3].split(/\n-{3,}\s*(?:\n|$)/)[0])).replace(/\s+/g, ' ').trim() });
        }
        const slug = f.replace(/\.md$/, '');
        const html = mdBlocks(body);
        const steps = !wantsHowTo(meta) ? []
            : meta.howtoSection ? howToListSteps(body, meta.howtoSection, `posts/${f}`) : howToSteps(body);
        if (wantsHowTo(meta) && !howToStepsReady(steps)) {
            throw new Error(`${slug}: numbered steps required for HowTo JSON-LD`);
        }
        return {
            ...meta, slug, body, faq, html, steps,
            itemLists: firmItemLists(body, `posts/${f}`, `${SITE}/blog/${slug}`, root),
            words: articleWordCount(html),
            updated: meta.updated ?? meta.date, minutes: Math.max(1, Math.round(body.split(/\s+/).length / 200))
        };
    }).sort((a, b) => b.date.localeCompare(a.date));
};

const blogCards = (posts) => posts.map((p) => `<a href="blog/${p.slug}" class="article-card blog-card" data-category="${p.category}">
    <span class="card-tag">${CATEGORIES[p.category]}</span>
    <h3>${escHtml(p.title)}</h3>
    <p>${escHtml(p.tldr)}</p>
    <div class="blog-card-meta"><span>${fmtDate(p.date)}</span><span aria-hidden="true">·</span><span>${p.minutes} min read</span></div>
</a>`).join('\n\n');

const blogPosting = (p) => {
    const url = `${SITE}/blog/${p.slug}`;
    const node = {
        '@type': 'BlogPosting',
        '@id': `${url}#article`,
        url,
        headline: p.title,
        description: p.description,
        inLanguage: 'en',
        articleSection: CATEGORIES[p.category],
        wordCount: p.words,
        datePublished: p.date,
        dateModified: p.updated,
        mainEntityOfPage: url,
        image: `${SITE}/og-image.jpg`,
        isPartOf: { '@type': 'Blog', '@id': BLOG_ID },
        author: { '@type': 'Organization', '@id': ORG_ID, name: BRAND, url: `${SITE}/` },
        publisher: { '@type': 'Organization', '@id': ORG_ID, name: BRAND, url: `${SITE}/` }
    };
    if (!p.words) delete node.wordCount;
    if (p.about) {
        node.about = { '@type': 'Thing', name: p.about };
        if (p.aboutSameAs) node.about.sameAs = p.aboutSameAs;
    }
    return node;
};

const postPage = (p, posts, year) => {
    const url = `${SITE}/blog/${p.slug}`;
    const title = p.seoTitle ?? `${p.title} | ${BRAND}`;
    const schemas = [{
        '@context': 'https://schema.org', ...blogPosting(p)
    }, {
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
            { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE}/blog.html` },
            { '@type': 'ListItem', position: 3, name: p.title, item: url }
        ]
    }];
    if (p.faq.length) schemas.push({
        '@context': 'https://schema.org', '@type': 'FAQPage',
        mainEntity: p.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
    });
    if (wantsHowTo(p)) {
        if (!howToStepsReady(p.steps)) throw new Error(`${p.slug}: numbered steps required for HowTo JSON-LD`);
        schemas.push({
            '@context': 'https://schema.org', '@type': 'HowTo', name: p.howtoSection || p.title, description: p.description,
            step: p.steps.map((s) => ({ '@type': 'HowToStep', position: s.position, name: s.name, text: s.text }))
        });
    }
    for (const list of p.itemLists) {
        schemas.push({
            '@context': 'https://schema.org', '@type': 'ItemList', name: list.name, numberOfItems: list.items.length,
            itemListElement: list.items.map((item, i) => {
                const li = { '@type': 'ListItem', position: i + 1, name: item.name, url: item.url };
                if (item.description) li.description = item.description;
                return li;
            })
        });
    }
    const ld = schemas.map((s) => `    <script type="application/ld+json">\n${jsonLd(s).replace(/^/gm, '    ')}\n    </script>`).join('\n');
    const more = posts.filter((o) => o.slug !== p.slug).slice(0, 2);
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escHtml(title)}</title>
    <meta name="description" content="${escAttr(p.description)}">
    <link rel="canonical" href="${url}">
    <link rel="alternate" type="application/rss+xml" title="${BRAND} Blog" href="${SITE}/feed.xml">
    <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
    <meta property="og:type" content="article">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${escAttr(title)}">
    <meta property="og:description" content="${escAttr(p.description)}">
    <meta property="og:image" content="${SITE}/og-image.jpg">
    <meta property="article:published_time" content="${p.date}">
    <meta property="article:modified_time" content="${p.updated}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:site" content="${TWITTER_SITE}">
    <meta name="twitter:title" content="${escAttr(title)}">
    <meta name="twitter:description" content="${escAttr(p.description)}">
    <meta name="twitter:image" content="${SITE}/og-image.jpg">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; manifest-src 'self'; connect-src https://api.amplitude.com https://api2.amplitude.com https://analytics.eu.amplitude.com https://app.kit.com; object-src 'none'; base-uri 'self'; form-action https://app.kit.com; upgrade-insecure-requests;">
    <meta name="referrer" content="strict-origin-when-cross-origin">
    <meta name="theme-color" content="#14161b">
    <link rel="icon" type="image/x-icon" href="../favicon.ico">
    <link rel="icon" type="image/png" sizes="32x32" href="../favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="../favicon-16x16.png">
    <link rel="apple-touch-icon" href="../apple-touch-icon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="../style.css">
${ld}
</head>
<body>
    <header class="navbar">
        <div class="container nav-content">
            <div class="logo"><a href="../" style="color: inherit; text-decoration: none;"><span class="accent-text">Onchain</span>Props</a></div>
            <nav><ul class="nav-links"><li><a href="../#firms">Prop Firms</a></li><li><a href="../discount-codes">Discounts</a></li><li><a href="../blog.html" aria-current="page">Blog</a></li><li><a href="../resources">Resources</a></li><li><a href="../#faq">FAQ</a></li><li><a href="../about.html">About</a></li></ul></nav>
            <a href="../compare.html" class="btn btn-primary btn-nav" aria-label="Compare Firms">Compare Firms</a>
            <button class="hamburger" id="hamburger-btn" aria-label="Open navigation menu" aria-expanded="false" aria-controls="mobile-nav"><span></span><span></span><span></span></button>
        </div>
    </header>
    <nav class="mobile-nav" id="mobile-nav" aria-hidden="true">
        <ul><li><a href="../#firms">Prop Firms</a></li><li><a href="../discount-codes">Discounts</a></li><li><a href="../blog.html">Blog</a></li><li><a href="../resources">Resources</a></li><li><a href="../#faq">FAQ</a></li><li><a href="../about.html">About</a></li></ul>
        <a href="../compare.html" class="mobile-nav-cta">Compare Firms →</a>
    </nav>
    <main>
        <article class="container article">
            <header class="article-header">
                <a href="../blog.html" class="back-link">← Back to Blog</a>
                <span class="card-tag">${CATEGORIES[p.category]}</span>
                <h1>${escHtml(p.title)}</h1>
                <div class="blog-card-meta article-meta">
                    <span>By ${BRAND}</span><span aria-hidden="true">·</span>
                    <time datetime="${p.date}">${fmtDate(p.date)}</time>${p.updated !== p.date ? `<span aria-hidden="true">·</span><span>Updated <time datetime="${p.updated}">${fmtDate(p.updated)}</time></span>` : ''}<span aria-hidden="true">·</span><span>${p.minutes} min read</span>
                </div>
            </header>
            <aside class="article-tldr" aria-label="Short answer"><strong>Short answer</strong><p>${mdInline(p.tldr)}</p></aside>
            <div class="article-body">
${p.html.replace(/^/gm, '                ')}
            </div>
            <aside class="article-cta">
                <h2>Compare payout terms side by side</h2>
                <p>Splits, account sizes, chains, and payout rules for every tracked onchain prop firm.</p>
                <a href="../compare.html" class="btn btn-primary">Compare Firms</a>
            </aside>
${newsletterForm('post').replace(/^/gm, '            ')}
${more.length ? `            <section class="article-more" aria-labelledby="more-heading">
                <h2 id="more-heading">More from the blog</h2>
                <div class="cards-grid blog-grid">
${more.map((o) => `                    <a href="${o.slug}" class="article-card blog-card"><span class="card-tag">${CATEGORIES[o.category]}</span><h3>${escHtml(o.title)}</h3><p>${escHtml(o.tldr)}</p></a>`).join('\n')}
                </div>
            </section>` : ''}
        </article>
    </main>
    <footer>
        <div class="container footer-content">
            <div class="footer-brand"><span class="accent-text">Onchain</span>Props<p>The premier directory for decentralized capital and trading tools.</p></div>
            <div class="footer-links"><a href="../#firms">Prop Firms</a><a href="../blog.html">Blog</a><a href="../resources">Resources</a><a href="../#faq">FAQ</a><a href="../discount-codes">Discount Codes</a><a href="../about.html">About Us</a><a href="../disclaimer.html">Disclaimer</a><a href="../privacy.html">Privacy Policy</a></div>
            <div class="footer-socials"><a href="https://github.com/genkisudo/onchainprops" target="_blank" rel="noopener noreferrer" aria-label="GitHub">GitHub</a><a href="https://x.com/onchain_props" target="_blank" rel="noopener noreferrer" aria-label="X (Twitter)">X</a><a href="https://t.me/wtfonchain" target="_blank" rel="noopener noreferrer" aria-label="Telegram">Telegram</a></div>
        </div>
        <div class="footer-bottom"><div class="container"><p>&copy; ${year} ${BRAND}. From trenches with ❤️</p>${footerDisclaimerBlock('../')}</div></div>
    </footer>
    <script src="../script.js"></script>
</body>
</html>
`;
};

// Blog bodies use links relative to /blog/ (../firms/x, sibling-post slugs). llms-full.txt sits at the site
// root, so those links would resolve to the wrong place (bare slugs 404). Make them absolute, as the feed does.
const absoluteMdLinks = (md) => md.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (m, href, title) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('//')) return m;
    const abs = href.startsWith('../') ? `${SITE}/${href.slice(3)}`
        : href.startsWith('/') ? `${SITE}${href}`
        : `${SITE}/blog/${href}`;
    return `](${abs}${title})`;
});

const rfc822 = (d) => new Date(`${d}T00:00:00Z`).toUTCString();
const cdata = (s) => `<![CDATA[${s.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
const absoluteLinks = (html) => html
    .replace(/(href|src)="\.\.\//g, `$1="${SITE}/`)
    .replace(/(href|src)="\/(?!\/)/g, `$1="${SITE}/`)
    .replace(/(href|src)="(?![a-z][a-z0-9+.-]*:|#|\/)/gi, `$1="${SITE}/blog/`);

const feedXml = (posts, lastUpdated) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
  <title>${BRAND} Blog</title>
  <link>${SITE}/blog.html</link>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
  <description>Payout safety, profit-split breakdowns, and guides for onchain and Hyperliquid prop trading firms.</description>
  <language>en</language>
  <lastBuildDate>${rfc822(posts.reduce((m, p) => (p.updated > m ? p.updated : m), lastUpdated))}</lastBuildDate>
  <image><url>${SITE}/og-image.jpg</url><title>${BRAND} Blog</title><link>${SITE}/blog.html</link></image>
${posts.map((p) => `  <item>
    <title>${escHtml(p.title)}</title>
    <link>${SITE}/blog/${p.slug}</link>
    <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>
    <pubDate>${rfc822(p.date)}</pubDate>
    <dc:creator>${BRAND}</dc:creator>
    <category>${escHtml(CATEGORIES[p.category])}</category>
    <description>${escHtml(p.description)}</description>
    <content:encoded>${cdata(absoluteLinks(p.html))}</content:encoded>
  </item>`).join('\n')}
</channel>
</rss>
`;

module.exports = {
    parseFrontmatter,
    loadPosts,
    blogCards,
    blogPosting,
    postPage,
    absoluteMdLinks,
    feedXml
};
