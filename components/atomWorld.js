// عالم الذرات: عرض تقدّم بـWebGL خام من غير أي مكتبة خارجية.
// نسخة بريميوم: الكاميرا بتدخل جوه العالم، لف/تقريب/تحريك حر، والكلمة بتطلع بأنيميشن ناعم عند الإشارة أو اللمس.
import { h } from '../js/dom.js';
import { arNum } from '../js/utils.js';

const MAX_ATOMS = 600;
const LEARNED0 = [0.55, 0.82, 1.0];   // أزرق فاتح
const LEARNING0 = [1.0, 0.78, 0.36];  // ذهبي دافي
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const VS_POINT = `attribute vec3 aPos; attribute vec3 aColor; attribute float aSize;
uniform mat4 uMVP; uniform float uScale; uniform float uSizeMul; varying vec3 vColor; varying float vFade;
void main(){
  vec4 p = uMVP * vec4(aPos, 1.0);
  gl_Position = p;
  gl_PointSize = aSize * uSizeMul * uScale * (10.5 / max(0.6, p.w));
  vColor = aColor;
  vFade = clamp(1.5 - p.w * 0.055, 0.3, 1.0);
}`;
const FS_POINT = `precision mediump float; varying vec3 vColor; varying float vFade; uniform float uAlpha; uniform float uHalo;
void main(){
  vec2 d = (gl_PointCoord - vec2(0.5)) * 2.0; float r2 = dot(d, d); if (r2 > 1.0) discard;
  if (uHalo > 0.5) { gl_FragColor = vec4(vColor, smoothstep(1.0, 0.0, sqrt(r2)) * uAlpha * vFade); return; }
  float z = sqrt(1.0 - r2); vec3 n = vec3(d.x, -d.y, z);
  vec3 l = normalize(vec3(-0.45, 0.55, 0.7));
  float diff = max(dot(n, l), 0.0);
  vec3 hv = normalize(l + vec3(0.0, 0.0, 1.0)); float spec = pow(max(dot(n, hv), 0.0), 38.0);
  float rim = pow(1.0 - z, 2.4);
  vec3 col = vColor * (0.34 + 0.78 * diff) + vec3(1.0) * spec * 0.75 + mix(vColor, vec3(1.0), 0.35) * rim * 0.55;
  gl_FragColor = vec4(col, smoothstep(1.0, 0.9, sqrt(r2)) * uAlpha * vFade);
}`;
const VS_LINE = `attribute vec3 aPos; uniform mat4 uMVP; void main(){ gl_Position = uMVP * vec4(aPos, 1.0); }`;
const FS_LINE = `precision mediump float; uniform vec3 uColor; uniform float uAlpha; void main(){ gl_FragColor = vec4(uColor, uAlpha); }`;

function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram(); gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  return p;
}
// مصفوفات 4×4 بسيطة: منظور + دوران + إبعاد
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; }
  return o;
};
const perspective = (fovy, aspect, near, far) => {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
};
const rotY = (t) => { const c = Math.cos(t), s = Math.sin(t); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
const rotX = (t) => { const c = Math.cos(t), s = Math.sin(t); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
const translate = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);

// يبني الذرات (من غير أماكن). الأماكن بتتحسب في layout حسب شكل العالم.
function build(groups) {
  const total = groups.reduce((a, g) => a + g.terms.length, 0);
  const keep = total > MAX_ATOMS ? MAX_ATOMS / total : 1;
  const atoms = []; const sizes = [];
  groups.forEach((g, gi) => {
    const take = Math.max(1, Math.round(g.terms.length * keep)); sizes.push(take);
    for (let i = 0; i < take; i++) {
      const t = g.terms[i];
      atoms.push({ term: t.term, learned: !!t.learned, gi, k: i, m: take, base: [0, 0, 0], phase: Math.random() * Math.PI * 2, amp: 0.05 + Math.random() * 0.05, rnd: [Math.random(), Math.random(), Math.random()] });
    }
  });
  return { atoms, groupCount: Math.max(1, groups.length), shown: atoms.length, total };
}
const rotAxis = (v, ax, ang) => { const c = Math.cos(ang), s2 = Math.sin(ang), d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2]; const cr = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]];
  return [v[0] * c + cr[0] * s2 + ax[0] * d * (1 - c), v[1] * c + cr[1] * s2 + ax[1] * d * (1 - c), v[2] * c + cr[2] * s2 + ax[2] * d * (1 - c)]; };
const groupCenter = (gi, n, R) => { if (n === 1) return [0, 0, 0]; const phi = Math.acos(1 - (2 * (gi + 0.5)) / n), th = Math.PI * (1 + Math.sqrt(5)) * gi; return [Math.sin(phi) * Math.cos(th) * R, Math.cos(phi) * R, Math.sin(phi) * Math.sin(th) * R]; };

// أشكال العالم: كل شكل بيحط الذرات والخيوط والنجوم الزينة بطريقته.
export const SHAPES = [
  { id: 'cluster', name: 'عناقيد' }, { id: 'galaxy', name: 'مجرة' }, { id: 'atom', name: 'ذرة حقيقية' }, { id: 'neural', name: 'شبكة عصبية' }];
