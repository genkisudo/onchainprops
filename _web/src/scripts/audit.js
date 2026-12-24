// "Get a free AI audit" pop-up on /growth. The checks match worker/audit.js
import { $, $$ } from './dom.js';

const SITE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TELEGRAM = /^(@|(https?:\/\/)?t\.me\/)?[a-z][a-z0-9_]{3,31}$/i;
const checks = {
  website: (v) => (!v ? 'Enter your company website.' : SITE.test(v) ? '' : 'Check the address. It should look like yourfirm.com.'),
  contact: (v) => (!v ? 'Enter an email or Telegram username, so we can send you the audit.' : EMAIL.test(v) || TELEGRAM.test(v) ? '' : 'Check this. It should look like you@yourfirm.com or @username.'),
};

const box = $('#audit-form');
if (box) {
  const form = $('form', box), btn = $('button[type=submit]', form), fail = $('[data-audit-fail]', form);
  const ask = $('.audit-ask', box), done = $('.audit-done', box), go = btn.textContent;
  let busy = false;

  const open = () => {
    if (box.open) return;
    if (ask.hidden) { ask.hidden = false; done.hidden = true; }
    box.showModal();
  };
  $$('[data-audit-open]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(); }));
  $$('[data-audit-close]', box).forEach((b) => b.addEventListener('click', () => box.close()));
  // a press that starts and ends outside the card closes it; what was typed stays
  let outside = false;
  box.addEventListener('pointerdown', (e) => { outside = e.target === box && !inCard(e); });
  box.addEventListener('click', (e) => { if (outside && e.target === box && !inCard(e)) box.close(); });
  const inCard = (e) => { const r = box.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };

  // /growth#audit opens the form
  const fromHash = () => { if (location.hash === '#audit') open(); };
  addEventListener('hashchange', fromHash);
  box.addEventListener('close', () => { if (location.hash === '#audit') history.replaceState(null, '', location.pathname + location.search); });
  fromHash();

  const mark = (name) => {
    const input = form.elements[name], text = checks[name](input.value.trim());
    document.getElementById(input.getAttribute('aria-describedby')).textContent = text;
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    return !text;
  };
  Object.keys(checks).forEach((name) => form.elements[name].addEventListener('input', (e) => { if (e.target.hasAttribute('aria-invalid')) mark(name); }));

  const showFail = (data) => {
    const text = `Free AI audit\nWebsite: ${data.website}\nContact: ${data.contact}${data.notes ? `\nCompetitors or questions: ${data.notes}` : ''}`;
    const a = document.createElement('a');
    a.href = `${box.dataset.chat}?text=${encodeURIComponent(text)}`;
    a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'send it on Telegram';
    fail.replaceChildren('That didn’t go through. Try again in a minute, or ', a, '.');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    fail.textContent = '';
    const bad = Object.keys(checks).filter((name) => !mark(name));
    if (bad.length) { form.elements[bad[0]].focus(); return; }
    const data = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
    busy = true;
    btn.setAttribute('aria-disabled', 'true');
    btn.textContent = 'Sending…';
    try {
      const r = await fetch(form.getAttribute('action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(15000) });
      if (!r.ok || !(await r.json()).ok) throw new Error(r.status);
      $('[data-audit-to]', done).textContent = data.contact;
      form.reset();
      ask.hidden = true; done.hidden = false;
      $('h2', done).focus();
      document.dispatchEvent(new Event('audit-requested'));
    } catch { showFail(data); }
    busy = false;
    btn.removeAttribute('aria-disabled');
    btn.textContent = go;
  });
}
