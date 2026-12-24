import { ease } from './ease.js';
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = () => innerWidth <= 700;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
root.classList.add('motion-ready');

const shortFmt = { m: (v) => `$${v.toFixed(2)}M`, k: (v) => `$${v.toFixed(1)}K` };
function count(el, delay) {
  const end = parseFloat(el.dataset.count);
  const short = shortFmt[el.dataset.fmt];
  const { pre = '', suf = '' } = el.dataset;
  const fmt = (v) => (short ? short(v) : pre + Math.round(v).toLocaleString('en-US') + suf);
  el.classList.add('is-on');
  if (reduce) return;
  if ('lock' in el.dataset) el.style.minWidth = (el.offsetWidth / parseFloat(getComputedStyle(el).fontSize)).toFixed(3) + 'em';
  const dur = (phone() ? 0.8 : 1.1) * 1000;
  el.textContent = fmt(0);
  let t0 = 0;
  const step = (now) => {
    if (!t0) t0 = now + delay;
    const p = Math.min(Math.max((now - t0) / dur, 0), 1);
    el.textContent = fmt(end * ease(p));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const done = (e) => { if (e.target.matches('[data-reveal]')) e.target.classList.add('is-done'); };
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const g = e.target;
    io.unobserve(g);
    const late = performance.now() < 1000 ? 400 : 0;
    const go = () => {
      g.classList.add('is-in');
      g.querySelectorAll('[data-count]:not(.gsum)').forEach((n, i) => count(n, 100 + i * 70));
      g.addEventListener('transitionend', done);
    };
    late ? setTimeout(go, late) : go();
  }
}, { rootMargin: '0px 0px -15% 0px' });
document.querySelectorAll('[data-reveal-group]').forEach((g) => io.observe(g));
document.addEventListener('rows:changed', () => document.querySelector('.table')?.classList.add('is-in'));

const loopIo = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('is-off', !e.isIntersecting)));
document.querySelectorAll('[data-loop]').forEach((n) => loopIo.observe(n));

const header = document.querySelector('.header');
let lastY = scrollY, ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const y = scrollY;
    header.classList.toggle('is-solid', y > 80);
    if (!reduce && !header.classList.contains('is-open')) {
      if (y > (phone() ? 200 : 400) && y - lastY > 8) header.classList.add('is-hidden');
      else if (y < lastY) header.classList.remove('is-hidden');
    } else header.classList.remove('is-hidden');
    root.classList.toggle('header-off', header.classList.contains('is-hidden'));
    lastY = y;
    ticking = false;
  });
}, { passive: true });
header.addEventListener('focusin', () => { header.classList.remove('is-hidden'); root.classList.remove('header-off'); });

addEventListener('scroll', () => {
  if (innerHeight + scrollY < document.documentElement.scrollHeight - 4) return;
  document.querySelectorAll('[data-reveal-group]:not(.is-in)').forEach((g) => {
    if (g.getBoundingClientRect().top < innerHeight) { io.unobserve(g); g.classList.add('is-in'); g.addEventListener('transitionend', done); }
  });
}, { passive: true });

const panes = new Map();
const firstMove = new Promise((go) => {
  const types = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'];
  const on = () => { types.forEach((t) => removeEventListener(t, on)); go(); };
  types.forEach((t) => addEventListener(t, on, { passive: true }));
});

