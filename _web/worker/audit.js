/**
 * Cloudflare Worker behind the "Get a free AI audit" form on /growth: checks a request and sends it to Telegram.
 * It stores nothing. Setup: "Free AI audit form" in _web/README.md.
 *
 * Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS (ids separated by commas).
 * One file without imports, so that it can be pasted into the Cloudflare dashboard. The checks match src/scripts/audit.js.
 */
const ORIGINS = ['https://onchainprops.xyz', 'https://www.onchainprops.xyz'];
const SITE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TELEGRAM = /^(@|(https?:\/\/)?t\.me\/)?[a-z][a-z0-9_]{3,31}$/i;

// At most 5 requests in 10 minutes from one address. Kept in memory of one Worker instance, so it slows spam down, not more
const LIMIT = 5, WINDOW = 10 * 60 * 1000;
const hits = new Map();
const tooMany = (ip, now = Date.now()) => {
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW);
  hits.set(ip, [...recent, now].slice(-LIMIT - 1));
  return recent.length >= LIMIT;
};

const line = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = ORIGINS.includes(origin);
    const headers = { Vary: 'Origin', ...(allowed && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' }) };
    const reply = (status, body) => Response.json(body, { status, headers });

    if (!allowed) return reply(403, { ok: false, error: 'origin' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { ok: false, error: 'method' });

    let data;
    try {
      const text = await request.text();
      if (text.length > 10000) return reply(413, { ok: false, error: 'size' });
      data = JSON.parse(text);
    } catch { return reply(400, { ok: false, error: 'json' }); }

    // people do not see this field, bots fill it in: answer as usual and send nothing
    if (data?.company_fax) return reply(200, { ok: true });

    const website = line(data?.website, 200), contact = line(data?.contact, 200);
    const notes = typeof data?.notes === 'string' ? data.notes.trim().slice(0, 1500) : '';
    if (!SITE.test(website)) return reply(400, { ok: false, error: 'website' });
    if (!EMAIL.test(contact) && !TELEGRAM.test(contact)) return reply(400, { ok: false, error: 'contact' });
    if (tooMany(request.headers.get('CF-Connecting-IP') ?? '')) return reply(429, { ok: false, error: 'limit' });

    const chats = (env.TELEGRAM_CHAT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!env.TELEGRAM_BOT_TOKEN || !chats.length) {
      console.error('TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_IDS is not set');
      return reply(500, { ok: false, error: 'setup' });
    }
    // plain text, no parse_mode: nothing a visitor types can become formatting or a hidden link
    const text = ['New free AI audit request', '', `Website: ${website}`, `Contact: ${contact}`, ...(notes ? ['', 'Competitors or questions:', notes] : [])].join('\n');
    const sent = await Promise.all(chats.map(async (chat_id) => {
      try {
        const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ chat_id, text, link_preview_options: { is_disabled: true } }),
        });
        if (!r.ok) console.error(`Telegram refused chat ${chat_id}: ${r.status} ${await r.text()}`);
        return r.ok;
      } catch (e) { console.error(`Telegram did not answer for chat ${chat_id}: ${e.name}`); return false; }
    }));
    return sent.some(Boolean) ? reply(200, { ok: true }) : reply(502, { ok: false, error: 'telegram' });
  },
};
