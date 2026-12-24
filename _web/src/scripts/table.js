import { $, $$, EASE, fadeIn } from './dom.js';
import { readView, writeView } from './table-url.js';

const table = $('.table');
const list = $('.firms');
const rows = $$('.firm', list);
const state = { cat: 'all', flags: new Set(), q: '', sort: 'order' };
const shown = $('[data-shown]');

function render(anim) {
  let n = 0;
  const sorted = [...rows].sort((a, b) => {
    if (state.sort === 'split') return b.dataset.split - a.dataset.split || a.dataset.order - b.dataset.order;
    if (state.sort === 'price') return a.dataset.price - b.dataset.price || a.dataset.order - b.dataset.order;
    if (state.sort === 'name') return a.dataset.name.localeCompare(b.dataset.name);
    return a.dataset.order - b.dataset.order;
  });
  sorted.forEach((r) => {
    const f = r.dataset.flags.split(' ');
    const ok = (state.cat === 'all' || r.dataset.cat === state.cat)
      && [...state.flags].every((x) => f.includes(x))
      && (!state.q || r.dataset.find.includes(state.q));
    r.hidden = !ok;
    list.appendChild(r);
    r.classList.toggle('is-extra', ok && n >= 5); // phones hide these until "Show all", which must not bring back filtered rows
    if (ok) { if (!anim) fadeIn(r, n); n++; }
  });
  shown.textContent = n;
  $('[data-matches]').textContent = n;
  table.classList.toggle('is-empty', n === 0);
  $('.compare').classList.toggle('is-all', n <= 5 || table.classList.contains('is-all'));
  table.classList.add('is-in');
}

const visible = () => rows.filter((r) => !r.hidden && getComputedStyle(r).display !== 'none');
let tblBusy = null;
function apply(soft) {
  // Safari throws when the address changes too often; the table works without it
  try { history.replaceState(history.state, '', location.pathname + writeView(location.search, state) + location.hash); } catch { /* same */ }
  const old = visible();
  if (soft || !old[0]?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { render(false); return; }
  const run = tblBusy = {};
  const outs = old.map((r) => r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }));
  Promise.all(outs.map((a) => a.finished.catch(() => {}))).then(() => {
    if (run !== tblBusy) return;
    outs.forEach((a) => a.cancel());
    const h0 = list.offsetHeight;
    render(true);
    const h1 = list.offsetHeight;
    if (h0 !== h1) { list.style.overflow = 'hidden'; list.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 450, easing: EASE }).finished.then(() => { list.style.overflow = ''; }, () => {}); }
    visible().forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: Math.min(i * 45, 300), easing: EASE, fill: 'backwards' }));
  });
}

$$('.compare .tab').forEach((t) => t.addEventListener('click', () => {
  $$('.compare .tab').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  if (state.cat === t.dataset.cat) return;
  state.cat = t.dataset.cat; apply();
}));
$$('.chip').forEach((c) => c.addEventListener('click', () => {
  const on = c.getAttribute('aria-pressed') !== 'true';
  c.setAttribute('aria-pressed', String(on));
  on ? state.flags.add(c.dataset.flag) : state.flags.delete(c.dataset.flag);
  apply();
}));
$('.search input').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); apply(true); });
let syncSort = () => {};
(() => {
  const dd = $('[data-dd]'); if (!dd) return;
  const field = $('.sort-field', dd), listEl = $('.sort-list', dd), val = $('[data-dd-val]', dd);
  const opts = $$('[role=option]', listEl);
  let act = -1;
  syncSort = (v) => {
    const o = opts.find((x) => x.dataset.value === v);
    if (!o) return;
    $('[data-sort-toggle]').setAttribute('aria-label', v === 'split' ? 'Original order' : 'Sort by profit split');
    opts.forEach((x) => x.setAttribute('aria-selected', String(x === o)));
    val.textContent = o.textContent.trim();
  };
  const setAct = (i) => { act = (i + opts.length) % opts.length; opts.forEach((o, k) => o.classList.toggle('is-active', k === act)); listEl.setAttribute('aria-activedescendant', opts[act].id); };
  const open = (on) => {
    dd.classList.toggle('is-open', on);
    field.setAttribute('aria-expanded', String(on));
    if (on) { setAct(Math.max(0, opts.findIndex((o) => o.getAttribute('aria-selected') === 'true'))); listEl.focus({ preventScroll: true }); }
    else { opts.forEach((o) => o.classList.remove('is-active')); }
  };
  const pick = (o) => {
    syncSort(o.dataset.value);
    open(false); field.focus({ preventScroll: true });
    if (state.sort !== o.dataset.value) { state.sort = o.dataset.value; apply(); }
  };
  field.addEventListener('click', () => open(!dd.classList.contains('is-open')));
  field.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(true); } });
  opts.forEach((o, i) => {
    o.addEventListener('click', () => pick(o));
    o.addEventListener('pointermove', () => { if (act !== i) setAct(i); });
  });
  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct(act + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct(act - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setAct(0); }
    else if (e.key === 'End') { e.preventDefault(); setAct(opts.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(opts[act]); }
    else if (e.key === 'Escape' || e.key === 'Tab') { open(false); if (e.key === 'Escape') field.focus({ preventScroll: true }); }
  });
  document.addEventListener('pointerdown', (e) => { if (dd.classList.contains('is-open') && !dd.contains(e.target)) open(false); });
})();
$('[data-sort-toggle]').addEventListener('click', () => {
  state.sort = state.sort === 'split' ? 'order' : 'split';
  syncSort(state.sort);
  apply();
});
$('[data-show-all]').addEventListener('click', () => { table.classList.add('is-all'); $('.compare').classList.add('is-all'); });
$$('.seg button').forEach((b) => b.addEventListener('click', () => {
  $$('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  table.dataset.show = b.dataset.show;
}));
rows.forEach((r) => {
  const btn = $('.f-toggle', r);
  btn.addEventListener('click', () => {
    const open = !r.classList.contains('is-open');
    r.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
  });
});

// a view from the address
const view = readView(location.search, {
  cats: $$('.compare .tab').map((t) => t.dataset.cat),
  flags: $$('.chip').map((c) => c.dataset.flag),
  sorts: $$('.sort-list [role=option]').map((o) => o.dataset.value),
});
if (view.cat !== state.cat || view.flags.length || view.sort !== state.sort || view.q) {
  Object.assign(state, view, { flags: new Set(view.flags) });
  $$('.compare .tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.cat === state.cat)));
  $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(state.flags.has(c.dataset.flag))));
  $('.search input').value = state.q;
  syncSort(state.sort);
  render(true);
}
