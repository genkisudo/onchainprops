import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/audit.js';

const env = { TELEGRAM_BOT_TOKEN: 'T', TELEGRAM_CHAT_IDS: '11, 22' };
const good = { website: 'acme.com', contact: '@acme_ceo', notes: 'Rival One\nRival Two', company_fax: '' };
let n = 0;
const post = (body, { origin = 'https://onchainprops.xyz', ip = `ip${n++}`, method = 'POST' } = {}) => new Request('https://w.example/', {
  method, headers: { Origin: origin, 'CF-Connecting-IP': ip }, ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
});
// answers: status of Telegram for each chat
const run = async (t, req, answers = {}, e = env) => {
  const sent = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    const b = JSON.parse(o.body);
    sent.push({ url, ...b });
    return new Response('{}', { status: answers[b.chat_id] ?? 200 });
  });
  const res = await worker.fetch(req, e);
  return { res, sent };
};

test('a request goes to every chat as plain text', async (t) => {
  const { res, sent } = await run(t, post(good));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://onchainprops.xyz');
  assert.deepEqual(sent.map((s) => s.chat_id), ['11', '22']);
  assert.equal(sent[0].url, 'https://api.telegram.org/botT/sendMessage');
  assert.equal(sent[0].text, 'New free AI audit request\n\nWebsite: acme.com\nContact: @acme_ceo\n\nCompetitors or questions:\nRival One\nRival Two');
  assert.equal(sent[0].parse_mode, undefined);
});

test('websites and contacts people really type are accepted, others are not', async (t) => {
  for (const website of ['acme.com', 'https://www.acme.co.uk/path?x=1', 'app.acme.xyz']) assert.equal((await run(t, post({ ...good, website }))).res.status, 200, website);
  for (const contact of ['a@b.co', '@acme', 'acme_ceo', 't.me/acme', 'https://t.me/acme']) assert.equal((await run(t, post({ ...good, contact }))).res.status, 200, contact);
  for (const bad of [{ website: 'acme' }, { website: '' }, { website: 5 }, { contact: '' }, { contact: 'a@b' }, { contact: '@a b' }]) {
    const { res, sent } = await run(t, post({ ...good, ...bad }));
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.equal(sent.length, 0);
  }
  for (const body of ['nope', 'null']) assert.equal((await run(t, post(body))).res.status, 400);
});

test('other sites, bots and floods send nothing', async (t) => {
  const other = await run(t, post(good, { origin: 'https://evil.example' }));
  assert.equal(other.res.status, 403);
  assert.equal(other.sent.length, 0);
  const bot = await run(t, post({ ...good, company_fax: 'x' }));
  assert.equal(bot.res.status, 200);
  assert.equal(bot.sent.length, 0);
  for (let i = 0; i < 5; i++) assert.equal((await run(t, post(good, { ip: 'same' }))).res.status, 200);
  assert.equal((await run(t, post(good, { ip: 'same' }))).res.status, 429);
});

test('success means at least one chat got it', async (t) => {
  assert.equal((await run(t, post(good), { 11: 403 })).res.status, 200);
  assert.equal((await run(t, post(good), { 11: 403, 22: 500 })).res.status, 502);
  assert.equal((await run(t, post(good), {}, {})).res.status, 500);
});

test('browser preflight is answered', async (t) => {
  const { res } = await run(t, post(null, { method: 'OPTIONS' }));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
});