if (!reduce) {
  const lim = (v, n) => Math.max(-n, Math.min(n, v));
  const icons = [...document.querySelectorAll('[data-glass]')].map((box) => {
    const it = { box, img: box.querySelector('[data-glass-in]') || box.querySelector('img'), far: +box.dataset.glass, on: false, mx: 0, my: 0, cx: 0, vx: 0, cy: 0, vcy: 0 };
    new IntersectionObserver(([e]) => { it.on = e.isIntersecting; if (it.on) kick(); }, { rootMargin: '80px 0px' }).observe(box);
    if (fine) {
      const area = box.closest('[data-glass-area]');
      area.addEventListener('pointermove', (e) => {
        const r = box.getBoundingClientRect(), q = area.getBoundingClientRect();
        it.mx = lim((e.clientX - r.left - r.width / 2) / (q.width / 2), 1);
        it.my = lim((e.clientY - r.top - r.height / 2) / (q.height / 2), 1);
        kick();
      });
      area.addEventListener('pointerleave', () => { it.mx = it.my = 0; kick(); });
    }
    return it;
  });
  let raf = 0, last = 0;
  const tick = (now) => {
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    const small = phone();
    let moving = false;
    for (const it of icons) {
      if (!it.on) continue;
      const r = it.box.getBoundingClientRect();
      const p = lim((r.top + r.height / 2 - innerHeight / 2) / innerHeight, 1);
      const par = p * (small ? Math.min(12, it.far / 3) : it.far);
      const n = Math.ceil(dt / 0.008), h = dt / n;
      for (let i = 0; i < n; i++) {
        it.vx += ((it.mx - it.cx) * 80 - it.vx * 9) * h; it.cx += it.vx * h;
        it.vcy += ((it.my - it.cy) * 80 - it.vcy * 9) * h; it.cy += it.vcy * h;
      }
      if (Math.abs(it.mx - it.cx) + Math.abs(it.my - it.cy) + (Math.abs(it.vx) + Math.abs(it.vcy)) * 0.1 > 0.002) moving = true;
      it.img.style.transform = `perspective(900px) translate3d(${(it.cx * 10).toFixed(2)}px, ${(par + it.cy * 8).toFixed(2)}px, 0) rotateX(${(it.cy * -9).toFixed(2)}deg) rotateY(${(it.cx * 11).toFixed(2)}deg)`;
      panes.get(it.box)?.move(it.box, it.cx, it.cy, par + it.cy * 8);
    }
    raf = moving ? requestAnimationFrame(tick) : 0;
    if (!raf) last = 0;
  };
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  if (icons.length) addEventListener('scroll', kick, { passive: true });
}

