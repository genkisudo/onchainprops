export const CYCLE = 7;
export function layout(art) {
  const n = art.length;
  const out = art.map((a) => ({ wide: !!a, span2: false, full: false, fullT: false }));
  let used = 0;
  const close = (c) => {
    if (used === 1) c.full = true;
    else if (used === 2) c[c.wide ? 'full' : 'span2'] = true;
    used = 0;
  };
  out.forEach((c, i) => {
    const w = c.wide ? 2 : 1;
    if (i && (used + w > 3 || i % CYCLE === 0)) close(out[i - 1]);
    used = (used + w) % 3;
  });
  if (n) close(out[n - 1]);
  let run = 0;
  out.forEach((c, i) => {
    if (c.wide) { run = 0; return; }
    run++;
    if (i === n - 1 || out[i + 1].wide || (i + 1) % CYCLE === 0) { if (run % 2) c.fullT = true; run = 0; }
  });
  return out;
}
