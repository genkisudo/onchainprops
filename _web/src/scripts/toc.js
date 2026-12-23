import { $, $$ } from './dom.js';

const bar = $('[data-toc]');
if (bar) {
  const sc = $('.toc-scroll', bar), ink = $('.toc-ink', bar), track = $('.toc-track', bar), thumb = $('i', track);
  const items = $$('a', bar).map((a) => ({ a, s: document.getElementById(a.hash.slice(1)) }));
  const wide = matchMedia('(min-width: 1100px)');
  let cur = null;

  const place = () => {
    const { a } = cur;
    if (wide.matches) { ink.style.cssText = `height:${a.offsetHeight}px;transform:translateY(${a.offsetTop}px)`; return; }
    ink.style.cssText = `width:${a.offsetWidth}px;transform:translateX(${a.offsetLeft}px)`;
  };
  const bars = () => {
    const k = sc.clientWidth / sc.scrollWidth;
    track.classList.toggle('is-none', k > 0.995);
    thumb.style.width = k * 100 + '%';
    thumb.style.transform = `translateX(${(sc.scrollLeft / sc.clientWidth) * 100}%)`;
  };
  const set = (it) => {
    if (it === cur) return;
    const first = !cur && it === items[0];
    cur?.a.removeAttribute('aria-current');
    cur = it;
    it.a.setAttribute('aria-current', 'true');
    place();
    if (!wide.matches && !first) sc.scrollTo({ left: it.a.offsetLeft + parseFloat(getComputedStyle(sc).paddingLeft) - (sc.clientWidth - it.a.offsetWidth) / 2, behavior: 'smooth' });
  };
  const spy = () => {
    const y = innerHeight * 0.35;
    let it = items[0];
    for (const x of items) if (x.s.getBoundingClientRect().top <= y) it = x;
    set(it);
    bar.classList.toggle('is-stuck', !wide.matches && bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1);
  };
  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; spy(); }); }, { passive: true });
  sc.addEventListener('scroll', bars, { passive: true });
  requestAnimationFrame(() => setTimeout(() => {
    spy(); bars();
    requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.add('is-ready')));
    new ResizeObserver(() => { bar.classList.remove('is-ready'); place(); bars(); requestAnimationFrame(() => bar.classList.add('is-ready')); }).observe(sc);
    document.fonts?.ready.then(() => { place(); bars(); });
  }));
}