const rnd = (a, b) => a + Math.random() * (b - a);
const SH = 64;
document.querySelectorAll('[data-loop]').forEach((block) => {
  const img = block.querySelector('.stripes');
  const pic = img?.closest('picture');
  if (!pic) return;
  const box = pic.parentElement;
  let pane = null, maskX = null;
  const addGlass = (opts) => {
    if (block.querySelector('.gcard')) firstMove.then(() => import('./glass.js')).then((m) => m.glass(block, { box, ...opts })).then((made) => {
      pane = made;
      if (pane) block.querySelectorAll('.gcard').forEach((c) => panes.set(c, pane));
    });
  };
  if (reduce) {
    if (block.querySelector('.gcard')) { const still = new Image(); still.src = img.currentSrc || img.src; still.decode().then(() => addGlass({ src: still }), () => {}); }
    return;
  }
  const cv = document.createElement('canvas');
  cv.className = 'fx';
  cv.setAttribute('aria-hidden', 'true');
  const ctx = cv.getContext('2d');
  let bars = [], W = 1, H = 1, BW = 4, dpr = 1, src = null;

  const build = () => {
    W = box.clientWidth; H = box.clientHeight;
    const nw = src.naturalWidth, nh = src.naturalHeight;
    if (!W || !H || !nw) return;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    BW = phone() ? 2 : 3;
    const n = Math.ceil(W / BW);
    const s = Math.max(W / nw, H / nh), sw = W / s, sh = H / s;
    const off = document.createElement('canvas');
    off.width = n; off.height = SH;
    const oc = off.getContext('2d', { willReadFrequently: true });
    oc.imageSmoothingQuality = 'high';
    oc.drawImage(src, (nw - sw) / 2, (nh - sh) / 2, sw, sh, 0, 0, n, SH);
    const px = oc.getImageData(0, 0, n, SH).data;
    const lum = (o) => 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2];
    bars = [];
    for (let i = 0; i < n; i++) {
      let lo = 0, hi = 0;
      for (let y = 0; y < SH; y++) { const o = (y * n + i) * 4; if (lum(o) < lum((lo * n + i) * 4)) lo = y; if (lum(o) > lum((hi * n + i) * 4)) hi = y; }
      const oL = (lo * n + i) * 4, oH = (hi * n + i) * 4;
      const D = [px[oL], px[oL + 1], px[oL + 2]], C = [px[oH], px[oH + 1], px[oH + 2]];
      const l0 = lum(oL), span = Math.max(1, lum(oH) - l0);
      const a = new Float32Array(SH);
      for (let y = 0; y < SH; y++) a[y] = Math.min(1, Math.max(0, (lum((y * n + i) * 4) - l0) / span));
      bars.push({ x: i * BW, D, C, a, gain: rnd(0.6, 1.2), glow: rnd(0.4, 1), glow2: rnd(0.75, 1), pulses: [], e: 0, h: 0, drawn: -1 });
    }
  };

  const drawBar = (b) => {
    const x0 = Math.round(b.x * dpr), x1 = Math.round((b.x + BW) * dpr);
    ctx.clearRect(x0, 0, x1 - x0, cv.height);
    b.drawn = b.e;
    if (b.e < 0.004) return;
    const g = 1 - 0.65 * b.e * b.gain, s = 1.35 * b.e * b.glow;
    const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
    for (let y = 0; y < SH; y += 2) {
      const al = Math.min(1, Math.pow(b.a[y], g) * s);
      grad.addColorStop(y / (SH - 2), `rgba(${b.C[0]},${b.C[1]},${b.C[2]},${al.toFixed(3)})`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, x1 - x0, cv.height);
  };
  const drawAll = () => { for (const b of bars) drawBar(b); };

  const env = (t) => (t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2);
  const pulse = (i, at, dur, amp) => { const b = bars[i]; if (b) b.pulses.push({ at, dur, amp }); };

  let reveal = null, shown = false;
  const setMask = (f) => {
    maskX = f;
    const p = f.toFixed(1) + 'px 0';
    for (const n of [cv, img]) { n.style.maskPosition = p; n.style.webkitMaskPosition = p; }
  };
  const sweep = (isReveal) => {
    const now = performance.now() + (isReveal && block.hasAttribute('data-first') ? 200 : 0);
    const ltr = isReveal || Math.random() < 0.5;
    const total = isReveal ? 2200 : rnd(2600, 3800), step = total / bars.length, amp = isReveal ? 0.7 : rnd(0.5, 0.9);
    bars.forEach((b, i) => {
      const k = ltr ? i : bars.length - 1 - i;
      pulse(i, now + k * step + rnd(-50, 50), rnd(900, 1600), amp * rnd(0.5, 1));
    });
    if (isReveal) reveal = { t0: now, dur: total + 800 };
    kick();
  };

  let raf = 0;
  let lastT = 0, hx = -1e5;
  const HR = 90;
  const tick = (now) => {
    let moving = false, dirty = !!reveal;
    const dtS = lastT ? Math.min((now - lastT) / 1000, 0.05) : 1 / 60;
    lastT = now;
    if (reveal) {
      const t = (now - reveal.t0) / reveal.dur;
      setMask(-1.9 * W + 1.6 * W * Math.min(1, Math.max(0, t)));
      if (t >= 1) { reveal = null; shown = true; maskX = null; cv.classList.add('is-shown'); img.classList.remove('fx-mask'); schedule(); } else moving = true;
    }
    for (const b of bars) {
      let e = 0;
      for (let j = b.pulses.length - 1; j >= 0; j--) {
        const p = b.pulses[j], t = (now - p.at) / p.dur;
        if (t >= 1) { b.pulses.splice(j, 1); continue; }
        e = Math.max(e, env(t) * p.amp);
      }
      if (b.pulses.length) moving = true;
      let ht = 0;
      if (hx > -1e4) { const d = Math.abs(b.x + BW / 2 - hx) / HR; if (d < 1) ht = 0.85 * (0.5 + 0.5 * Math.cos(Math.PI * d)) * b.glow2; }
      b.h += (ht - b.h) * (1 - Math.exp(-dtS * (ht > b.h ? 9 : 3)));
      if (Math.abs(ht - b.h) > 0.004) moving = true; else b.h = ht;
      e = Math.max(e, b.h);
      b.e = e;
      if (Math.abs(b.e - b.drawn) > 0.004 || (e === 0 && b.drawn !== 0)) { drawBar(b); dirty = true; }
    }
    if (dirty) pane?.draw();
    raf = moving ? requestAnimationFrame(tick) : 0;
    if (!raf) lastT = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  let timer = 0;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!block.classList.contains('is-off') && !document.hidden && bars.length) sweep(false);
      schedule();
    }, rnd(5000, 11000));
  };

  const start = () => {
    build();
    if (!bars.length) { img.style.opacity = '1'; return; }
    drawAll();
    pic.after(cv);
    img.classList.add('fx-mask');
    setMask(-1.9 * W);
    addGlass({ src, fx: cv, mask: () => maskX });
    const lit = () => { block.classList.add('is-lit'); sweep(true); };
    if (block.hasAttribute('data-first')) lit();
    else {
      const o = new IntersectionObserver((es) => { if (es[0].isIntersecting) { lit(); o.disconnect(); } }, { rootMargin: '0px 0px -15% 0px' });
      o.observe(block);
    }
  };
  const load = () => {
    src = new Image();
    src.src = img.currentSrc || img.src;
    src.decode().then(start, () => { img.style.opacity = '1'; });
  };
  if (img.complete && img.naturalWidth) load(); else { img.addEventListener('load', load, { once: true }); img.addEventListener('error', () => { img.style.opacity = '1'; }, { once: true }); }
  let lastW = box.clientWidth;
  new ResizeObserver(() => { if (bars.length && (Math.abs(box.clientWidth - lastW) > 24 || Math.abs(box.clientHeight - H) > 24)) { lastW = box.clientWidth; build(); drawAll(); if (!shown) setMask(-1.9 * W); pane?.draw(); } }).observe(box);

  if (!fine) return;
  block.addEventListener('pointermove', (e) => {
    if (!shown) return;
    hx = e.clientX - box.getBoundingClientRect().left;
    kick();
  });
  block.addEventListener('pointerleave', () => { hx = -1e5; kick(); });

});

