const VS = `#version 300 es
in vec2 a; out vec2 v; void main() { v = vec2(a.x, -a.y) * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D back;
uniform vec2 size;
uniform vec2 shift;
uniform float pad, cut, zone, glow;
float dist(vec2 p) {
  vec2 e = max(min(p, size - p), .5);
  float w = pow(e.x, -1.5) + pow(e.y, -1.5);
  if (cut > 0.) { float c = max((size.x - p.x + size.y - p.y) * .7071 - cut * .5142, .5) * .8; w += pow(c, -1.5); }
  return pow(w, -1. / 1.5);
}
vec3 at(vec2 p) { return texture(back, (p + pad) / (size + 2. * pad)).rgb; }
void main() {
  vec2 p = v * size;
  float d = dist(p), x = clamp(d / zone, 0.004, 1.), q = 1. - x;
  vec2 n = vec2(dist(p + vec2(1., 0.)) - dist(p - vec2(1., 0.)), dist(p + vec2(0., 1.)) - dist(p - vec2(0., 1.)));
  n /= max(length(n), .001);
  float s = 1. - q * q * q * q, h = pow(s, .25), slope = q * q * q / pow(s, .75);
  float t1 = atan(slope), t2 = asin(sin(t1) / 1.5);
  float k = zone * (.85 + 2. * h) * tan(t1 - t2);
  vec2 b = p + shift;
  float rim = 1. - smoothstep(glow * .15, glow * 1.15, d), sp = 1. + rim * 8.;
  vec3 c = vec3(0.), ab = vec3(0.);
  for (int i = 0; i < 9; i++) {
    float u = float(i) / 4. - 1.;
    vec3 w = max(vec3(0.), 1. - abs(vec3(u + .75, u, u - .75)) * 1.6);
    vec3 t = at(b + n * (k + u * sp));
    c += t * w; ab += dot(t, vec3(.3, .59, .11)) * w;
  }
  vec3 sum = vec3(0.);
  for (int i = 0; i < 9; i++) { float u = float(i) / 4. - 1.; sum += max(vec3(0.), 1. - abs(vec3(u + .75, u, u - .75)) * 1.6); }
  c /= sum; ab /= sum;
  c += (ab - dot(ab, vec3(1. / 3.))) * rim * 3.2;
  float l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l), c, 1.12);
  c = 1. - exp(-1.22 * max(c, 0.));
  vec3 tint = mix(vec3(.008, .172, .172), vec3(.063, .745, .627), clamp((v.x * .7 - v.y * .6) + .4, 0., 1.));
  c = mix(c, tint, .07);
  vec2 e = min(p, size - p);
  float m = min(e.x, e.y);
  if (cut > 0.) m = min(m, (size.x - p.x + size.y - p.y) * .7071 - cut * .5142);
  m = max(m, 0.) / glow;
  c = mix(c, vec3(.078, .847, .776), .19 * exp(-m * m * 3. - m * 1.2));
  o = vec4(c, 1.);
}`;

let gl = null, prog, loc, view, ready;
const context = () => (ready ??= init());
async function init() {
  view = document.createElement('canvas');
  const g = view.getContext('webgl2', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!g) return null;
  const info = g.getExtension('WEBGL_debug_renderer_info');
  if (/swiftshader|llvmpipe|software|basic render/i.test(g.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : g.RENDERER))) { g.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  prog = g.createProgram();
  for (const [type, text] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const s = g.createShader(type); g.shaderSource(s, text); g.compileShader(s); g.attachShader(prog, s); }
  g.linkProgram(prog);
  const par = g.getExtension('KHR_parallel_shader_compile');
  while (par && !g.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) return null;
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const a = g.getAttribLocation(prog, 'a');
  g.enableVertexAttribArray(a);
  g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  loc = Object.fromEntries(['size', 'shift', 'pad', 'cut', 'zone', 'glow'].map((n) => [n, g.getUniformLocation(prog, n)]));
  view.addEventListener('webglcontextlost', () => { gl = null; document.querySelectorAll('.gcard').forEach((c) => { c.classList.remove('is-live'); c.classList.add('no-live'); }); });
  return (gl = g);
}

function shade(el) {
  const css = el && getComputedStyle(el).backgroundImage;
  if (!css?.startsWith('linear-gradient')) return null;
  const parts = [...css.matchAll(/(rgba?\([^)]*\))\s*([\d.]+%)?/g)];
  return { down: /180deg|^linear-gradient\(rgb/.test(css), stops: parts.map((m, i) => [m[2] ? parseFloat(m[2]) / 100 : i / (parts.length - 1), m[1]]) };
}