export const PALETTES = [
  { id: 'classic', name: 'كلاسيك', learned: [0.55, 0.82, 1.0], learning: [1.0, 0.78, 0.36], link: [0.42, 0.55, 0.82], b1: 'rgba(64,128,232,.30)', b2: 'rgba(132,96,236,.20)' },
  { id: 'nebula', name: 'سديم', learned: [0.96, 0.62, 1.0], learning: [0.45, 0.92, 1.0], link: [0.7, 0.45, 0.9], b1: 'rgba(200,70,220,.28)', b2: 'rgba(60,90,240,.22)' },
  { id: 'emerald', name: 'زمرد', learned: [0.42, 1.0, 0.68], learning: [0.96, 0.95, 0.55], link: [0.35, 0.78, 0.6], b1: 'rgba(30,190,130,.26)', b2: 'rgba(20,110,150,.22)' },
  { id: 'ember', name: 'جمر', learned: [1.0, 0.6, 0.4], learning: [1.0, 0.9, 0.5], link: [0.85, 0.5, 0.35], b1: 'rgba(240,90,50,.26)', b2: 'rgba(160,40,90,.22)' },
  { id: 'ice', name: 'ثلج', learned: [0.96, 0.98, 1.0], learning: [0.58, 0.68, 0.84], link: [0.6, 0.7, 0.85], b1: 'rgba(140,170,210,.24)', b2: 'rgba(90,110,150,.18)' }];
const hexToRgb = (hx) => { const m = /^#?([0-9a-f]{6})$/i.exec(hx || ''); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const rgbToHex = (c) => '#' + c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

// يرجّع { links:[[A,B]...] (A/B رقم ذرة أو إحداثي), decor:[{pos,color,size}], rings:[[pts...]] , orbit:bool }
function layout(shape, atoms, n) {
  const links = []; const decor = []; const rings = []; let orbit = false;
  const centers = Array.from({ length: n }, (_, gi) => groupCenter(gi, n, shape === 'atom' ? 2.3 : 1.95));
  if (shape === 'galaxy') {
    atoms.forEach((a) => { const arm = (a.gi / n) * Math.PI * 2; const t = (a.k + 1) / (a.m + 1); const R = 0.55 + t * 3.1 + (a.rnd[0] - 0.5) * 0.35; const th = arm + R * 0.8 + (a.rnd[1] - 0.5) * 0.5;
      a.base = [Math.cos(th) * R, (a.rnd[2] - 0.5) * 0.34 * (1 - R / 4.2), Math.sin(th) * R]; });
    for (let i = 0; i < 260; i++) { const r = 4.2 + Math.random() * 5, u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1); decor.push({ pos: [r * Math.sin(v) * Math.cos(u), r * Math.cos(v), r * Math.sin(v) * Math.sin(u)], color: [0.85, 0.9, 1], size: 1.6 + Math.random() * 1.8, a: 0.55 }); }
    decor.push({ pos: [0, 0, 0], color: [1, 0.86, 0.6], size: 30, a: 0.85 });
  } else if (shape === 'atom') {
    orbit = true;
    atoms.forEach((a) => { const o = a.k % 3; const tilt = [[1, 0, 0], [0.5, 0, 0.87], [0.5, 0, -0.87]][o]; a.orb = { c: centers[a.gi], r: 0.5 + o * 0.2 + (n === 1 ? 0.55 : 0), ang: a.rnd[0] * 6.283, sp: (0.55 - o * 0.12) * (a.rnd[1] > 0.5 ? 1 : -1), tilt, o }; });
    centers.forEach((c, gi) => { decor.push({ pos: c, color: [1, 0.82, 0.55], size: n === 1 ? 26 : 20, a: 0.95 });
      for (let o = 0; o < 3; o++) { const tilt = [[1, 0, 0], [0.5, 0, 0.87], [0.5, 0, -0.87]][o]; const r = 0.5 + o * 0.2 + (n === 1 ? 0.55 : 0); const pts = [];
        for (let k = 0; k <= 48; k++) { const q = rotAxis([r * Math.cos(k / 48 * 6.283), 0, r * Math.sin(k / 48 * 6.283)], tilt, 0.9 + o * 0.5); pts.push([c[0] + q[0], c[1] + q[1], c[2] + q[2]]); } rings.push(pts); } });
    for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) links.push([centers[i], centers[j]]);
  } else if (shape === 'neural') {
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = 0.4 + a.rnd[2] * 0.85; a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r]; });
    const seen = new Set(); const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    for (let i = 0; i < atoms.length; i++) { const near = []; for (let j = 0; j < atoms.length; j++) if (j !== i) { near.push([d2(atoms[i].base, atoms[j].base), j]); if (near.length > 40) { near.sort((x, y) => x[0] - y[0]); near.length = 3; } }
      near.sort((x, y) => x[0] - y[0]); for (const [, j] of near.slice(0, 3)) { const key = i < j ? i + '-' + j : j + '-' + i; if (!seen.has(key)) { seen.add(key); links.push([i, j]); } } }
  } else {
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = 0.3 + a.rnd[2] * 0.42; a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r]; });
    for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) links.push([centers[i], centers[j]]);
  }
  return { links, decor, rings, orbit };
}