if (fine) {
  document.querySelectorAll('.nav a, .foot-links a, .disc a, .f-link, a.codes-n, .tt a, .ojo-link, .suggest, .review, .crumbs a, .lnk-t').forEach((a) => {
    a.innerHTML = `<span class="roll"><span>${a.innerHTML}</span></span>`;
  });
}

if (fine) {
  document.querySelectorAll('.btn, .card, .alt, .visit, .chip').forEach((el) => {
    el.classList.add('hf');
    const at = (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const d = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) + 4;
      el.style.setProperty('--hx', `${x}px`);
      el.style.setProperty('--hy', `${y}px`);
      el.style.setProperty('--hd', `${d}px`);
    };
    el.addEventListener('pointerenter', (e) => { at(e); requestAnimationFrame(() => el.classList.add('is-h')); });
    el.addEventListener('pointerleave', (e) => { at(e); el.classList.remove('is-h'); });
  });
}

function dotText(el, o) {
  const area = el.closest(o.area) || el;
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  const ctx = cv.getContext('2d');
  const gv = document.createElement('canvas');
  gv.setAttribute('aria-hidden', 'true');
  const gctx = gv.getContext('2d');
  const gid = 'dgoo' + Math.random().toString(36).slice(2, 8);
  const gsvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  gsvg.setAttribute('aria-hidden', 'true');
  gsvg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  gsvg.innerHTML = `<filter id="${gid}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"/></filter>`;
  document.body.appendChild(gsvg);
  let off = null, P = [], dpr = 1, pad = o.pad, color = '#fff', raf = 0, last = 0, dotsA = 0, mx = -1e5, my = -1e5, inside = false, energy = 0, pmx = 0, pmy = 0, pmt = 0, mode = 'wait', t0 = 0, W0 = 0;

  const fit = () => {
    if (!o.fit) return;
    el.style.fontSize = '';
    const r = document.createRange(); r.selectNodeContents(el.firstChild);
    const tw = r.getBoundingClientRect().width, cw = el.clientWidth;
    if (tw && cw) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * (cw / tw) * 0.995}px`;
  };

  const tilt = el.closest('[data-glass-in]');
  const build = () => {
    const was = tilt?.style.transform;
    if (was) tilt.style.transform = 'none';
    measure();
    if (was) tilt.style.transform = was;
  };
  const measure = () => {
    fit();
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    const er = el.getBoundingClientRect();
    const r = document.createRange(); r.selectNodeContents(el.firstChild);
    const tr = r.getBoundingClientRect();
    const w = Math.ceil(er.width + pad * 2), h = Math.ceil(Math.max(er.height, tr.height) + pad * 2);
    dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr;
    cv.style.cssText = `position:absolute;left:${-pad}px;top:${-pad}px;width:${w}px;height:${h}px;pointer-events:none`;
    gv.width = cv.width; gv.height = cv.height;
    gv.style.cssText = cv.style.cssText;
    off = document.createElement('canvas');
    off.width = w * dpr; off.height = h * dpr;
    const oc = off.getContext('2d', { willReadFrequently: true });
    oc.scale(dpr, dpr);
    oc.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    if ('letterSpacing' in oc) oc.letterSpacing = cs.letterSpacing;
    oc.textBaseline = 'alphabetic';
    const m = oc.measureText(el.textContent);
    tx = tr.left - er.left + pad; ty = tr.top - er.top + pad + m.fontBoundingBoxAscent; octx = oc;
    box = { x: tx, y: tr.top - er.top + pad, w: tr.width, h: tr.height };
    renderOff();
    const data = oc.getImageData(0, 0, off.width, off.height).data, OW = off.width;
    const step = Math.max(3, Math.round(fs / o.density));
    P = [];
    for (let cy = 0; cy < h; cy += step) {
      for (let cx = 0; cx < w; cx += step) {
        let ink = 0, sum = 0, cnt = 0;
        for (let y = cy; y < cy + step && y < h; y += 1) for (let x = cx; x < cx + step && x < w; x += 1) { const v = data[(Math.floor(y * dpr) * OW + Math.floor(x * dpr)) * 4 + 3]; ink = Math.max(ink, v); sum += v; cnt++; }
        if (ink > 12) { const x = cx + step / 2, y = cy + step / 2; P.push({ cx, cy, hx: x, hy: y, x, y, vx: 0, vy: 0, d: 0, sx: 0, sy: 0, a: 1, j: 0.3 + Math.random() * 0.9, r: step * Math.sqrt(sum / cnt / 255 / Math.PI) }); }
      }
    }
    o.step = step; o.r = step * 0.42;
    gsvg.querySelector('feGaussianBlur').setAttribute('stdDeviation', (step * 0.3).toFixed(2));
    W0 = w;
  };

  let tx = 0, ty = 0, octx = null, box = null, cells = [], ci = null;
  function renderOff() {
    octx.save(); octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, off.width, off.height); octx.restore();
    octx.fillStyle = color;
    octx.fillText(el.firstChild.nodeValue, tx, ty);
  }
  const drawIntro = (now) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const s = o.step, OW = off.width, data = octx.getImageData(0, 0, OW, off.height).data;
    let all = true;
    ctx.fillStyle = color;
    for (const c of cells) {
      const t = now - t0 - c.d;
      const ts = ci.counted ? now - ci.end : -1;
      if (ts < 260) all = false;
      if (t <= 0) continue;
      let sum = 0, n = 0;
      const x0 = Math.floor(c.cx * dpr), y0 = Math.floor(c.cy * dpr), x1 = Math.floor((c.cx + s) * dpr), y1 = Math.floor((c.cy + s) * dpr);
      for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { sum += data[(y * OW + x) * 4 + 3]; n++; }
      const cov = n ? sum / n / 255 : 0;
      if (cov < 0.02) continue;
      const grow = Math.min(1, t / 260), swap = Math.min(1, Math.max(0, ts / 260));
      if (swap < 1) {
        ctx.globalAlpha = 1 - swap;
        ctx.beginPath(); ctx.arc(c.cx + s / 2, c.cy + s / 2, s * Math.sqrt(cov / Math.PI) * (1 - (1 - grow) ** 3), 0, 6.2832); ctx.fill();
      }
      if (swap > 0) { ctx.globalAlpha = swap; ctx.drawImage(off, x0, y0, x1 - x0, y1 - y0, c.cx, c.cy, s, s); }
    }
    ctx.globalAlpha = 1;
    return all;
  };
  const dot = (p, rr, a) => {
    const s = o.step, dist = Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
    let c = ctx;
    if (dist < s * 2) {
      const f = 1 - dist / (s * 2), e = f * f * (3 - 2 * f);
      rr += (s * 0.78 - rr) * e; c = gctx; gUsed = true;
    }
    c.fillStyle = color; c.globalAlpha = a;
    c.beginPath(); c.arc(p.x, p.y, rr, 0, 6.2832); c.fill();
  };
  let gUsed = false;
  const clipG = () => {
    if (!gUsed) return;
    gctx.save(); gctx.setTransform(1, 0, 0, 1, 0, 0); gctx.globalAlpha = 1;
    gctx.globalCompositeOperation = 'destination-in'; gctx.drawImage(off, 0, 0);
    gctx.restore();
  };
  const piece = (p, rr, land, a) => {
    const s = o.step;
    if (land < 1 && rr > 0.2) dot(p, rr, a * (1 - land));
    if (land > 0) { ctx.globalAlpha = a * land; ctx.drawImage(off, p.cx * dpr, p.cy * dpr, s * dpr, s * dpr, p.x - s / 2, p.y - s / 2, s, s); }
  };
  const away = (p) => p.a < 1 || Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy) > 0.6;
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gctx.clearRect(0, 0, gv.width, gv.height);
    gctx.fillStyle = color; gctx.globalAlpha = 1; gUsed = false;
    if (mode === 'wait') return;
    const s = o.step, moved = [];
    if (mode === 'in') {
      ctx.fillStyle = color;
      const OW = off.width, data = o.count ? octx.getImageData(0, 0, OW, off.height).data : null;
      for (const p of P) {
        if (p.a <= 0) continue;
        let rr = p.r;
        if (data) {
          let sum = 0, n = 0;
          const x0 = Math.floor(p.cx * dpr), y0 = Math.floor(p.cy * dpr), x1 = Math.floor((p.cx + s) * dpr), y1 = Math.floor((p.cy + s) * dpr);
          for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { sum += data[(y * OW + x) * 4 + 3]; n++; }
          rr = n ? s * Math.sqrt(sum / n / 255 / Math.PI) : 0;
        }
        piece(p, rr, p.land || 0, p.a);
      }
      ctx.globalAlpha = 1;
      clipG();
      return;
    } else if (dotsA > 0.003) {
      ctx.globalAlpha = 1 - dotsA;
      ctx.drawImage(off, 0, 0, cv.width / dpr, cv.height / dpr);
      ctx.globalAlpha = 1;
      for (const p of P) if (away(p)) ctx.clearRect(p.cx, p.cy, s, s);
      ctx.fillStyle = color;
      for (const p of P) {
        ctx.globalAlpha = away(p) ? p.a : dotsA;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    } else {
      ctx.drawImage(off, 0, 0, cv.width / dpr, cv.height / dpr);
      for (const p of P) if (away(p)) moved.push(p);
      if (!moved.length) return;
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      for (const p of moved) { ctx.beginPath(); ctx.arc(p.hx, p.hy, s * 1.3, 0, 6.2832); ctx.fill(); }
      ctx.restore();
      gctx.save();
      for (const p of moved) { gctx.beginPath(); gctx.arc(p.hx, p.hy, s * 2.6, 0, 6.2832); gctx.fill(); }
      gctx.globalCompositeOperation = 'source-in';
      gctx.drawImage(off, 0, 0, gv.width / dpr, gv.height / dpr);
      for (const p of moved) gctx.clearRect(p.cx, p.cy, s, s);
      gctx.restore();
      for (const p of moved) dot(p, p.r, 1);
      ctx.globalAlpha = 1;
      gUsed = true; clipG();
      return;
    }
    if (!moved.length) return;
    ctx.fillStyle = color;
    for (const p of moved) {
      if (p.a <= 0) continue;
      ctx.globalAlpha = p.a;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const assemble = () => {
    mode = 'in'; t0 = performance.now() + (o.delay || 0);
    for (const p of P) {
      const k = p.hx / W0;
      p.d = k * o.sweep + Math.random() * 160;
      p.sx = p.hx + (Math.random() - 0.3) * o.spread;
      p.sy = p.hy + (Math.random() - 0.5) * o.spread;
      p.x = p.sx; p.y = p.sy; p.a = 0;
    }
    kick();
  };
  const countIn = () => {
    const end = parseFloat(el.dataset.count), m = shortFmt[el.dataset.fmt];
    const fmt = (v) => (m ? m(v) : (el.dataset.pre || '') + Math.round(v) + (el.dataset.suf || ''));
    el.firstChild.nodeValue = fmt(end);
    build();
    if ('lock' in el.dataset) el.style.width = (el.offsetWidth / parseFloat(getComputedStyle(el).fontSize)).toFixed(3) + 'em';
    const s = o.step;
    P = [];
    for (let cy = Math.floor(box.y / s) * s; cy < box.y + box.h; cy += s) for (let cx = Math.floor(box.x / s) * s; cx < box.x + box.w; cx += s) {
      P.push({ cx, cy, hx: cx + s / 2, hy: cy + s / 2, x: 0, y: 0, vx: 0, vy: 0, a: 0, j: 1, r: 0 });
    }
    ci = { counted: false };
    el.firstChild.nodeValue = fmt(0); renderOff();
    assemble();
    const start = t0 + 80, dur = o.sweep + o.fly * 0.7;
    const step = (now) => {
      const p = Math.min(Math.max((now - start) / dur, 0), 1);
      el.firstChild.nodeValue = fmt(end * ease(p));
      renderOff();
      if (p < 1) requestAnimationFrame(step); else { ci.counted = true; kick(); }
    };
    requestAnimationFrame(step);
  };
  const outE = (t) => 1 - (1 - t) ** 3;
  const countUp = () => {
    const end = parseFloat(el.dataset.count), m = shortFmt[el.dataset.fmt];
    const fmt = (v) => (m ? m(v) : (el.dataset.pre || '') + Math.round(v) + (el.dataset.suf || ''));
    const dur = (phone() ? 0.9 : 1.2) * 1000;
    el.firstChild.nodeValue = fmt(0);
    build();
    const s = o.step;
    cells = [];
    for (let cy = Math.floor(box.y / s) * s; cy < box.y + box.h; cy += s) for (let cx = Math.floor(box.x / s) * s; cx < box.x + box.w; cx += s) {
      cells.push({ cx, cy, d: ((cx - box.x) / box.w) * o.sweep + Math.random() * 140 });
    }
    mode = 'intro'; t0 = performance.now() + (o.delay || 0); ci = { done: false };
    kick();
    const start = t0 + 120;
    const step = (now) => {
      const p = Math.min(Math.max((now - start) / dur, 0), 1);
      el.firstChild.nodeValue = fmt(end * ease(p));
      renderOff();
      if (!raf) draw();
      if (p < 1) requestAnimationFrame(step);
      else { ci.counted = true; ci.end = performance.now(); }
    };
    requestAnimationFrame(step);
  };

  const tick = (now) => {
    const dt = last ? Math.min((now - last) / 1000, 0.033) : 1 / 60;
    last = now;
    energy = Math.max(0, energy - dt * (0.45 + energy * 0.25));
    if (energy < 0.01) energy = 0;
    let moving = energy > 0;
    if (mode === 'intro') {
      const all = drawIntro(now);
      if (all && ci.counted) { build(); P.forEach((q) => { q.a = 1; }); mode = 'live'; draw(); }
      else { raf = requestAnimationFrame(tick); return; }
    } else if (mode === 'in') {
      let all = true;
      for (const p of P) {
        const t = Math.min(1, Math.max(0, (now - t0 - p.d) / o.fly));
        if (t < 1) all = false;
        const e = outE(t);
        p.x = p.sx + (p.hx - p.sx) * e; p.y = p.sy + (p.hy - p.sy) * e; p.a = Math.min(1, t * 2.2);
        p.land = t >= 1 ? 1 : 0;
      }
      moving = true;
      if (all && (!o.count || (ci && ci.counted))) { mode = 'live'; dotsA = 0; if (o.count) { build(); P.forEach((q) => { q.a = 1; }); } }
    } else {
      const kOut = 1 - Math.exp(-dt * 10), kIn = 1 - Math.exp(-dt * 14);
      for (const p of P) {
        if (p.rd) {
          const t = (now - p.rt) / p.rd;
          if (t >= 1) { p.ox = p.oy = 0; p.rd = 0; }
          else { const q = t < 0 ? 0 : t, e = q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2; p.ox = p.ex * (1 - e); p.oy = p.ey * (1 - e); moving = true; }
        }
        const tx = p.hx + (p.ox || 0), ty = p.hy + (p.oy || 0);
        const far = Math.abs(tx - p.hx) + Math.abs(ty - p.hy) > Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy), k = far ? kOut : kIn;
        p.x += (tx - p.x) * k; p.y += (ty - p.y) * k;
        if (Math.abs(tx - p.x) + Math.abs(ty - p.y) > 0.3) moving = true;
        else { p.x = tx; p.y = ty; }
      }

    }
    draw();
    raf = moving ? requestAnimationFrame(tick) : 0;
    if (!raf) last = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  document.fonts.ready.then(() => {
    color = getComputedStyle(el.parentElement).color;
    build();
    if (!P.length) return;
    el.classList.add('dots', 'is-on');
    el.appendChild(cv); el.appendChild(gv);
    P.forEach((p) => { p.a = 0; });
    draw();
    const go = () => (o.count ? countIn() : assemble());
    if (o.now) go();
    else {
      const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { go(); io.disconnect(); } }, { rootMargin: '0px 0px -10% 0px' });
      io.observe(el);
    }
    let lw = el.clientWidth;
    addEventListener('resize', () => {
      if (Math.abs(el.clientWidth - lw) < 8) return;
      lw = el.clientWidth;
      build(); P.forEach((p) => { p.a = 1; }); mode = 'live'; draw();
    });
    if (!fine) return;
    area.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      mx = (e.clientX - r.left) * (cv.offsetWidth / r.width || 1); my = (e.clientY - r.top) * (cv.offsetHeight / r.height || 1); inside = true;
      const t = performance.now(), dtm = Math.max(8, t - pmt);
      const speed = pmt && t - pmt < 200 ? Math.hypot(mx - pmx, my - pmy) / dtm : 0;
      pmx = mx; pmy = my; pmt = t;
      if (mode !== 'live') return;
      const sp = Math.min(3, speed * 1.3);
      if (sp < 0.08) return;
      const R = o.radius * (1 + 0.2 * sp);
      for (const p of P) {
        const dx = p.hx - mx, dy = p.hy - my, d = Math.hypot(dx, dy);
        if (d >= R) continue;
        const w = 1 - d / R, f = w * w * (3 - 2 * w) * o.hover * sp * p.j, n = d || 1;
        if (f <= Math.hypot(p.ox || 0, p.oy || 0)) continue;
        p.ex = p.ox = (dx >= 0 ? 1 : -1) * f; p.ey = p.oy = (dy / n) * f * 0.28;
        p.rt = t + 120; p.rd = 450 + 450 * Math.min(1, f / (o.hover * 3));
      }
      kick();
    });
    area.addEventListener('pointerleave', () => { inside = false; kick(); });
  });
}

const sumEl = document.querySelector('.payout-sum, .gsum');
if (sumEl) {
  if (reduce) { if (sumEl.dataset.count) count(sumEl, 0); }
  else dotText(sumEl, { area: '[data-loop]', pad: 40, density: 26, delay: 250, sweep: 900, fly: 1000, spread: 60, radius: 52, hover: 22, now: true, count: 'count' in sumEl.dataset });
}
const bigEl = document.querySelector('.big');
if (bigEl && !reduce) dotText(bigEl, { area: '.foot', pad: 60, fit: true, density: 30, sweep: 1300, fly: 1000, spread: 140, radius: 90, hover: 38 });
if (!reduce) document.querySelectorAll('.nf-4').forEach((el, i) => {
  const fs = parseFloat(getComputedStyle(el).fontSize);
  dotText(el, { area: '.nf', pad: Math.min(60, fs * 0.12), density: fs > 600 ? 72 : fs > 350 ? 52 : 40, delay: 150 + i * 620, sweep: 620, fly: 1000, spread: 140, radius: Math.max(50, fs * 0.13), hover: 38, now: true });
});

if (fine && !reduce) {
  const doc = document.documentElement;
  let target = scrollY, cur = scrollY, raf = 0, last = 0;
  const max = () => doc.scrollHeight - innerHeight;
  const scrollable = (n) => {
    for (; n && n !== document.body && n !== doc; n = n.parentElement) {
      const s = getComputedStyle(n).overflowY;
      if ((s === 'auto' || s === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
    }
    return false;
  };
  const step = (now) => {
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    cur += (target - cur) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - cur) < 0.4) cur = target;
    window.scrollTo({ top: cur, behavior: 'instant' });
    raf = cur !== target ? requestAnimationFrame(step) : 0;
    if (!raf) last = 0;
  };
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || doc.classList.contains('menu-open') || document.querySelector('dialog[open]') || scrollable(e.target)) return;
    e.preventDefault();
    if (!raf) { cur = target = scrollY; }
    const d = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
    target = Math.max(0, Math.min(max(), target + d));
    if (!raf) raf = requestAnimationFrame(step);
  }, { passive: false });
  addEventListener('scroll', () => {
    if (raf && Math.abs(scrollY - cur) < 3) return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    cur = target = scrollY;
  }, { passive: true });
}
