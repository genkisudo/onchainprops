import { EASE } from './dom.js';

export function bindTabs({ tabs, items, roots, key, apply }) {
  let busy = null;
  const seen = (c) => c.getClientRects().length > 0;
  tabs.forEach((t) => t.addEventListener('click', () => {
    if (t.getAttribute('aria-selected') === 'true') return;
    tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    const k = t.dataset[key];
    const swap = () => {
      const h0 = roots.map((r) => r.offsetHeight);
      apply(k);
      roots.forEach((r, i) => {
        const h1 = r.offsetHeight;
        if (h0[i] !== h1) r.animate?.([{ height: h0[i] + 'px' }, { height: h1 + 'px' }], { duration: 450, easing: EASE });
      });
      let i = 0;
      items().filter(seen).forEach((c) => c.animate?.([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: Math.min(i++ * 45, 300), easing: EASE, fill: 'backwards' }));
    };
    const old = items().filter(seen);
    if (!old[0]?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
    const run = busy = {};
    const outs = old.map((c) => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in', fill: 'forwards' }));
    Promise.all(outs.map((a) => a.finished.catch(() => {}))).then(() => {
      if (run === busy) swap();
      outs.forEach((a) => a.cancel());
    });
  }));
}
