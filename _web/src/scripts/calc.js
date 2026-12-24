import { $, $$ } from './dom.js';
import { ease } from './ease.js';
import { readNumber } from './ev-input.js';
import { estimatePassRate, clamp } from './ev-solver.js';

const form = $('[data-ev]');
if (form) {
  const DEF = { fee: 500, payout: 4000, passRate: 25, payoutProb: 60, winRate: 40, rr: 1.5, riskPct: 50, target: 6, drawdown: 4 };
  const EST = ['winRate', 'rr', 'riskPct', 'target', 'drawdown'];
  const DD = {
    static: 'Static (drawdown stays below the starting balance)',
    trailing: 'Trailing (follows your peak balance after each trade, stops at the starting balance)',
  };
  const inp = Object.fromEntries(Object.keys(DEF).map((k) => [k, form.elements[k]]));
  const out = Object.fromEntries($$('[data-o]').map((n) => [n.dataset.o, n]));
  const toggle = $('.ev-more'), apply = $('.ev-use'), dds = $$('[data-dd]'), res = $('.ev-res'), copy = $('.ev-copy'), bar = $('.ev-bar');
  let dd = 'static', fromEst = false, approx = false, calcStr = null;

  const num = (i) => readNumber(i.value, i.name === 'fee' || i.name === 'payout');
  const f = (v, a, b) => Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: a, maximumFractionDigits: b });
  const sgn = (v, plus) => (v < 0 ? '\u2212' : plus && v > 0 ? '+' : '');
  const money = (v, plus) => (Math.abs(v) < 0.005 ? '$0.00' : sgn(v, plus) + '$' + f(v, 2, 2));
  const plain = (v) => '$' + f(v, Number.isInteger(v) ? 0 : 2, 2);
  const pct = (v, plus) => (v === 0 ? '0.0%' : sgn(v, plus) + f(v * 100, 1, 2) + '%');
  const open = (on) => toggle.setAttribute('aria-expanded', String(on));

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, DUR = 800, shown = {}, moving = new Map();
  let live = false, raf = 0;
  const frame = (now) => {
    for (const [k, m] of moving) {
      m.t0 ??= now;
      const t = Math.min((now - m.t0) / DUR, 1);
      shown[k] = t < 1 ? m.from + (m.to - m.from) * (m.run ? 1 - (1 - t) ** 3 : ease(t)) : m.to;
      m.draw(shown[k]);
      if (t === 1) moving.delete(k);
    }
    raf = moving.size ? requestAnimationFrame(frame) : 0;
  };
  const roll = (k, to, draw, empty) => {
    const was = moving.get(k);
    if (to === null) { moving.delete(k); shown[k] = 0; empty(); return; }
    if (was && was.to === to) { was.draw = draw; return; }
    const from = shown[k] ?? 0;
    if (!live || still || from === to) { moving.delete(k); shown[k] = to; draw(to); return; }
    draw(from);
    moving.set(k, { from, to, draw, run: !!was });
    raf ||= requestAnimationFrame(frame);
  };
  const rollText = (k, to, fmt) => roll(k, to, (v) => { out[k].textContent = fmt(v); }, () => { out[k].textContent = '\u2014'; });
  const pctTo = (to, plus) => { const d = to === null ? 1 : pct(to).split('.')[1].length - 1; return (v) => (v === to ? pct(v, plus) : sgn(v, plus) + f(v * 100, d, d) + '%'); };

  const setEv = (t, len = t.length) => { out.ev.textContent = t; out.ev.style.setProperty('--len', Math.max(len, t.length)); if (out.bar) out.bar.textContent = t; };

  const syncEst = () => {
    dds.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dd === dd)));
    out.ddHint.textContent = DD[dd];
    out.passHint.textContent = !fromEst ? 'Chance of passing the 1\u2011step eval' : approx ? 'Approximate (\u2248) from the calculator below' : 'Calculated from the inputs below';
    const cur = num(inp.passRate);
    const same = calcStr === null || (cur !== null && Math.abs(cur - calcStr) < 0.005);
    apply.disabled = same;
    apply.textContent = same && calcStr !== null ? 'In use' : 'Use this';
  };

  const estimate = (put) => {
    const e = estimatePassRate(...EST.map((k) => num(inp[k])), dd);
    rollText('edge', e.edge, (v) => (Math.abs(v) < (v === e.edge ? 1e-9 : 0.005) ? '0.00R' : sgn(v, true) + Math.abs(v).toFixed(2) + 'R'));
    if (e.prob === null) {
      calcStr = null;
      rollText('calc', null);
      if (put) { inp.passRate.value = ''; fromEst = true; approx = false; }
    } else {
      calcStr = ((Math.round(e.prob * 1e4) / 1e4) * 100).toFixed(2);
      rollText('calc', +calcStr, (v) => (e.approx ? '\u2248' : '') + v.toFixed(2) + '%');
      if (put) { inp.passRate.value = calcStr; fromEst = true; approx = !!e.approx; }
    }
    syncEst();
  };

  const calculate = () => {
    const pos = (v) => (v === null ? null : Math.max(v, 0)), part = (v) => (v === null ? null : clamp(v, 0, 100) / 100);
    const fee = pos(num(inp.fee)), payout = pos(num(inp.payout)), pass = part(num(inp.passRate)), prob = part(num(inp.payoutProb));
    const both = pass !== null && prob !== null ? pass * prob : null;
    const ev = both !== null && payout !== null && fee !== null ? both * payout - fee : null;
    const gross = prob !== null && payout !== null ? prob * payout : 0;
    const be = fee !== null && gross > 0 ? fee / gross : null;
    const cost = fee !== null && pass > 0 ? fee / pass : null;
    const roi = ev !== null && fee > 0 ? ev / fee : null;
    const kind = ev === null ? '' : ev > 0.004 ? 'pos' : ev < -0.004 ? 'neg' : 'zero';
    res.dataset.kind = kind;
    out.verdict.textContent = { '': 'Enter inputs', pos: 'Positive EV', neg: 'Negative EV', zero: 'Break-even' }[kind];
    const len = ev === null ? 1 : money(ev, true).length;
    roll('ev', ev, (v) => setEv(money(v, true), len), () => setEv('\u2014'));
    const need = 'Fill in fee, expected payout, pass rate, and payout probability';
    roll('sub', ev === null ? null : both * payout, (v) => { out.sub.textContent = `Expected payout ${money(v)} \u2212 Fee ${money(fee)}`; }, () => { out.sub.textContent = need; });
    clearTimeout(res.say);
    if (live) res.say = setTimeout(() => { out.live.textContent = ev === null ? need : `Expected Value ${money(ev, true)}`; }, DUR);
    out.formula.textContent = ev === null ? '\u2014' : `EV = ${approx && fromEst ? '\u2248' : ''}${f(pass * 100, 2, 2)}% \u00d7 ${f(prob * 100, 0, 2)}% \u00d7 ${plain(payout)} \u2212 ${plain(fee)} = ${money(ev, true)}`;
    rollText('combined', both, pctTo(both));
    const beTo = pctTo(be);
    rollText('breakeven', be, (v) => beTo(v) + (be > 1 ? ' (>100%)' : ''));
    out.breakeven.classList.toggle('is-warn', be > 1);
    rollText('cost', cost, (v) => money(v));
    rollText('roi', roi, pctTo(roi, true));
    out.roi.classList.toggle('is-warn', roi < 0);
  };

  const share = () => {
    const u = new URL(location.href.split(/[?#]/)[0]), p = u.searchParams;
    const put = (k) => { if (num(inp[k]) !== null) p.set(k, num(inp[k])); };
    ['fee', 'payout', 'payoutProb'].forEach(put);
    if (!fromEst) put('passRate');
    if (fromEst || toggle.getAttribute('aria-expanded') === 'true') { EST.forEach(put); if (dd === 'trailing') p.set('dd', dd); }
    return u.href;
  };
  const say = (t) => {
    copy.style.minWidth ||= copy.offsetWidth + 'px';
    copy.textContent = t;
    clearTimeout(copy.t);
    copy.t = setTimeout(() => { copy.textContent = 'Copy shareable link'; }, 1600);
  };
  copy.addEventListener('click', async () => {
    const url = share();
    try { await navigator.clipboard.writeText(url); say('Link copied'); } catch { history.replaceState(null, '', url); say('Link is in the address bar'); }
  });
  $('.ev-reset').addEventListener('click', () => {
    for (const k in DEF) inp[k].value = DEF[k];
    dd = 'static'; fromEst = approx = false;
    estimate(false); calculate();
  });

  toggle.addEventListener('click', () => open(toggle.getAttribute('aria-expanded') !== 'true'));
  apply.addEventListener('click', () => { estimate(true); calculate(); });
  dds.forEach((b) => b.addEventListener('click', () => { dd = b.dataset.dd; estimate(true); calculate(); }));
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const k = e.target.name, clean = e.target.value.replace(/[^\d.,]/g, '');
    if (clean !== e.target.value) e.target.value = clean;
    if (EST.includes(k)) estimate(true);
    if (k === 'passRate') { fromEst = approx = false; syncEst(); }
    calculate();
  });

  const q = new URLSearchParams(location.search);
  for (const k in DEF) if (q.has(k) && q.get(k) !== '' && +q.get(k) >= 0) inp[k].value = +q.get(k);
  if (q.get('dd') === 'trailing') dd = 'trailing';
  estimate((q.get('mode') === 'estimate' || [...EST, 'dd'].some((k) => q.has(k))) && !q.has('passRate'));
  calculate();
  live = true;

  let formOn = false, resOn = false;
  const upd = () => bar.classList.toggle('is-on', formOn && !resOn);
  new IntersectionObserver(([e]) => { formOn = e.isIntersecting; upd(); }, { rootMargin: '-25% 0px -25% 0px' }).observe(form);
  new IntersectionObserver(([e]) => { resOn = e.isIntersecting; upd(); }, { rootMargin: '0px 0px -10% 0px' }).observe(res);
}
