// npm run preview: serves dist the way GitHub Pages does (/page and /page.html both work, 404.html for the rest). http://127.0.0.1:4330
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const DIST = path.join(import.meta.dirname, '../dist'), PORT = process.env.PORT || 4330;
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', xml: 'application/xml', txt: 'text/plain; charset=utf-8', ico: 'image/x-icon' };
http.createServer((q, r) => {
  const p = path.normalize(decodeURIComponent(q.url.split('?')[0]));
  const file = [p, p + '.html', path.join(p, 'index.html')].map((x) => path.join(DIST, x)).find((x) => x.startsWith(DIST) && fs.existsSync(x) && fs.statSync(x).isFile());
  r.writeHead(file ? 200 : 404, { 'Content-Type': TYPE[(file ?? 'x.html').split('.').pop()] ?? 'application/octet-stream' });
  fs.createReadStream(file ?? path.join(DIST, '404.html')).pipe(r);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`));