// سطر التعريف الإنجليزي: نعرضه بس لو تعريف حقيقي، مش حشو.
const realDef = (d) => typeof d === 'string' && d.trim().length > 8 && !/^no dictionary entry was found/i.test(d.trim());
const SHAPE_DIST = { cluster: 6.2, galaxy: 9.5, atom: 8, neural: 7.5 };
const HOME = { yaw: 0, pitch: 0.18, dist: 7.2, panX: 0, panY: 0 };

export function atomWorld(host, groups, { onPick, height = 420 } = {}) {
  const wrap = h('div', { class: 'atom-wrap is-entering', role: 'img', 'aria-label': 'عالم الذرات: كل قايمة مجموعة ذرات' });
  const canvas = h('canvas', { class: 'atom-canvas', width: 720, height: height * 2 });
  wrap.append(canvas);
  const { atoms, groupCount, shown, total } = build(groups);
  const label = h('div', { class: 'atom-label' },
    h('span', { class: 'atom-label-word' }, ''),
    h('span', { class: 'atom-label-hint' }, 'دوس يفتح التفسير'));
  const reset = h('button', { class: 'atom-reset', type: 'button', 'aria-label': 'رجّع الكاميرا' }, 'رجّع الكاميرا');
  const hint = h('div', { class: 'atom-hint' }, 'اسحب للف · اعصر بإصبعين للتقريب · اسحب بإصبعين للتحريك');
  const enterBtn = h('button', { class: 'atom-enter', type: 'button' }, [h('span', { class: 'atom-enter-ring', 'aria-hidden': 'true' }), 'ادخل العالم']);
  const exitBtn = h('button', { class: 'atom-exit', type: 'button', 'aria-label': 'اطلع من العالم' }, 'خروج');
  const sWord = h('button', { class: 'atom-sheet-word', type: 'button', title: 'دوس تسمعها' }, '');
  const sPos = h('span', { class: 'atom-sheet-pos' }, ''); const sAr = h('p', { class: 'atom-sheet-ar' }, ''); const sDef = h('p', { class: 'atom-sheet-def' }, '');
  const sRead = h('button', { class: 'atom-sheet-btn', type: 'button' }, 'اقرأها 🔊'); const sOpen = h('button', { class: 'atom-sheet-btn ghost', type: 'button' }, 'افتح في الرئيسية');
  const sClose = h('button', { class: 'atom-sheet-x', type: 'button', 'aria-label': 'اقفل' }, '×');
  const sheet = h('div', { class: 'atom-sheet', role: 'dialog', 'aria-label': 'تفسير الكلمة' }, h('div', { class: 'atom-sheet-grip' }), h('div', { class: 'atom-sheet-head' }, sWord, sClose), sPos, sAr, sDef, h('div', { class: 'atom-sheet-acts' }, sRead, sOpen));
  const themeBtn = h('button', { class: 'atom-themebtn', type: 'button', 'aria-label': 'ثيمات العالم' }, '✦ الثيمات');
  const shapeRow = h('div', { class: 'atom-chips', role: 'radiogroup', 'aria-label': 'شكل العالم' });
  const palRow = h('div', { class: 'atom-chips', role: 'radiogroup', 'aria-label': 'الألوان' });
  const hueIn = h('input', { class: 'atom-hue', type: 'range', min: '0', max: '359', value: '0', 'aria-label': 'درجة اللون' });
  const themes = h('div', { class: 'atom-themes', role: 'dialog', 'aria-label': 'ثيمات العالم الذري' },
    h('div', { class: 'atom-sheet-grip' }), h('p', { class: 'atom-theme-t' }, 'شكل العالم'), shapeRow, h('p', { class: 'atom-theme-t' }, 'الألوان'), palRow,
    h('label', { class: 'atom-hue-l' }, h('span', {}, 'عدّل درجة اللون'), hueIn));
  wrap.append(label, reset, hint, enterBtn, exitBtn, themeBtn, themes, sheet);
  wrap.append(h('div', { class: 'atom-legend' },
    h('span', {}, h('i', { class: 'dot learned' }), ' متعلمة ', arNum(groups.reduce((a, g) => a + g.terms.filter((t) => t.learned).length, 0))),
    h('span', {}, h('i', { class: 'dot learning' }), ' بتتعلمها ', arNum(groups.reduce((a, g) => a + g.terms.filter((t) => !t.learned).length, 0))),
    shown < total ? h('span', { class: 'atom-count' }, `بنعرض ${arNum(shown)} من ${arNum(total)} ذرة`) : null));
  if (!atoms.length) { wrap.classList.remove('is-entering'); wrap.append(h('p', { class: 'muted' }, 'لسه مفيش كلمات في قوايمك. ضيف كلمات الأول وهتشوف عالمها هنا.')); return wrap; }

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) || canvas.getContext('experimental-webgl');
  if (!gl) { wrap.classList.remove('is-entering'); wrap.append(h('p', { class: 'muted' }, 'المتصفح ده مش بيدعم WebGL، فمش هنقدر نعرض عالم الذرات. الأرقام تحت شغالة عادي.')); return wrap; }

  const progP = program(gl, VS_POINT, FS_POINT), progL = program(gl, VS_LINE, FS_LINE);
  const aPosP = gl.getAttribLocation(progP, 'aPos'), aColP = gl.getAttribLocation(progP, 'aColor'), aSizeP = gl.getAttribLocation(progP, 'aSize');
  const uMVPP = gl.getUniformLocation(progP, 'uMVP'), uScaleP = gl.getUniformLocation(progP, 'uScale');
  const uSizeMulP = gl.getUniformLocation(progP, 'uSizeMul'), uAlphaP = gl.getUniformLocation(progP, 'uAlpha'), uHaloP = gl.getUniformLocation(progP, 'uHalo');
  const aPosL = gl.getAttribLocation(progL, 'aPos'), uMVPL = gl.getUniformLocation(progL, 'uMVP'), uColorL = gl.getUniformLocation(progL, 'uColor'), uAlphaL = gl.getUniformLocation(progL, 'uAlpha');

  const posBuf = gl.createBuffer(), colBuf = gl.createBuffer(), sizeBuf = gl.createBuffer(), lineBuf = gl.createBuffer();
  const N = atoms.length, CAP = N + 340;
  const positions = new Float32Array(CAP * 3), colors = new Float32Array(CAP * 3), sizes = new Float32Array(CAP);
  const baseSize = atoms.map((a) => (a.learned ? 11 : 10));
  const screen = new Float32Array(N * 2);
  let linePts = new Float32Array(6);
  // الثيم الحالي: شكل + لوحة ألوان + تدرّج لون
  let pal = PALETTES[0], hue = 0, shapeId = 'cluster', lay = { links: [], decor: [], rings: [], orbit: false }, extraN = 0, pulses = [];
  let morphAt = -1, fromPos = null; const fromExtra = 0;
  let palC = { learned: LEARNED0, learning: LEARNING0, link: [0.42, 0.55, 0.82] };
  const hueShift = (c, deg) => { if (!deg) return c; const [r, g, b] = c; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let H = 0;
    if (d) { if (mx === r) H = ((g - b) / d) % 6; else if (mx === g) H = (b - r) / d + 2; else H = (r - g) / d + 4; } H = (H * 60 + deg + 360) % 360;
    const L = (mx + mn) / 2, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0; const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((H / 60) % 2) - 1)), m = L - C / 2;
    const [r1, g1, b1] = H < 60 ? [C, X, 0] : H < 120 ? [X, C, 0] : H < 180 ? [0, C, X] : H < 240 ? [0, X, C] : H < 300 ? [X, 0, C] : [C, 0, X]; return [r1 + m, g1 + m, b1 + m]; };
  function paintColors() {
    palC = { learned: hueShift(pal.learned, hue), learning: hueShift(pal.learning, hue), link: hueShift(pal.link, hue) };
    atoms.forEach((a, i) => { colors.set(a.learned ? palC.learned : palC.learning, i * 3); sizes[i] = baseSize[i]; });
    const rgb = (c, f) => c.map((x) => Math.round(clamp(x * f, 0, 1) * 255)).join(' ');
    wrap.style.setProperty('--ab1', rgb(palC.link, 0.78)); wrap.style.setProperty('--ab2', rgb(palC.learned, 0.7));
    decorColors();
  }
  function decorColors() { lay.decor.forEach((d, j) => { const dc = d.warm ? palC.learning : d.color; colors.set(dc, (N + j) * 3); });
    pulses.forEach((p, j) => colors.set([Math.min(1, palC.link[0] + 0.5), Math.min(1, palC.link[1] + 0.4), Math.min(1, palC.link[2] + 0.3)], (N + lay.decor.length + j) * 3)); }
  function applyShape(id, instant) {
    if (!instant) { fromPos = positions.slice(0, N * 3); morphAt = performance.now(); } else { fromPos = null; morphAt = -1; }
    shapeId = id; wrap.dataset.shape = id; if (immersive && !instant) tgt.dist = SHAPE_DIST[id] || 6.2;
    lay = layout(id, atoms, groupCount);
    pulses = id === 'neural' ? Array.from({ length: Math.min(44, lay.links.length) }, (_, j) => ({ l: (j * 7919) % lay.links.length, t: Math.random(), sp: 0.25 + Math.random() * 0.35 })) : [];
    extraN = lay.decor.length + pulses.length;
    lay.decor.forEach((d, j) => { positions.set(d.pos, (N + j) * 3); sizes[N + j] = d.size; });
    paintColors();
    const segs = lay.rings.reduce((a, r) => a + (r.length - 1), 0);
    linePts = new Float32Array((lay.links.length + segs) * 6);
  }

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, t0 = performance.now(), last = t0, running = false, visible = true, fpsFrames = 0, fpsAt = performance.now();
  let immersive = false, mvp = null, proj = null, cssW = 320, rect = null, hoverIdx = -1, labelOn = false, tapTimer = 0, idleUntil = 0;

  const shapeBtns = SHAPES.map((sh) => { const b = h('button', { class: 'atom-chip', type: 'button', role: 'radio', 'data-id': sh.id }, sh.name); b.addEventListener('click', () => { applyShape(sh.id); mark(); save(); }); shapeRow.append(b); return b; });
  const palBtns = PALETTES.map((pp) => { const sw = pp.learned.concat(pp.learning); const b = h('button', { class: 'atom-chip pal', type: 'button', role: 'radio', 'data-id': pp.id }, h('i', { class: 'sw', style: `background:linear-gradient(135deg,${rgbToHex(pp.learned)},${rgbToHex(pp.learning)})` }), pp.name);
    b.addEventListener('click', () => { pal = pp; paintColors(); mark(); save(); }); palRow.append(b); return b; });
  hueIn.addEventListener('input', () => { hue = +hueIn.value; paintColors(); save(); });
  function mark() { shapeBtns.forEach((b) => { const on = b.dataset.id === shapeId; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); palBtns.forEach((b) => { const on = b.dataset.id === pal.id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
  let saveT = 0; function save() { clearTimeout(saveT); saveT = setTimeout(() => import('../js/store.js').then((m) => m.kvSet('atomTheme', { shape: shapeId, pal: pal.id, hue })).catch(() => {}), 350); }
  themeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeSheet(); const on = themes.classList.toggle('on'); tgt.panY = on ? 1.5 : 0; tgt.panX = 0; });
  ['pointerdown', 'pointerup', 'wheel'].forEach((n) => themes.addEventListener(n, (e) => e.stopPropagation()));
  applyShape('cluster', true); mark();
  import('../js/store.js').then((m) => m.kvGet('atomTheme')).then((v) => { if (!v) return; pal = PALETTES.find((x) => x.id === v.pal) || pal; hue = +v.hue || 0; hueIn.value = String(hue); applyShape(SHAPES.some((x) => x.id === v.shape) ? v.shape : 'cluster', true); mark(); }).catch(() => {});

  const cam = { ...HOME };
  const tgt = { ...HOME };
  if (!reduce) { cam.dist = 17; } // الكاميرا بتبدأ بعيد وبعدين تدخل جوه العالم


  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth || 320, hgt = immersive ? (wrap.clientHeight || height) : height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = hgt + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
    proj = perspective(Math.PI / 4, w / hgt, 0.1, 100);
    cssW = w;
    rect = canvas.getBoundingClientRect();
    if (rect.width) cssW = rect.width;
  }

  function project(x, y, z) {
    const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
    const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
    const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    if (cw <= 0.05) return null;
    return [(cx / cw * 0.5 + 0.5) * canvas.width, (1 - (cy / cw * 0.5 + 0.5)) * canvas.height];
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    const t = reduce ? 0 : (now - t0) / 1000;
    const k = 1 - Math.exp(-dt * 13);
    rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && Math.abs(rect.width - (canvas.width / Math.min(2, window.devicePixelRatio || 1))) > 1) resize(); // تنعيم مستقل عن سرعة الفريمات

    if (!reduce && now > idleUntil && hoverIdx < 0 && pointers.size === 0) tgt.yaw += dt * 0.075;
    cam.yaw += (tgt.yaw - cam.yaw) * k;
    cam.pitch += (tgt.pitch - cam.pitch) * k;
    cam.dist += (tgt.dist - cam.dist) * k;
    cam.panX += (tgt.panX - cam.panX) * k;
    cam.panY += (tgt.panY - cam.panY) * k;

    const mp = morphAt < 0 ? 1 : clamp((now - morphAt) / 1000, 0, 1), me = mp * mp * (3 - 2 * mp);
    if (mp >= 1) { morphAt = -1; fromPos = null; }
    for (let i = 0; i < N; i++) {
      const a = atoms[i]; let x, y, z;
      if (lay.orbit && a.orb) { const o = a.orb, q = rotAxis([o.r * Math.cos(o.ang + o.sp * t), 0, o.r * Math.sin(o.ang + o.sp * t)], o.tilt, 0.9 + o.o * 0.5); x = o.c[0] + q[0]; y = o.c[1] + q[1]; z = o.c[2] + q[2]; }
      else { x = a.base[0] + (reduce ? 0 : Math.sin(t * 0.35 + a.phase) * a.amp); y = a.base[1] + (reduce ? 0 : Math.cos(t * 0.28 + a.phase) * a.amp); z = a.base[2] + (reduce ? 0 : Math.sin(t * 0.31 + a.phase * 1.3) * a.amp); }
      if (fromPos) { x = fromPos[i * 3] + (x - fromPos[i * 3]) * me; y = fromPos[i * 3 + 1] + (y - fromPos[i * 3 + 1]) * me; z = fromPos[i * 3 + 2] + (z - fromPos[i * 3 + 2]) * me; }
      positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
    }
    for (let j = 0; j < lay.decor.length; j++) sizes[N + j] = lay.decor[j].size * me;
    for (let j = 0; j < pulses.length; j++) { const p = pulses[j]; p.t = (p.t + dt * p.sp * (reduce ? 0 : 1)) % 1; const [A, B] = lay.links[p.l]; const pa = typeof A === 'number' ? positions.subarray(A * 3, A * 3 + 3) : A, pb = typeof B === 'number' ? positions.subarray(B * 3, B * 3 + 3) : B;
      const k3 = (N + lay.decor.length + j) * 3; positions[k3] = pa[0] + (pb[0] - pa[0]) * p.t; positions[k3 + 1] = pa[1] + (pb[1] - pa[1]) * p.t; positions[k3 + 2] = pa[2] + (pb[2] - pa[2]) * p.t; sizes[N + lay.decor.length + j] = 7 * Math.sin(p.t * Math.PI) * me; }
    { let o = 0; const put = (P) => { linePts[o++] = P[0]; linePts[o++] = P[1]; linePts[o++] = P[2]; };
      for (const [A, B] of lay.links) { put(typeof A === 'number' ? positions.subarray(A * 3, A * 3 + 3) : A); put(typeof B === 'number' ? positions.subarray(B * 3, B * 3 + 3) : B); }
      for (const r of lay.rings) for (let q = 0; q < r.length - 1; q++) { put(r[q]); put(r[q + 1]); } }
    const view = mul(translate(cam.panX, cam.panY, -cam.dist), mul(rotX(cam.pitch), rotY(cam.yaw)));
    mvp = mul(proj, view);

    for (let i = 0; i < N; i++) {
      const s = project(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      screen[i * 2] = s ? s[0] : -9999; screen[i * 2 + 1] = s ? s[1] : -9999;
    }

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

    // خيوط رقيقة بين المجموعات
    gl.useProgram(progL); gl.uniformMatrix4fv(uMVPL, false, mvp); gl.uniform3fv(uColorL, palC.link); gl.uniform1f(uAlphaL, shapeId === 'neural' ? 0.95 * me + 0.05 : shapeId === 'atom' ? 0.9 : 0.2);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, linePts, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPosL); gl.vertexAttribPointer(aPosL, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.LINES, 0, linePts.length / 3);

    gl.useProgram(progP); gl.uniformMatrix4fv(uMVPP, false, mvp); gl.uniform1f(uScaleP, Math.min(2, window.devicePixelRatio || 1));
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPosP); gl.vertexAttribPointer(aPosP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf); gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aColP); gl.vertexAttribPointer(aColP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuf); gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aSizeP); gl.vertexAttribPointer(aSizeP, 1, gl.FLOAT, false, 0, 0);

    // هالة ناعمة حوالين كل ذرة (additive) بعدين النواة
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    gl.uniform1f(uHaloP, 1.0); gl.uniform1f(uSizeMulP, 3.2); gl.uniform1f(uAlphaP, 0.26);
    gl.drawArrays(gl.POINTS, 0, N + extraN);
    gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(uHaloP, 0.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 1.0);
    gl.drawArrays(gl.POINTS, 0, N + extraN);

    // الكلمة اللي بتظهر عند الإشارة بتتحرك مع الذرة
    if (hoverIdx >= 0 && labelOn && rect) {
      const sx = screen[hoverIdx * 2], sy = screen[hoverIdx * 2 + 1];
      const k2 = canvas.width / (cssW || 1);
      if (sx < -9000) hideLabel();
      else { label.style.left = sx / k2 + 'px'; label.style.top = sy / k2 + 'px'; }
    }

    fpsFrames++; if (now - fpsAt > 1000) { window.__atomFps = Math.round((fpsFrames * 1000) / (now - fpsAt)); fpsFrames = 0; fpsAt = now; }
    if (window.__atomDebug && rect) { const kk = canvas.width / (cssW || 1); window.__atomScreenPx = Array.from({ length: atoms.length }, (_, i) => [screen[i * 2] / kk, screen[i * 2 + 1] / kk, atoms[i].term]); }
    window.__atomState = { shape: shapeId, pal: pal.id, hue, dist: +cam.dist.toFixed(2), yaw: +cam.yaw.toFixed(3), pitch: +cam.pitch.toFixed(3), hover: hoverIdx, label: labelOn, atoms: atoms.length };
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  function setHover(i) {
    if (i === hoverIdx) return;
    if (hoverIdx >= 0) { sizes[hoverIdx] = baseSize[hoverIdx]; colors.set(atoms[hoverIdx].learned ? palC.learned : palC.learning, hoverIdx * 3); }
    hoverIdx = i;
    if (i >= 0) {
      sizes[i] = baseSize[i] + 4;
      const c = atoms[i].learned ? [0.78, 0.92, 1.0] : [1.0, 0.92, 0.66];
      colors.set(c, i * 3);
      label.querySelector('.atom-label-word').textContent = atoms[i].term;
      label.classList.add('on'); labelOn = true;
      { const k2 = canvas.width / (cssW || 1); label.style.left = screen[i * 2] / k2 + 'px'; label.style.top = screen[i * 2 + 1] / k2 + 'px'; }
    } else hideLabel();
  }
  function hideLabel() { label.classList.remove('on'); labelOn = false; }

  function pickAt(clientX, clientY, radius) {
    if (!rect) return -1;
    const k2 = canvas.width / (rect.width || 1);
    const px = (clientX - rect.left) * k2, py = (clientY - rect.top) * k2;
    const lim = radius * k2;
    let best = -1, bestD = lim;
    for (let i = 0; i < atoms.length; i++) {
      const sx = screen[i * 2]; if (sx < -9000) continue;
      const d = Math.hypot(sx - px, screen[i * 2 + 1] - py);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function openCard(i) { const a = atoms[i]; hideLabel(); if (onPick) onPick(a.term); else location.hash = '#/word/' + encodeURIComponent(a.term); }

  /* ---------- لمس/ماوس: لف + تقريب + تحريك ---------- */
  const pointers = new Map();
  const TY = Math.tan(Math.PI / 8);
  // تقريب حوالين النقطة اللي بتشاور عليها (مش من نص الشاشة): بنحرّك الكاميرا جنب بمقدار يخلّي النقطة تحت الإصبع ثابتة.
  function zoomAt(newDist, cx, cy) {
    const r = rect || canvas.getBoundingClientRect(); const aspect = (r.width || 1) / (r.height || 1);
    const ax = ((cx - r.left) / (r.width || 1)) * 2 - 1, ay = 1 - ((cy - r.top) / (r.height || 1)) * 2;
    const nd = clamp(newDist, 3.2, 14);
    tgt.panX = clamp(tgt.panX + ax * TY * aspect * (nd - tgt.dist), -6, 6);
    tgt.panY = clamp(tgt.panY + ay * TY * (nd - tgt.dist), -4.5, 4.5);
    tgt.dist = nd;
  }
  let mode = null, startPt = null, startCam = null, pinch = null, moved = 0;
  const nowMs = () => performance.now();
  const hintOff = () => { hint.classList.add('off'); };

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    rect = canvas.getBoundingClientRect();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0; idleUntil = nowMs() + 5000; hintOff();
    if (pointers.size === 1) {
      mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
      startPt = { x: e.clientX, y: e.clientY };
      startCam = { yaw: tgt.yaw, pitch: tgt.pitch, panX: tgt.panX, panY: tgt.panY };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, lx: (a.x + b.x) / 2, ly: (a.y + b.y) / 2, dist: tgt.dist };
      mode = 'pinch'; hideLabel();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (mode === 'orbit' && startPt && pointers.size === 1) {
      const dx = e.clientX - startPt.x, dy = e.clientY - startPt.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      tgt.yaw = startCam.yaw + dx * 0.0065;
      tgt.pitch = clamp(startCam.pitch + dy * 0.005, -1.15, 1.15);
      idleUntil = nowMs() + 5000;
    } else if (mode === 'pan' && startPt && pointers.size === 1) {
      const dx = e.clientX - startPt.x, dy = e.clientY - startPt.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      const asp0 = (rect.width || 1) / (rect.height || 1);
      tgt.panX = clamp(startCam.panX + (dx / (rect.width || 1)) * 2 * tgt.dist * TY * asp0, -6, 6);
      tgt.panY = clamp(startCam.panY - (dy / (rect.height || 1)) * 2 * tgt.dist * TY, -4.5, 4.5);
      idleUntil = nowMs() + 5000;
    } else if (mode === 'pinch' && pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      zoomAt(pinch.dist * (pinch.d / d), mx, my);
      const asp = (rect.width || 1) / (rect.height || 1);
      tgt.panX = clamp(tgt.panX + ((mx - pinch.lx) / (rect.width || 1)) * 2 * tgt.dist * TY * asp, -6, 6);
      tgt.panY = clamp(tgt.panY - ((my - pinch.ly) / (rect.height || 1)) * 2 * tgt.dist * TY, -4.5, 4.5);
      pinch.lx = mx; pinch.ly = my;
      moved = 99; idleUntil = nowMs() + 5000;
    } else if (e.pointerType === 'mouse' && e.buttons === 0) {
      setHover(pickAt(e.clientX, e.clientY, 16));
    }
  });

  function endPointer(e) {
    const wasSingle = pointers.size === 1;
    pointers.delete(e.pointerId);
    if (wasSingle && moved < 8 && mode !== 'pinch') {
      if (!immersive) { enterWorld(); }
      else {
        const i = pickAt(e.clientX, e.clientY, 30);
        if (i < 0) { setHover(-1); closeSheet(); closeThemes(); }
        else { setHover(i); openSheet(i); clearTimeout(tapTimer); tapTimer = setTimeout(() => setHover(-1), 3400); }
      }
    }
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) { mode = null; startPt = null; startCam = null; }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', (e) => { if (!pointers.size && e.pointerType === 'mouse') setHover(-1); });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); hintOff();
    rect = canvas.getBoundingClientRect(); zoomAt(tgt.dist * Math.exp(e.deltaY * 0.0011), e.clientX, e.clientY);
    idleUntil = nowMs() + 5000;
  }, { passive: false });

  label.addEventListener('click', () => { if (hoverIdx >= 0 && immersive) openSheet(hoverIdx); else if (hoverIdx >= 0) enterWorld(); });
  reset.addEventListener('click', () => { tgt.yaw = HOME.yaw; tgt.pitch = HOME.pitch; tgt.dist = HOME.dist; tgt.panX = 0; tgt.panY = 0; setHover(-1); idleUntil = nowMs() + 1500; });

  /* ---------- تاب الكلمة جوه العالم ---------- */
  let sheetTerm = '';
  const say = () => { if (sheetTerm) import('../services/speechService.js').then((m) => m.speak(sheetTerm, 'us')).catch(() => {}); };
  async function openSheet(i) {
    const t = atoms[i].term; sheetTerm = t; sWord.textContent = t; sPos.textContent = ''; sAr.textContent = ''; sDef.textContent = '';
    closeThemes(); sheet.classList.add('on');
    try {
      const { getWord } = await import('../js/store.js'); const w = await getWord(t); if (sheetTerm !== t) return;
      const m = w?.meanings?.[0];
      if (m) { sAr.textContent = m.short_ar || ''; sDef.textContent = realDef(m.def_en) ? m.def_en : ''; sPos.textContent = m.pos || ''; }
      else sDef.textContent = '';
    } catch { sDef.textContent = ''; }
  }
  function closeSheet() { sheet.classList.remove('on'); sheetTerm = ''; }
  const closeThemes = () => { if (themes.classList.contains('on')) { themes.classList.remove('on'); tgt.panY = 0; } };
  sWord.addEventListener('click', say); sRead.addEventListener('click', say); sClose.addEventListener('click', closeSheet);
  sOpen.addEventListener('click', () => { if (!sheetTerm) return; if (onPick) onPick(sheetTerm); else location.hash = '#/word/' + encodeURIComponent(sheetTerm); });
  ['pointerdown', 'pointerup', 'wheel'].forEach((n) => sheet.addEventListener(n, (e) => e.stopPropagation()));

  /* ---------- دخول وخروج العالم (كاميرا تغطس جوه) ---------- */
  function enterWorld() {
    if (immersive) return; immersive = true; hintOff(); closeSheet();
    document.body.classList.add('atom-lock'); wrap.classList.add('immersive', 'is-diving');
    resize();
    if (!reduce) { cam.dist = 15; cam.pitch = -0.55; cam.yaw -= 1.1; }
    tgt.dist = SHAPE_DIST[shapeId] || 6.2; tgt.pitch = HOME.pitch; tgt.panX = 0; tgt.panY = 0; idleUntil = nowMs() + 1200;
    setTimeout(() => wrap.classList.remove('is-diving'), reduce ? 0 : 900);
  }
  function exitWorld() {
    if (!immersive) return; closeSheet(); closeThemes(); setHover(-1);
    wrap.classList.add('is-surfacing');
    setTimeout(() => { immersive = false; document.body.classList.remove('atom-lock'); wrap.classList.remove('immersive', 'is-surfacing'); tgt.dist = HOME.dist; tgt.panX = 0; tgt.panY = 0; cam.dist = 5; resize(); }, reduce ? 0 : 320);
  }
  enterBtn.addEventListener('click', (e) => { e.stopPropagation(); enterWorld(); });
  exitBtn.addEventListener('click', (e) => { e.stopPropagation(); exitWorld(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && immersive) exitWorld(); });
  wrap.addEventListener('atom:exit', () => { if (immersive) { immersive = false; document.body.classList.remove('atom-lock'); wrap.classList.remove('immersive'); resize(); } });
  window.__atomEnter = enterWorld;

  /* ---------- دخول وخروج الكاميرا ---------- */
  function enter() {
    wrap.classList.remove('is-leaving');
    if (reduce) { wrap.classList.remove('is-entering'); cam.dist = HOME.dist; tgt.dist = HOME.dist; return; }
    cam.dist = 17; tgt.dist = HOME.dist;
    wrap.classList.add('is-entering');
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.remove('is-entering')));
    start();
  }
  function leave(done) {
    wrap.classList.add('is-leaving');
    tgt.dist = 16;
    setTimeout(() => { stop(); wrap.classList.remove('is-leaving'); if (done) done(); }, 460);
  }
  wrap.addEventListener('atom:enter', enter);
  wrap.addEventListener('atom:exit', () => leave());
  wrap.addEventListener('atom:stop', stop);

  resize();
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0.05 }); io.observe(wrap); }
  if ('ResizeObserver' in window) { try { new ResizeObserver(() => resize()).observe(wrap); } catch { /* ignore */ } }
  window.addEventListener('resize', () => { resize(); if (!running) { const was = running; running = true; frame(performance.now()); running = was; } });
  start();
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.remove('is-entering')));
  setTimeout(hintOff, 7000);
  return wrap;
}
