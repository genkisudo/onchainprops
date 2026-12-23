export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const EASE = 'cubic-bezier(0.5, 0, 0.1, 1)';
export const fadeIn = (el, i, step = 20) => el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: Math.min(i * step, 200), easing: EASE, fill: 'backwards' });
