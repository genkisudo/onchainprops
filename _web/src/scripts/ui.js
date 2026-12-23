import { $, $$ } from './dom.js';
import './subscribe.js';

['.compare .tabs', '.res-bar .tabs', '.blog-bar .tabs'].forEach((sel) => {
  const bar = document.querySelector(sel), pill = bar && bar.querySelector('.tab-pill');
  if (!pill) return;
  const place = () => {
    const t = $('.tab[aria-selected=true]', bar);
    if (!t) return;
    pill.style.width = t.offsetWidth + 'px'; pill.style.height = t.offsetHeight + 'px';
    pill.style.transform = 'translate(' + t.offsetLeft + 'px,' + t.offsetTop + 'px)';
  };
  place();
  requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add('is-ready')));
  $$('.tab', bar).forEach((t) => t.addEventListener('click', () => { setTimeout(place); const sc = bar.closest('.tabs-scroll'); if (sc && sc.scrollWidth > sc.clientWidth) t.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }));
  new ResizeObserver(() => { pill.classList.remove('is-ready'); place(); requestAnimationFrame(() => pill.classList.add('is-ready')); }).observe(bar);
  document.fonts?.ready.then(place);
});

const qs = $$('.qa button');
qs.forEach((b) => b.addEventListener('click', () => {
  const open = b.getAttribute('aria-expanded') !== 'true';
  qs.forEach((x) => x.setAttribute('aria-expanded', String(x === b && open)));
}));

const header = $('.header');
const burger = $('.burger');
const setMenu = (open) => {
  header.classList.toggle('is-open', open);
  if (open) header.classList.remove('is-hidden');
  document.documentElement.classList.toggle('menu-open', open);
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
};
addEventListener('keydown', (e) => { if (e.key === 'Escape' && header.classList.contains('is-open')) { setMenu(false); burger.focus(); } });
matchMedia('(min-width: 701px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
burger.addEventListener('click', () => setMenu(!header.classList.contains('is-open')));
$$('.menu a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

(() => {
  const link = document.querySelector('.ojo-cube');
  const host = link && link.querySelector('.logo-cube-three__host');
  if (!host || !window.WebGLRenderingContext) return;
  let near = false, acted = false, added = false;
  const load = () => {
    if (added || !near || !acted) return;
    added = true;
    const s = document.createElement('script');
    s.src = '/js/ojo-cube.js'; s.async = true;
    s.onload = () => {
      const wait = () => (host.querySelector('canvas') ? requestAnimationFrame(() => requestAnimationFrame(() => link.classList.add('is-3d'))) : setTimeout(wait, 100));
      wait();
    };
    document.body.appendChild(s);
  };
  link.addEventListener('click', (e) => { if (link.classList.contains('is-3d')) e.preventDefault(); });
  new IntersectionObserver((es) => {
    for (const e of es) { host.__off = !e.isIntersecting; if (e.isIntersecting) { near = true; load(); } }
  }, { rootMargin: '600px 0px' }).observe(link);
  const act = () => { acted = true; load(); ['pointermove', 'scroll', 'touchstart', 'keydown'].forEach((t) => removeEventListener(t, act)); };
  ['pointermove', 'scroll', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, act, { passive: true, once: true }));
})();

$$('.to-top').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  if (e.detail === 0) $('.header .logo')?.focus({ preventScroll: true });
}));