const PAD = 56;
export async function glass(block, { box, src, fx, mask = () => null }) {
  const cards = [...block.querySelectorAll('.gcard')];
  const g = await context();
  if (!g) { cards.forEach((c) => c.classList.add('no-live')); return null; }
  const base = getComputedStyle(block).backgroundColor;
  const panes = cards.map((card) => {
    const out = document.createElement('canvas'), back = document.createElement('canvas');
    card.querySelector('.gcard-bg').append(out);
    const tex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    return { card, out, back, tex, oc: out.getContext('2d'), bc: back.getContext('2d'), tx: 0, ty: 0, cx: 0, cy: 0, w: 0, h: 0 };
  });
  let W = 1, H = 1, k = 1, dark = null;

  const measure = () => {
    W = box.clientWidth; H = box.clientHeight;
    k = Math.min(devicePixelRatio || 1, 1.5);
    dark = shade(block.querySelector('.ghero-shade'));
    for (const p of panes) {
      p.w = p.card.offsetWidth; p.h = p.card.offsetHeight;
      p.x = p.y = 0;
      for (let n = p.card; n && n !== box; n = n.offsetParent) { p.x += n.offsetLeft; p.y += n.offsetTop; }
      p.cut = parseFloat(getComputedStyle(p.card).getPropertyValue('--c')) * (p.card.classList.contains('gcard-campaign') ? 1 : 0) || 0;
      p.out.width = Math.round(p.w * k); p.out.height = Math.round(p.h * k);
      p.back.width = Math.round((p.w + 2 * PAD) * k); p.back.height = Math.round((p.h + 2 * PAD) * k);
    }
  };

  const compose = (p) => {
    const c = p.bc, nw = src.naturalWidth, nh = src.naturalHeight, s = Math.max(W / nw, H / nh);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, p.back.width, p.back.height);
    c.setTransform(k, 0, 0, k, (PAD - p.x) * k, (PAD - p.y) * k);
    c.drawImage(src, (W - nw * s) / 2, (H - nh * s) / 2, nw * s, nh * s);
    if (fx) { c.globalCompositeOperation = 'screen'; c.drawImage(fx, 0, 0, W, H); }
    const f = mask();
    if (f !== null) {
      const m = c.createLinearGradient(f + 1.5 * W, 0, f + 1.9 * W, 0);
      m.addColorStop(0, '#000'); m.addColorStop(1, 'transparent');
      c.globalCompositeOperation = 'destination-in';
      c.fillStyle = m; c.fillRect(-PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
    }
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = base; c.fillRect(-PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
    if (dark) {
      const m = dark.down ? c.createLinearGradient(0, 0, 0, H) : c.createLinearGradient(0, 0, W, 0);
      dark.stops.forEach(([at, col]) => m.addColorStop(at, col));
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = m; c.fillRect(-PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
    }
    g.bindTexture(g.TEXTURE_2D, p.tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, p.back);
    g.generateMipmap(g.TEXTURE_2D);
  };

  const render = (p) => {
    const w = p.out.width, h = p.out.height;
    if (!w || !h || !gl) return;
    if (view.width < w || view.height < h) { view.width = Math.max(view.width, w); view.height = Math.max(view.height, h); }
    g.viewport(0, view.height - h, w, h);
    g.bindTexture(g.TEXTURE_2D, p.tex);
    g.uniform2f(loc.size, p.w, p.h);
    g.uniform2f(loc.shift, p.tx + p.cx * 12, p.ty + p.cy * 10);
    g.uniform1f(loc.pad, PAD);
    g.uniform1f(loc.cut, p.cut);
    g.uniform1f(loc.zone, Math.min(118, Math.min(p.w, p.h) * 0.31));
    g.uniform1f(loc.glow, p.w > 400 ? 28 : 18);
    g.drawArrays(g.TRIANGLES, 0, 3);
    p.oc.drawImage(view, 0, 0, w, h, 0, 0, w, h);
  };

  const draw = () => { if (gl) for (const p of panes) { compose(p); render(p); } };
  const move = (card, cx, cy, ty) => {
    const p = panes.find((q) => q.card === card);
    if (!p) return;
    p.cx = cx; p.cy = cy; p.tx = cx * 10; p.ty = ty;
    render(p);
  };
  measure(); draw();
  cards.forEach((c) => c.classList.add('is-live'));
  const ro = new ResizeObserver(() => { measure(); draw(); });
  ro.observe(box);
  cards.forEach((c) => ro.observe(c));
  return { draw, move };
}
