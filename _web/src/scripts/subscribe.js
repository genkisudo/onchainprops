import { $, $$ } from './dom.js';

const OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const T = {
  empty: 'Enter your email address.',
  bad: 'Check the address, it looks incomplete.',
  busy: 'Sending…',
  done: 'You’re on the list. Watch your inbox.',
  fail: 'That didn’t go through. Try again in a minute.',
  off: 'Sign-up isn’t open yet. Your email was not saved.',
};

$$('[data-subscribe]').forEach((form) => {
  const input = $('input[type=email]', form), btn = $('button', form), label = $('.sub-lbl', btn);
  const note = form.parentElement.querySelector('.fine'), idle = note.textContent, go = label.textContent;
  let busy = false;
  form.noValidate = true;

  const say = (text, kind = '') => {
    note.classList.toggle('is-err', kind === 'err');
    note.classList.toggle('is-ok', kind === 'ok');
    form.classList.toggle('is-err', kind === 'err');
    if (kind === 'err') input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (note.textContent === text) return;
    note.textContent = text;
    note.classList.remove('is-new'); void note.offsetWidth; note.classList.add('is-new');
  };
  const wait = (on) => {
    busy = on;
    btn.style.minWidth = on ? btn.offsetWidth + 'px' : '';
    btn.setAttribute('aria-disabled', on);
    label.textContent = on ? T.busy : go;
  };

  input.addEventListener('input', () => { if (note.textContent !== idle) say(idle); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const v = input.value.trim();
    if (!OK.test(v)) { say(v ? T.bad : T.empty, 'err'); input.focus(); return; }
    const url = form.getAttribute('action');
    if (!url) { say(T.off); return; }
    say(idle);
    wait(true);
    try {
      const body = new FormData(form);
      body.set(input.name, v);
      const r = await fetch(url, { method: 'POST', body, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      if (d.status === 'quarantined' && /^https:\/\/app\.(kit|convertkit)\.com\//.test(d.url || '')) { location.href = d.url; return; }
      if (!r.ok || d.status !== 'success') throw new Error(d.status);
      input.value = '';
      say(T.done, 'ok');
      document.dispatchEvent(new Event('subscribed'));
    } catch { say(T.fail, 'err'); }
    wait(false);
  });
});
