// عالم الذرات: عرض تقدّم بـWebGL خام من غير أي مكتبة خارجية.
// نسخة بريميوم: الكاميرا بتدخل جوه العالم، لف/تقريب/تحريك حر، والكلمة بتطلع بأنيميشن ناعم عند الإشارة أو اللمس.
import { h } from '../js/dom.js';
import { depItems, depName, depDesc, depDefault, hasDep } from './depictions.js';
import { arNum } from '../js/utils.js';
import { t as tr, num } from '../js/i18n.js';

const MAX_ATOMS = 600;
const LEARNED0 = [0.55, 0.82, 1.0];   // أزرق فاتح
const LEARNING0 = [1.0, 0.78, 0.36];  // ذهبي دافي
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const VS_POINT = `attribute vec3 aPos; attribute vec3 aColor; attribute float aSize;
uniform mat4 uMVP; uniform float uScale; uniform float uSizeMul; uniform float uFadeK; varying vec3 vColor; varying float vFade;
void main(){
  vec4 p = uMVP * vec4(aPos, 1.0);
  gl_Position = p;
  gl_PointSize = aSize * uSizeMul * uScale * (10.5 / max(0.6, p.w));
  vColor = aColor;
  vFade = clamp(1.5 - p.w * uFadeK, 0.3, 1.0);
}`;
const FS_POINT = `precision mediump float; varying vec3 vColor; varying float vFade; uniform float uAlpha; uniform float uHalo;
void main(){
  vec2 d = (gl_PointCoord - vec2(0.5)) * 2.0; float r2 = dot(d, d); if (r2 > 1.0) discard;
  if (uHalo > 1.5) { gl_FragColor = vec4(vColor, smoothstep(1.0, 0.25, sqrt(r2)) * uAlpha * vFade); return; }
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
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 1.15;
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// كل ثيم عالم كامل: خلفية، جزيئات، وهج، عمق، وحركة.
export const WORLDS = {
  cluster: { name: tr('aw.1'), dist: 6.2, pitch: 0.18, halo: [3.2, 0.26], size: [13, 12], line: 0.2, pal: { learned: [0.55, 0.82, 1.0], learning: [1.0, 0.78, 0.36], link: [0.42, 0.55, 0.82] } },
  galaxy: { name: tr('aw.2'), dist: 12.5, pitch: 0.7, halo: [4.4, 0.36], size: [19, 17], line: 0, pal: { learned: [0.3, 1.0, 0.75], learning: [1.0, 0.38, 0.72], link: [0.6, 0.5, 0.9] } },
  neural: { name: tr('aw.3'), dist: 6.8, pitch: 0.25, halo: [5.2, 0.3], size: [17, 16], line: 0.5, pal: { learned: [0.55, 0.85, 1.0], learning: [1.0, 0.52, 0.6], link: [0.66, 0.52, 0.95] } },
  atom: { name: tr('aw.4'), dist: 11.5, pitch: 1.0, halo: [3.4, 0.3], size: [14, 13], line: 0.85, pal: { learned: [0.45, 0.88, 1.0], learning: [1.0, 0.78, 0.42], link: [0.38, 0.72, 0.95] } },
  ocean: { name: tr('aw.5'), dist: 7.6, pitch: 0.06, halo: [6.4, 0.3], size: [16, 15], line: 0.45, pal: { learned: [0.42, 1.0, 0.88], learning: [0.9, 0.62, 1.0], link: [0.4, 0.85, 0.95] } },
};
export const SHAPES = Object.entries(WORLDS).map(([id, w]) => ({ id, name: w.name }));
export const PALETTES = [
  { id: 'auto', name: tr('aw.6'), auto: true, learned: [0.55, 0.82, 1.0], learning: [1.0, 0.78, 0.36], link: [0.42, 0.55, 0.82] },
  { id: 'nebula', name: tr('aw.7'), learned: [0.96, 0.62, 1.0], learning: [0.45, 0.92, 1.0], link: [0.7, 0.45, 0.9] },
  { id: 'emerald', name: tr('aw.8'), learned: [0.42, 1.0, 0.68], learning: [0.96, 0.95, 0.55], link: [0.35, 0.78, 0.6] },
  { id: 'ember', name: tr('aw.9'), learned: [1.0, 0.6, 0.4], learning: [1.0, 0.9, 0.5], link: [0.85, 0.5, 0.35] },
  { id: 'ice', name: tr('aw.10'), learned: [0.96, 0.98, 1.0], learning: [0.58, 0.68, 0.84], link: [0.6, 0.7, 0.85] }];
const rgbToHex = (c) => '#' + c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

// يرجّع: lines:[{segs:[[A,B]],a,c}], soft (هالات ناعمة), decor (نقط/نجوم), far (طبقة بعيدة للـparallax), paths (نبضات), tent, orbit
function layout(shape, atoms, n, S = 1, dep = '') {
  const L = { lines: [], soft: [], decor: [], far: [], paths: [], tent: false, orbit: false, pol: false };
  const gcnt = Array.from({ length: n }, () => 0); atoms.forEach((a) => { gcnt[a.gi] = (gcnt[a.gi] || 0) + 1; });
  const gk = (gi) => clamp(Math.cbrt((gcnt[gi] || 1) / 9), 1, 2.6); // القايمة الكبيرة تاخد مساحة أكبر
  const gkMax = Math.max(1, ...gcnt.map((_, gi) => gk(gi)));
  const RB = (shape === 'atom' ? 2.3 : shape === 'neural' ? 2.2 : 1.95) * (shape === 'galaxy' ? 1 : Math.pow(Math.max(1, S), 0.85) * (1 + (gkMax - 1) * 0.55));
  const centers = Array.from({ length: n }, (_, gi) => groupCenter(gi, n, RB));
  const farSphere = (cnt, r0, r1, col, s0, s1, soft) => { for (let i = 0; i < cnt; i++) { const r = r0 + Math.random() * (r1 - r0), u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1); const cc = col(); L.far.push({ pos: [r * Math.sin(v) * Math.cos(u), r * Math.cos(v), r * Math.sin(v) * Math.sin(u)], color: cc, size: s0 + Math.random() * (s1 - s0) }); } };

  /* ---------- التصورات: كل تصور ثيم كامل بيحط الكلمات نفسها، مش زخرفة حوالين العالم ---------- */
  const isDep = (id) => dep === id;
  // يحط الذرة في كورة حوالين مركز مجموعتها (بلا مدارات ولا إحداثيات قطبية)
  const put = (a, c, r, amp) => { a.orb = null; a.pol = null; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), rr = Math.cbrt(a.rnd[2]) * r;
    a.base = [c[0] + Math.sin(v) * Math.cos(u) * rr, c[1] + Math.cos(v) * rr, c[2] + Math.sin(v) * Math.sin(u) * rr]; a.amp = amp; };

  if (shape === 'cluster' && isDep('ring')) {
    // كل الكلمات على دايرة واحدة، مفيش مجموعة مسيطرة
    const R0 = n > 1 ? RB * 1.12 : 0;
    for (let gi = 0; gi < n; gi++) { const th = (gi / Math.max(1, n)) * 6.283 - Math.PI / 2; centers[gi] = [Math.cos(th) * R0, Math.sin(th) * R0, 0]; }
    atoms.forEach((a) => put(a, centers[a.gi], 0.3 * gk(a.gi), 0.04));
    const segs = []; for (let gi = 0; gi < n; gi++) segs.push([centers[gi], centers[(gi + 1) % n]]);
    if (n > 1) L.lines.push({ segs, a: 0.3, c: 'link' });
    if (R0 > 0) { const ring = []; for (let k = 0; k < 72; k++) { const a1 = (k / 72) * 6.283, a2 = ((k + 1) / 72) * 6.283; ring.push([[Math.cos(a1) * R0, Math.sin(a1) * R0, 0], [Math.cos(a2) * R0, Math.sin(a2) * R0, 0]]); } L.lines.push({ segs: ring, a: 0.42, c: 'light' }); }
    for (let gi = 0; gi < n; gi++) for (let k = 0; k < 3; k++) { const th = ((gi + k / 3) / Math.max(1, n)) * 6.283 - Math.PI / 2; L.decor.push({ pos: [Math.cos(th) * R0, Math.sin(th) * R0, gauss() * 0.04], color: [0.72, 0.86, 1], size: 3 }); }
    L.soft.push({ pos: [0, 0, 0], color: [0.28, 0.42, 0.85], size: 110 });
    farSphere(140, 9, 22, () => [0.62, 0.74, 1], 1.8, 4);
    return L;
  }
  if (shape === 'cluster' && isDep('mesh')) {
    // شبكة منتظمة: كل قايمة على عقدة، والخيوط بين العقد
    const side = Math.max(1, Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / side), step = side > 1 ? (RB * 1.7) / (side - 1) : 0;
    for (let gi = 0; gi < n; gi++) { const col = gi % side, row = Math.floor(gi / side); centers[gi] = [(col - (side - 1) / 2) * step, -(row - (rows - 1) / 2) * step, 0]; }
    atoms.forEach((a) => put(a, centers[a.gi], 0.26 * gk(a.gi), 0.03));
    const segs = [];
    for (let gi = 0; gi < n; gi++) { const col = gi % side; if (col + 1 < side && gi + 1 < n) segs.push([centers[gi], centers[gi + 1]]); if (gi + side < n) segs.push([centers[gi], centers[gi + side]]); }
    if (segs.length) L.lines.push({ segs, a: 0.55, c: 'light' });
    for (let gi = 0; gi < n; gi++) L.decor.push({ pos: centers[gi], color: [0.6, 0.8, 1], size: 6 });
    L.soft.push({ pos: [0, 0, 0], color: [0.25, 0.4, 0.8], size: 120 });
    farSphere(120, 9, 20, () => [0.6, 0.72, 1], 1.8, 4);
    return L;
  }
  if (shape === 'galaxy' && isDep('elliptical')) {
    // كورة نجوم قديمة مفيش فيها أذرع
    L.pol = true;
    atoms.forEach((a) => { const R = (0.9 + Math.abs(gauss()) * 1.35) * S; a.orb = null; a.base = [0, 0, 0]; a.amp = 0; a.pol = [R, Math.random() * 6.283, gauss() * 0.3 * Math.max(0.25, 1.25 - R / 5), 0.02]; });
    const NS = Math.round(5200 * Math.min(1.3, S));
    for (let i = 0; i < NS; i++) { const R = (0.35 + Math.pow(Math.random(), 0.55) * 3.6) * S; L.decor.push({ pol: [R, Math.random() * 6.283, gauss() * 0.3 * Math.max(0.2, 1.15 - R / 6), 0.02], color: Math.random() < 0.5 ? [1, 0.9, 0.75] : [0.82, 0.86, 1], size: (3 + Math.random() * 2.4) * Math.pow(S, 0.55) }); }
    L.soft.push({ pos: [0, 0, 0], color: [1, 0.84, 0.6], size: 180 });
    L.soft.push({ pos: [0, 0, 0], color: [1, 0.96, 0.88], size: 100 });
    farSphere(420, 9, 24, () => { const k = Math.random(); return k < 0.25 ? [1, 0.88, 0.7] : k < 0.6 ? [0.78, 0.86, 1] : [0.95, 0.95, 1]; }, 2, 5);
    return L;
  }
  if (shape === 'galaxy' && isDep('irregular')) {
    // تجمعات نجوم وغبار متفرقة من غير شكل ثابت
    const cc = [[-1.7, 0.45, 0.3], [1.6, -0.35, -0.5], [0.15, 0.75, 1.35]].map(([x, y, z]) => [x * S, y * S, z * S]);
    atoms.forEach((a) => { const c = cc[a.gi % 3]; const r = (0.45 + a.rnd[0] * 0.55) * S; a.orb = null; a.pol = null; a.base = [c[0] + gauss() * r, c[1] + gauss() * r * 0.85, c[2] + gauss() * r]; a.amp = 0.06; });
    for (let i = 0; i < 2600; i++) { const c = cc[i % 3]; const r = (0.3 + Math.random() * 1.3) * S; L.decor.push({ pos: [c[0] + gauss() * r, c[1] + gauss() * r * 0.8, c[2] + gauss() * r], color: Math.random() < 0.45 ? [1, 0.86, 0.7] : [0.85, 0.8, 1], size: (3 + Math.random() * 2.6) * Math.pow(S, 0.55) }); }
    cc.forEach((c) => L.soft.push({ pos: c, color: [0.9, 0.7, 0.55], size: 120 }));
    farSphere(380, 9, 24, () => [0.85, 0.9, 1], 2, 5);
    return L;
  }
  if (shape === 'atom' && (isDep('dalton') || isDep('thomson'))) {
    // دالتون: كورة مصمتة. طومسون: كورة أكبر فيها إلكترونات
    const big = isDep('thomson');
    atoms.forEach((a) => put(a, centers[a.gi], (big ? 1.05 : 0.5) * gk(a.gi), 0.02));
    centers.forEach((c, gi) => { L.soft.push({ pos: c, color: [0.6, 0.72, 1], size: big ? 60 : 46 });
      if (!big) return;
      for (let i = 0; i < 14; i++) { const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), r = Math.random() * 1.0 * gk(gi); L.decor.push({ pos: [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r], color: [1, 0.55, 0.35], size: 5 }); } });
    farSphere(140, 10, 20, () => [0.3, 0.7, 0.9], 1.5, 3.5);
    return L;
  }
  if (shape === 'atom' && isDep('rutherford')) {
    // نواة صغيرة في النص ومساحة فاضية حواليها، وجسيمات ألفا بتعدي
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (1.15 + a.rnd[2] * 1.05) * gk(a.gi); a.orb = null; a.pol = null; a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r]; a.amp = 0.06; });
    const segs = [];
    centers.forEach((c) => { for (let i = 0; i < 5; i++) L.decor.push({ pos: [c[0] + gauss() * 0.07, c[1] + gauss() * 0.07, c[2] + gauss() * 0.07], color: [1, 0.55, 0.35], size: 6 });
      for (let i = 0; i < 4; i++) { const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), d = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]; segs.push([[c[0] + d[0] * 0.6, c[1] + d[1] * 0.6, c[2] + d[2] * 0.6], [c[0] + d[0] * 2.6, c[1] + d[1] * 2.6, c[2] + d[2] * 2.6]]); }
      L.soft.push({ pos: c, color: [1, 0.6, 0.3], size: 34 }); });
    if (segs.length) L.lines.push({ segs, a: 0.22, c: 'light' });
    farSphere(160, 10, 20, () => [0.3, 0.7, 0.9], 1.5, 3.5);
    return L;
  }
  if (shape === 'atom' && isDep('quantum')) {
    // سحابة احتمالية: مفيش مدارات، الكلمات في سحابة كثافتها في النص
    atoms.forEach((a) => { const c = centers[a.gi]; a.orb = null; a.pol = null; a.base = [c[0] + gauss() * 0.8 * gk(a.gi), c[1] + gauss() * 0.8 * gk(a.gi), c[2] + gauss() * 0.8 * gk(a.gi)]; a.amp = 0.09; });
    centers.forEach((c, gi) => { L.soft.push({ pos: c, color: [0.55, 0.5, 1], size: 90 });
      for (let i = 0; i < 26; i++) L.decor.push({ pos: [c[0] + gauss() * 1.0 * gk(gi), c[1] + gauss() * 1.0 * gk(gi), c[2] + gauss() * 1.0 * gk(gi)], color: [0.7, 0.72, 1], size: 3.4 }); });
    farSphere(140, 10, 20, () => [0.35, 0.6, 0.95], 1.5, 3.5);
    return L;
  }
  if (shape === 'ocean' && isDep('current')) {
    // تيار ماشي في اتجاه واحد والكلمات متسلسلة فيه
    const lane = (gi) => (gi - (n - 1) / 2) * 0.62;
    atoms.forEach((a) => { const q = (a.k + 0.5) / Math.max(1, a.m); const y0 = lane(a.gi) * Math.pow(S, 0.3); a.orb = null; a.pol = null; a.base = [(q - 0.5) * 3.4 * Math.pow(S, 0.5), y0 + Math.sin(q * 9.42 + a.gi) * 0.16 + gauss() * 0.08, gauss() * 0.2]; a.amp = 0.05; });
    const segs = []; atoms.forEach((a, i) => { const b = atoms[i + 1]; if (b && b.gi === a.gi && b.k === a.k + 1) segs.push([a.base, b.base]); });
    if (segs.length) L.lines.push({ segs, a: 0.3, c: 'link' });
    for (let i = 0; i < 90; i++) L.decor.push({ pos: [gauss() * 1.6 * Math.pow(S, 0.5), gauss() * 1.1 * Math.pow(S, 0.3), gauss() * 0.45], color: [0.7, 0.95, 1], size: 1.6 + Math.random() * 2 });
    for (let gi = 0; gi < Math.max(1, n); gi++) L.soft.push({ pos: [0, lane(gi) * Math.pow(S, 0.3), 0], color: [0.05, 0.3, 0.32], size: 90 });
    farSphere(240, 8, 22, () => [0.55, 0.9, 0.95], 1.6, 4);
    return L;
  }
  if (shape === 'ocean' && isDep('tide')) {
    // انتفاختين: واحدة ناحية القمر وواحدة في الناحية التانية
    const R1 = 2.0 * Math.pow(S, 0.5), lobes = [[R1, 0, 0], [-R1, 0, 0]];
    atoms.forEach((a) => { const c = lobes[a.gi % 2]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (0.35 + a.rnd[2] * 1.15) * Math.pow(S, 0.5); a.orb = null; a.pol = null; a.base = [c[0] + Math.sin(v) * Math.cos(u) * r * 1.25, c[1] + Math.cos(v) * r * 0.7, c[2] + Math.sin(v) * Math.sin(u) * r * 0.9]; a.amp = 0.07; });
    lobes.forEach((c) => L.soft.push({ pos: c, color: [0.2, 0.6, 0.7], size: 130 }));
    L.soft.push({ pos: [3.6, 1.9, 0], color: [0.85, 0.9, 1], size: 60 });
    for (let i = 0; i < 40; i++) L.decor.push({ pos: [(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4], color: [0.7, 0.95, 1], size: 1.8 + Math.random() * 2 });
    farSphere(200, 8, 22, () => [0.5, 0.88, 0.95], 1.6, 4);
    return L;
  }
  if (shape === 'neural' && isDep('signal')) {
    // السيال الكهربي: الكلمات على المحور، ونبضة بتعدي عليهم
    atoms.forEach((a) => { const c = centers[a.gi]; const q = (a.k + 0.5) / Math.max(1, a.m); a.orb = null; a.pol = null; a.base = [c[0] + (q - 0.5) * 3.6 * Math.pow(S, 0.5), c[1] + gauss() * 0.12, c[2] + gauss() * 0.12]; a.amp = 0.03; });
    const segs = []; atoms.forEach((a, i) => { const b = atoms[i + 1]; if (b && b.gi === a.gi && b.k === a.k + 1) segs.push([a.base, b.base]); });
    const byGroup = {}; atoms.forEach((a, i) => { (byGroup[a.gi] = byGroup[a.gi] || []).push(i); });
    Object.values(byGroup).forEach((ix) => { if (ix.length < 2) return; L.paths.push({ pts: ix.map((i) => atoms[i].base.slice()), sp: 0.32 + Math.random() * 0.16, t: Math.random(), target: ix[ix.length - 1] }); });
    if (segs.length) L.lines.push({ segs, a: 0.42, c: 'link' });
    centers.forEach((c) => L.soft.push({ pos: c, color: [0.4, 0.25, 0.6], size: 90 }));
    farSphere(120, 9, 20, () => [0.55, 0.3, 0.55], 2, 6);
    return L;
  }
  if (shape === 'neural' && isDep('synapse')) {
    // المشبك: خليتين والفتحة بينهم، ونواقل بتعبر
    const pre = [-1.5 * Math.pow(S, 0.5), 0, 0], post = [1.5 * Math.pow(S, 0.5), 0, 0];
    atoms.forEach((a) => { const c = a.gi % 2 ? post : pre; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (0.15 + a.rnd[2] * 0.85) * gk(a.gi); a.orb = null; a.pol = null; a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r * 0.85, c[2] + Math.sin(v) * Math.sin(u) * r]; a.amp = 0.05; });
    const segs = [];
    for (let i = 0; i < atoms.length; i++) { const a = atoms[i]; let bj = -1, bd = 1e9;
      for (let j = 0; j < atoms.length; j++) { const b = atoms[j]; if (j === i || (b.gi % 2) !== (a.gi % 2)) continue; const d = Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1], a.base[2] - b.base[2]); if (d < bd) { bd = d; bj = j; } }
      if (bj > i) segs.push([a.base, atoms[bj].base]); }
    if (segs.length) L.lines.push({ segs, a: 0.4, c: 'link' });
    for (let i = 0; i < 16; i++) L.decor.push({ pos: [(Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6], color: [1, 0.8, 0.5], size: 3.6 + Math.random() * 2 });
    L.soft.push({ pos: pre, color: [0.35, 0.3, 0.75], size: 110 });
    L.soft.push({ pos: post, color: [0.55, 0.35, 0.7], size: 110 });
    for (let i = 0; i < 6; i++) L.paths.push({ pts: [[pre[0] + 0.7, gauss() * 0.2, gauss() * 0.2], [0, gauss() * 0.15, gauss() * 0.15], [post[0] - 0.7, gauss() * 0.2, gauss() * 0.2]], sp: 0.5 + Math.random() * 0.3, t: Math.random(), target: -1 });
    farSphere(90, 9, 20, () => [0.55, 0.25, 0.5], 14, 30);
    return L;
  }

  if (shape === 'galaxy') {
    L.pol = true; const ARMS = clamp(Math.max(2, n), 2, 24); const om = (R) => 0.07 / (1 + R * 0.08);
    // كل قايمة = ذراع. الزوايا متساوية، واللفّة بتتفاوت من ذراع لذراع (بتبان أكتر لما القوايم كتير).
    const wind = (arm) => 1.05 * (n > 6 ? 0.72 + 0.56 * ((arm * 0.618034) % 1) : 1);
    const armTh = (arm, R) => arm * (6.283 / ARMS) + 0.35 + R * wind(arm);
    const tintOf = (arm) => { const H = ((arm * 137.508) % 360) / 60, C = 0.62, X = C * (1 - Math.abs((H % 2) - 1)), m = 0.38; const [r, g, b] = H < 1 ? [C, X, 0] : H < 2 ? [X, C, 0] : H < 3 ? [0, C, X] : H < 4 ? [0, X, C] : H < 5 ? [X, 0, C] : [C, 0, X]; return [r + m, g + m, b + m]; };
    L.armTint = Array.from({ length: ARMS }, (_, i) => tintOf(i)); L.armFn = (gi, R, t) => armTh(gi % ARMS, R) + om(R) * t;
    atoms.forEach((a) => { const R = 1.2 + a.rnd[0] * 3.4, arm = a.gi % ARMS; a.pol = [R * S, armTh(arm, R) + (a.rnd[1] - 0.5) * 0.22, (a.rnd[2] - 0.5) * 0.14 * (1 - R / 5), om(R)]; a.amp = 0; });
    const warm = [1, 0.88, 0.62], cool = [0.66, 0.8, 1], white = [1, 0.97, 0.92];
    const starC = (R) => { const k = Math.random(); const c = k < 0.3 ? white : mixc(warm, cool, clamp(R / 5 + (Math.random() - 0.5) * 0.5, 0, 1)); const q = 0.55 + Math.random() * 0.45; return c.map((x) => x * q); };
    for (let i = 0, NS = Math.round(10000 * Math.min(1.3, S)); i < NS; i++) { const R = 0.5 + Math.pow(Math.random(), 0.8) * 4.5, arm = i % ARMS; const field = Math.random() < 0.12; const th = field ? Math.random() * 6.283 : armTh(arm, R) + gauss() * (0.12 + R * 0.04);
      L.decor.push({ pol: [R * S, th, gauss() * 0.05 * (1.1 - R / 5.5) * S, om(R)], color: field ? starC(R) : mixc(starC(R), L.armTint[arm], 0.5), size: (3.2 + Math.random() * 2.6) * Math.pow(S, 0.55) }); }
    for (let i = 0; i < 1800; i++) { const x = gauss() * 0.62, z = gauss() * 0.62, R = Math.hypot(x, z) + 0.03; L.decor.push({ pol: [R * Math.sqrt(S), Math.atan2(z, x), gauss() * 0.22, om(R)], color: [1, 0.93, 0.78].map((q) => q * (0.7 + Math.random() * 0.3)), size: (3.4 + Math.random() * 3.4) * Math.pow(S, 0.55) }); }
    L.soft.push({ pos: [0, 0, 0], color: [1, 0.82, 0.55], size: 190 }); L.soft.push({ pos: [0, 0, 0], color: [1, 0.95, 0.85], size: 110 });
    for (let i = 0; i < Math.max(70, ARMS * 8); i++) { const R = 0.9 + Math.random() * 3.9, arm = i % ARMS; L.soft.push({ pol: [R * S, armTh(arm, R) + gauss() * 0.16, gauss() * 0.04 * S, om(R)], color: mixc(i % 3 ? [0.2, 0.12, 0.34] : [0.08, 0.16, 0.38], L.armTint[arm].map((x) => x * 0.45), 0.5), size: (45 + Math.random() * 45) * Math.pow(S, 0.7) }); }
    farSphere(520, 9, 24, () => { const k = Math.random(); return k < 0.2 ? [1, 0.88, 0.7] : k < 0.5 ? [0.75, 0.85, 1] : [0.95, 0.95, 1]; }, 2, 5.5);
    for (let i = 0; i < 9; i++) { const r = 14 + Math.random() * 8, u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1); L.far.push({ pos: [r * Math.sin(v) * Math.cos(u), r * Math.cos(v), r * Math.sin(v) * Math.sin(u)], color: [0.3, 0.22, 0.45], size: 16 }); }
  } else if (shape === 'atom') {
    L.orbit = true; const ringsSegs = []; const ringA = []; const shN = (gi) => clamp(Math.ceil((gcnt[gi] || 1) / 11), 3, 7); // كل 11 كلمة تقريبًا = مدار جديد
    /* المتعلَّمة في المدارات الجوّانية */ const rank = {}; { const byG = {}; atoms.forEach((a, i) => { (byG[a.gi] = byG[a.gi] || []).push(i); }); Object.values(byG).forEach((ix) => { ix.slice().sort((p, q) => (atoms[q].learned - atoms[p].learned) || (p - q)).forEach((i, r) => { rank[i] = r; }); }); }
    atoms.forEach((a, ai) => { const per = Math.ceil((gcnt[a.gi] || 1) / shN(a.gi)); const o = Math.min(shN(a.gi) - 1, Math.floor(rank[ai] / per)); a.orb = { c: centers[a.gi], r: 0.42 * gk(a.gi) + o * 0.34 * Math.sqrt(gk(a.gi)) + (n === 1 ? 0.45 : 0), ang: a.rnd[0] * 6.283, sp: (0.7 - o * 0.2) * (a.k % 2 ? 1 : 1), tl: (a.gi % 3) * 0.28 - 0.2, o }; a.amp = 0; });
    centers.forEach((c, gi) => {
      for (let i = 0; i < 11; i++) L.decor.push({ pos: [c[0] + gauss() * 0.09, c[1] + gauss() * 0.09, c[2] + gauss() * 0.09], color: i % 2 ? [1, 0.42, 0.32] : [0.55, 0.68, 1], size: 6.5 });
      L.soft.push({ pos: c, color: [0.6, 0.42, 0.2], size: n === 1 ? 70 : 46 });
      for (let o = 0; o < shN(gi); o++) { const r = 0.42 * gk(gi) + o * 0.34 * Math.sqrt(gk(gi)) + (n === 1 ? 0.45 : 0), tl = (gi % 3) * 0.28 - 0.2; const pts = [];
        for (let k = 0; k <= 64; k++) { const q = rotAxis([r * Math.cos(k / 64 * 6.283), 0, r * Math.sin(k / 64 * 6.283)], [1, 0, 0], tl); pts.push([c[0] + q[0], c[1] + q[1], c[2] + q[2]]); if (k % 4 === 0 && k < 64) L.decor.push({ pos: pts[k], color: [0.4, 0.75, 1], size: 1.5 }); }
        for (let k = 0; k < 64; k++) ringsSegs.push([pts[k], pts[k + 1]]); }
    });
    L.lines.push({ segs: ringsSegs, a: 0.85, c: 'link' });
    const cl = []; for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) cl.push([centers[i], centers[j]]); L.lines.push({ segs: cl, a: 0.22, c: 'link' });
    farSphere(160, 10, 20, () => [0.3, 0.7, 0.9], 1.5, 3.5);
  } else if (shape === 'neural') {
    const R2 = atoms.length > 150 ? 2 : 3; const den = [], axo = [], bout = [];
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (n === 1 ? 1.5 : (0.25 + a.rnd[2] * 1.1) * gk(a.gi)); a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r * 0.8, c[2] + Math.sin(v) * Math.sin(u) * r]; a.amp = 0; a.tips = []; });
    const randDir = () => { const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1); return [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]; };
    const perp = (d) => { const t = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const c = [d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]]; const m = Math.hypot(c[0], c[1], c[2]) || 1; return c.map((x) => x / m); };
    const grow = (a, p, d, len, depth, path) => { const e = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len]; den.push([p, e]); const np = path.concat([e]);
      if (depth >= R2) { a.tips.push(e); if (Math.random() < 0.5) L.decor.push({ pos: e, color: [0.9, 0.75, 1], size: 2.6 }); if (a.paths.length < 3) a.paths.push(np); return; }
      const pp = perp(d); for (const sgn of [-1, 1]) { const ang = 0.55 * sgn; const nd = [d[0] * Math.cos(ang) + pp[0] * Math.sin(ang), d[1] * Math.cos(ang) + pp[1] * Math.sin(ang), d[2] * Math.cos(ang) + pp[2] * Math.sin(ang)]; grow(a, e, nd, len * 0.68, depth + 1, np); } };
    atoms.forEach((a) => { a.paths = []; for (let i = 0; i < 4; i++) grow(a, a.base, randDir(), 0.42, 1, [a.base]); });
    L.lines.push({ segs: den, a: 0.5, c: 'link' });
    const idx = atoms.map((_, i) => i);
    atoms.forEach((a, i) => { if (atoms.length < 2) return; const near = idx.filter((j) => j !== i).map((j) => [Math.hypot(a.base[0] - atoms[j].base[0], a.base[1] - atoms[j].base[1], a.base[2] - atoms[j].base[2]), j]).sort((x, y) => x[0] - y[0]);
      const pick = near.slice(0, Math.min(2, near.length)); pick.forEach(([, j], q) => { if (q && Math.random() < 0.4) return; const tb = atoms[j].tips[(Math.random() * atoms[j].tips.length) | 0] || atoms[j].base; const s0 = a.base, e = tb;
        const mid = [(s0[0] + e[0]) / 2 + gauss() * 0.4, (s0[1] + e[1]) / 2 + gauss() * 0.4, (s0[2] + e[2]) / 2 + gauss() * 0.4]; const pts = [];
        for (let k = 0; k <= 14; k++) { const t = k / 14, u = 1 - t; pts.push([u * u * s0[0] + 2 * u * t * mid[0] + t * t * e[0], u * u * s0[1] + 2 * u * t * mid[1] + t * t * e[1], u * u * s0[2] + 2 * u * t * mid[2] + t * t * e[2]]); }
        for (let k = 0; k < 14; k++) axo.push([pts[k], pts[k + 1]]); L.decor.push({ pos: e, color: [1, 0.85, 1], size: 5.5 }); if (L.paths.length < 70) L.paths.push({ pts, sp: 0.28 + Math.random() * 0.3, t: Math.random(), target: j, axon: true }); }); });
    L.lines.push({ segs: axo, a: 0.7, c: 'light' });
    atoms.forEach((a) => { if (L.paths.length < 90 && a.paths[0] && Math.random() < 0.5) L.paths.push({ pts: a.paths[0].slice().reverse(), sp: 0.4 + Math.random() * 0.4, t: Math.random(), target: -1 }); });
    farSphere(90, 9, 20, () => [0.55, 0.25, 0.5], 14, 30);
  } else if (shape === 'ocean') {
    L.tent = atoms.length <= 150;
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (0.3 + a.rnd[2] * 1.2) * gk(a.gi); a.base = [c[0] + Math.sin(v) * Math.cos(u) * r * 1.3, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r * 1.3]; a.amp = 0.16; a.base[1] += a.learned ? 0.7 : -0.5; });
    for (let i = 0; i < 45; i++) L.decor.push({ rise: [(Math.random() - 0.5) * 8, Math.random() * 8 - 4, (Math.random() - 0.5) * 8, 0.12 + Math.random() * 0.25, Math.random() * 6.28], color: [0.75, 0.97, 1], size: 1.4 + Math.random() * 2.2 });
    for (let i = 0; i < 16; i++) L.soft.push({ pos: [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 9], color: [0.05, 0.3, 0.32], size: 80 + Math.random() * 80 });
    farSphere(240, 8, 22, () => [0.55, 0.9, 0.95], 1.6, 4);
    for (let i = 0; i < 6; i++) L.soft.push({ pos: [(Math.random() - 0.5) * 7, 3.6 + Math.random() * 0.6, (Math.random() - 0.5) * 7], color: [0.5, 0.95, 0.9], size: 120 + Math.random() * 60 }); // ضوء السطح فوق
  } else {
    atoms.forEach((a) => { const c = centers[a.gi]; const u = a.rnd[0] * 6.283, v = Math.acos(2 * a.rnd[1] - 1), r = (0.3 + a.rnd[2] * 0.42) * gk(a.gi); a.base = [c[0] + Math.sin(v) * Math.cos(u) * r, c[1] + Math.cos(v) * r, c[2] + Math.sin(v) * Math.sin(u) * r]; a.amp = 0.05 + Math.random() * 0.05; });
    const cl = []; for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) cl.push([centers[i], centers[j]]); L.lines.push({ segs: cl, a: 0.2, c: 'link' });
    const cons = []; atoms.forEach((a, i) => { let bj = -1, bd = 1e9; atoms.forEach((b, j) => { if (j === i || b.gi !== a.gi) return; const d = Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1], a.base[2] - b.base[2]); if (d < bd) { bd = d; bj = j; } }); if (bj > i || (bj >= 0 && bj < i && atoms[bj].k > a.k)) cons.push([a.base, atoms[bj].base]); });
    if (cons.length) L.lines.push({ segs: cons, a: 0.34, c: 'link' }); // كوكبات: كل كلمة متوصّلة بأقرب جارة في قايمتها
    farSphere(130, 10, 22, () => [0.6, 0.72, 1], 1.8, 4);
  }
  return L;
}

// سطر التعريف الإنجليزي: نعرضه بس لو تعريف حقيقي، مش حشو.
const realDef = (d) => typeof d === 'string' && d.trim().length > 8 && !/^no dictionary entry was found/i.test(d.trim());
const HOME = { yaw: 0, pitch: 0.18, dist: 7.2, panX: 0, panY: 0 };

export function atomWorld(host, groupsIn, { onPick, height = 420 } = {}) {
  // الكلمة الواحدة ممكن تكون في أكتر من قايمة: بتتحسب مرة واحدة بس، وبتتسند لأول قايمة فيها،
  // عشان أرقام اللوحة تساوي أرقام الصفحة وما تتكررش في عالمين.
  const seenTerms = new Set();
  const groups = (groupsIn || []).map((g) => ({
    ...g,
    terms: (g.terms || []).filter((t) => { const k = String((t && t.term) || ''); if (!k || seenTerms.has(k)) return false; seenTerms.add(k); return true; }),
  })).filter((g) => g.terms.length);
  const wrap = h('div', { class: 'atom-wrap is-entering', role: 'img', 'aria-label': tr('aw.11') });
  const canvas = h('canvas', { class: 'atom-canvas', width: 720, height: height * 2 });
  wrap.append(canvas);
  const { atoms, groupCount, shown, total } = build(groups);
  // الجالاكسي بتكبر مع عدد الكلمات والقوايم عشان تفضل واسعة: نصف القطر والكاميرا والارتفاع كلهم بيتكبروا.
  const GS = clamp((0.85 + atoms.length / 260) * (1 + Math.max(0, groupCount - 6) * 0.025), 1, 2.8);
  height = Math.round(height * clamp(1 + (GS - 1) * 0.28, 1, 1.4));
  const gkMaxAll = (() => { const c = {}; atoms.forEach((a) => { c[a.gi] = (c[a.gi] || 0) + 1; }); return Math.max(1, ...Object.values(c).map((v) => clamp(Math.cbrt(v / 9), 1, 2.6))); })();
  const label = h('div', { class: 'atom-label' },
    h('span', { class: 'atom-label-word' }, ''),
    h('span', { class: 'atom-label-hint' }, tr('aw.12')));
  const reset = h('button', { class: 'atom-reset', type: 'button', 'aria-label': tr('aw.13') }, tr('aw.13'));
  const hintX = h('button', { class: 'atom-hint-x', type: 'button', 'aria-label': tr('aw.14') }, '×');
  const hint = h('div', { class: 'atom-hint off', role: 'note' }, h('span', {}, tr('aw.15')), hintX);
  let hintSeen = true; import('../js/store.js').then((m) => m.kvGet('atomHintSeen')).then((v) => { hintSeen = !!v; }).catch(() => {});
  const emptyBox = atoms.length < 8 ? h('div', { class: 'atom-empty' }, h('p', {}, atoms.length ? tr('aw.16') : tr('aw.17')), h('a', { class: 'btn', href: '#/', onclick: () => { sessionStorage.setItem('kFocusAdd', '1'); } }, tr('aw.18'))) : null;
  if (emptyBox) wrap.classList.add('is-sparse');
  const enterBtn = h('button', { class: 'atom-enter', type: 'button' }, [h('span', { class: 'atom-enter-ring', 'aria-hidden': 'true' }), tr('aw.19')]);
  const exitBtn = h('button', { class: 'atom-exit', type: 'button', 'aria-label': tr('aw.20') }, tr('aw.21'));
  const sWord = h('button', { class: 'atom-sheet-word', type: 'button', title: tr('aw.22') }, '');
  const sPos = h('span', { class: 'atom-sheet-pos' }, ''); const sAr = h('p', { class: 'atom-sheet-ar' }, ''); const sDef = h('p', { class: 'atom-sheet-def' }, '');
  const sRead = h('button', { class: 'atom-sheet-btn', type: 'button' }, tr('aw.23')); const sOpen = h('button', { class: 'atom-sheet-btn ghost', type: 'button' }, tr('aw.24'));
  const sClose = h('button', { class: 'atom-sheet-x', type: 'button', 'aria-label': tr('aw.25') }, '×');
  const sheet = h('div', { class: 'atom-sheet', role: 'dialog', 'aria-label': tr('aw.26') }, h('div', { class: 'atom-sheet-grip' }), h('div', { class: 'atom-sheet-head' }, sWord, sClose), sPos, sAr, sDef, h('div', { class: 'atom-sheet-acts' }, sRead, sOpen));
  const themeBtn = h('button', { class: 'atom-themebtn', type: 'button', 'aria-label': tr('aw.27') }, tr('aw.28'));
  const shapeRow = h('div', { class: 'atom-chips', role: 'radiogroup', 'aria-label': tr('aw.29') });
  const palRow = h('div', { class: 'atom-chips', role: 'radiogroup', 'aria-label': tr('aw.30') });
  // التصور جزء من نفس اللوحة: قايمته بتتبدل مع الشكل، وكل تصور بيحط الكلمات نفسها بطريقته
  const depRow = h('div', { class: 'atom-chips', role: 'radiogroup', 'aria-label': tr('aw.dep_t') });
  const depBox = h('div', { class: 'atom-depsec' }, h('p', { class: 'atom-theme-t' }, tr('aw.dep_t')), depRow);
  const hueIn = h('input', { class: 'atom-hue', type: 'range', min: '0', max: '359', value: '0', 'aria-label': tr('aw.31') });
  const bd = h('div', { class: 'atom-bd', 'aria-hidden': 'true' });
  const themes = h('div', { class: 'atom-themes', role: 'dialog', 'aria-label': tr('aw.32') },
    h('div', { class: 'atom-sheet-grip' }), h('p', { class: 'atom-theme-t' }, tr('aw.29')), shapeRow, depBox, h('div', { class: 'atom-depsec' }, h('p', { class: 'atom-theme-t' }, tr('aw.30')), palRow),
    h('label', { class: 'atom-hue-l' }, h('span', {}, tr('aw.33')), hueIn));
  const armChips = groups.map((g, gi) => { if (!g.terms.length) return null; const nm = String(g.name || '').trim() || tr('aw.34'); const c = h('button', { class: 'arm-chip', type: 'button', 'aria-label': tr('aw.arm_aria', { name: nm }), title: nm }, h('i', { class: 'arm-dot' }), h('span', {}, nm.length > 14 ? nm.slice(0, 13) + '…' : nm)); c.addEventListener('click', (e) => { e.stopPropagation(); focusArm(gi); }); return c; });
  const armBox = h('div', { class: 'arm-chips', 'aria-hidden': 'false' }, armChips.filter(Boolean)); armBox.hidden = true;
  wrap.append(...(emptyBox ? [emptyBox] : []), armBox, label, reset, hint, enterBtn, exitBtn, themeBtn, bd, themes, sheet);
  wrap.append(h('div', { class: 'atom-legend' },
    h('span', {}, h('i', { class: 'dot learned' }), tr('aw.learned_n', { n: groups.reduce((a, g) => a + g.terms.filter((t) => t.learned).length, 0) })),
    h('span', {}, h('i', { class: 'dot learning' }), tr('aw.learning_n', { n: groups.reduce((a, g) => a + g.terms.filter((t) => !t.learned).length, 0) })),
    shown < total ? h('span', { class: 'atom-count' }, tr('aw.showing', { n: shown, total: num(total) })) : null));
  if (!atoms.length) { wrap.classList.remove('is-entering'); enterBtn.remove(); wrap.querySelector('.atom-legend')?.remove(); return wrap; }

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) || canvas.getContext('experimental-webgl');
  if (!gl) { wrap.classList.remove('is-entering'); wrap.append(h('p', { class: 'muted' }, tr('aw.38'))); themeBtn.remove(); return wrap; } // مفيش WebGL: مفيش عالم يتظبط، فمانعرضش زر الثيمات

  const progP = program(gl, VS_POINT, FS_POINT), progL = program(gl, VS_LINE, FS_LINE);
  const aPosP = gl.getAttribLocation(progP, 'aPos'), aColP = gl.getAttribLocation(progP, 'aColor'), aSizeP = gl.getAttribLocation(progP, 'aSize');
  const uMVPP = gl.getUniformLocation(progP, 'uMVP'), uScaleP = gl.getUniformLocation(progP, 'uScale');
  const uFadeKP = gl.getUniformLocation(progP, 'uFadeK'), uSizeMulP = gl.getUniformLocation(progP, 'uSizeMul'), uAlphaP = gl.getUniformLocation(progP, 'uAlpha'), uHaloP = gl.getUniformLocation(progP, 'uHalo');
  const aPosL = gl.getAttribLocation(progL, 'aPos'), uMVPL = gl.getUniformLocation(progL, 'uMVP'), uColorL = gl.getUniformLocation(progL, 'uColor'), uAlphaL = gl.getUniformLocation(progL, 'uAlpha');

  const posBuf = gl.createBuffer(), colBuf = gl.createBuffer(), sizeBuf = gl.createBuffer(), lineBuf = gl.createBuffer();
  const N = atoms.length, CAP = N + 16500;
  const FCAP = 560; const farBufs = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()];
  const positions = new Float32Array(CAP * 3), colors = new Float32Array(CAP * 3), sizes = new Float32Array(CAP);
  const farPos = new Float32Array(FCAP * 3), farCol = new Float32Array(FCAP * 3), farSize = new Float32Array(FCAP);
  let baseSize = atoms.map((a) => (a.learned ? 11 : 10));
  const screen = new Float32Array(N * 2); const flash = new Float32Array(N);
  let linePts = new Float32Array(6), lineGroups = [], lineDirty = true, tentOff = 0;
  let pal = PALETTES[0], hue = 0, shapeId = 'cluster', lay = { lines: [], soft: [], decor: [], far: [], paths: [], tent: false, orbit: false, pol: false };
  let nD = 0, nP = 0, nS = 0, nF = 0, morphAt = -1, fromPos = null;
  let palC = { learned: LEARNED0, learning: LEARNING0, link: [0.42, 0.55, 0.82] };
  const hueShift = (c, deg) => { if (!deg) return c; const [r, g, b] = c; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let H = 0;
    if (d) { if (mx === r) H = ((g - b) / d) % 6; else if (mx === g) H = (b - r) / d + 2; else H = (r - g) / d + 4; } H = (H * 60 + deg + 360) % 360;
    const L = (mx + mn) / 2, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0; const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((H / 60) % 2) - 1)), m = L - C / 2;
    const [r1, g1, b1] = H < 60 ? [C, X, 0] : H < 120 ? [X, C, 0] : H < 180 ? [0, C, X] : H < 240 ? [0, X, C] : H < 300 ? [X, 0, C] : [C, 0, X]; return [r1 + m, g1 + m, b1 + m]; };
  // الخلفيات: طبقة لكل عالم بتتبدل بنعومة. العالم الكلاسيك بيستخدم خلفية الكارت نفسها.
  const bgBox = h('div', { class: 'atom-bg', 'aria-hidden': 'true' });
  const bgLayers = {}; Object.keys(WORLDS).forEach((id) => { if (id === 'cluster') return; const d = h('div', { class: 'atom-bgl', 'data-w': id }); if (id === 'atom') { ['E = hν', 'Eₙ = −13.6 / n² eV', 'ΔxΔp ≥ ħ/2', 'ψ(r,t)', 'λ = h / p', 'n = 1, 2, 3', 'Z = 1 … 118', 'e⁻'].forEach((tx, i) => d.append(h('span', { class: 'atom-eq', style: `--x:${8 + (i * 37) % 80}%;--y:${6 + (i * 53) % 84}%;--d:${i * -2.3}s` }, tx))); } bgLayers[id] = d; bgBox.append(d); });
  wrap.prepend(bgBox);
  function paintColors() {
    const base = pal.auto ? WORLDS[shapeId].pal : pal;
    palC = { learned: hueShift(base.learned, hue), learning: hueShift(base.learning, hue), link: hueShift(base.link, hue) };
    atoms.forEach((a, i) => { const bc = a.learned ? palC.learned : palC.learning; colors.set(shapeId === 'galaxy' && lay.armTint ? mixc(bc, lay.armTint[a.gi % lay.armTint.length], 0.16) : bc, i * 3); sizes[i] = baseSize[i]; });
    const rgb = (c, f) => c.map((x) => Math.round(clamp(x * f, 0, 1) * 255)).join(' ');
    // الألوان في الليجند وعينات الألوان لازم تطابق اللي على الشاشة بالظبط (العالم + الباليت + درجة اللون).
    const hx = (c) => rgbToHex(c); wrap.style.setProperty('--lc1', hx(palC.learned)); wrap.style.setProperty('--lc2', hx(palC.learning));
    try { PALETTES.forEach((pp, i) => { const sw = palBtns[i] && palBtns[i].querySelector('.sw'); if (!sw) return; const b2 = pp.auto ? WORLDS[shapeId].pal : pp; sw.style.background = `linear-gradient(135deg,${hx(hueShift(b2.learned, hue))},${hx(hueShift(b2.learning, hue))})`; }); } catch { /* الأزرار لسه متعملتش */ }
    wrap.style.setProperty('--ab1', rgb(palC.link, 0.78)); wrap.style.setProperty('--ab2', rgb(palC.learned, 0.7));
    bgBox.style.filter = hue ? `hue-rotate(${hue}deg)` : '';
    lay.decor.forEach((d, j) => colors.set(hueShift(d.color, hue).map((x) => x * 0.6), (N + j) * 3));
    const pc = shapeId === 'neural' ? [0.8, 1, 1] : [Math.min(1, palC.link[0] + 0.5), Math.min(1, palC.link[1] + 0.4), Math.min(1, palC.link[2] + 0.3)];
    for (let j = 0; j < nP; j++) colors.set(pc, (N + nD + j) * 3);
    lay.soft.forEach((d, j) => colors.set(hueShift(d.color, hue), (N + nD + nP + j) * 3));
  }
  const wd = (W) => W.dist * Math.pow(GS, W === WORLDS.galaxy ? 0.7 : 0.74) * (W === WORLDS.galaxy ? 1 : 1 + (gkMaxAll - 1) * 0.2);
  const homeDist = () => (immersive ? wd(WORLDS[shapeId]) : wd(WORLDS[shapeId]) * 1.12);
  function applyShape(id, instant) {
    if (!instant) { fromPos = positions.slice(0, N * 3); morphAt = performance.now(); } else { fromPos = null; morphAt = -1; }
    shapeId = id; wrap.dataset.shape = id; const W = WORLDS[id];
    if (!hasDep(id, depId)) depId = depFor(id);
    wrap.dataset.dep = depId;
    Object.entries(bgLayers).forEach(([k, d]) => d.classList.toggle('on', k === id));
    baseSize = atoms.map((a) => (a.learned ? W.size[0] : W.size[1]) * (id === 'galaxy' ? Math.pow(GS, 0.62) : Math.pow(GS, 0.12)));
    lay = layout(id, atoms, groupCount, GS, depId);
    lay.paths.forEach((p) => { p.t = p.t || 0; });
    nD = lay.decor.length; nP = lay.paths.length; nS = lay.soft.length;
    lay.decor.forEach((d, j) => { if (d.pos) positions.set(d.pos, (N + j) * 3); sizes[N + j] = d.size; });
    lay.soft.forEach((d, j) => { const k = N + nD + nP + j; if (d.pos) positions.set(d.pos, k * 3); sizes[k] = d.size; });
    for (let j = 0; j < nP; j++) sizes[N + nD + j] = 7;
    nF = Math.min(FCAP, lay.far.length); lay.far.slice(0, nF).forEach((f, j) => { farPos.set(f.pos, j * 3); farCol.set(f.color, j * 3); farSize[j] = f.size; });
    paintColors();
    // الخطوط: بنجمّعها كلها في buffer واحد، وكل مجموعة ليها شفافية ولون
    let segTotal = 0; lay.lines.forEach((g) => { segTotal += g.segs.length; });
    const tentSegs = lay.tent ? N * 3 * 5 : 0;
    linePts = new Float32Array((segTotal + tentSegs) * 6); lineGroups = []; let o = 0, vtx = 0;
    lay.lines.forEach((g) => { const start = vtx; g.segs.forEach(([A, B]) => { linePts.set(A, o); linePts.set(B, o + 3); o += 6; vtx += 2; }); lineGroups.push({ from: start, count: vtx - start, a: g.a, c: g.c }); });
    tentOff = o; if (lay.tent) lineGroups.push({ from: vtx, count: tentSegs * 2, a: 0.4, c: 'link', tent: true });
    lineDirty = true;
    if (!instant) { tgt.pitch = W.pitch; tgt.dist = immersive ? wd(W) : wd(W) * 1.12; }
  }

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, t0 = performance.now(), last = t0, running = false, visible = true, fpsFrames = 0, fpsAt = performance.now();
  let downPick = -1, downAt = 0, immersive = false, mvp = null, proj = null, cssW = 320, rect = null, hoverIdx = -1, labelOn = false, tapTimer = 0, idleUntil = 0;

  let depId = ''; let depMap = {}; let depBtns = [];
  const depFor = (id) => (hasDep(id, depMap[id]) ? depMap[id] : depDefault(id));
  function markDeps() { depBtns.forEach((b) => { const on = b.dataset.id === depId; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
  function buildDeps(sid = shapeId) {
    depBtns = depItems(sid).map((it) => {
      const b = h('button', { class: 'atom-chip dep', type: 'button', role: 'radio', 'data-id': it.id, title: depDesc(it) }, h('i', { class: 'sw', style: `background:${it.color}` }), depName(it));
      b.addEventListener('click', () => setDep(it.id));
      return b;
    });
    depRow.replaceChildren(...depBtns); markDeps();
  }
  function setDep(id) { if (id === depId) return; depId = id; depMap[shapeId] = id; markDeps(); applyShape(shapeId); mark(); save(); drawOnce(); }
  function changeShape(id) { depId = depFor(id); buildDeps(id); applyShape(id); mark(); save(); drawOnce(); }
  const shapeBtns = SHAPES.map((sh) => { const b = h('button', { class: 'atom-chip', type: 'button', role: 'radio', 'data-id': sh.id }, sh.name); b.addEventListener('click', () => changeShape(sh.id)); shapeRow.append(b); return b; });
  const palBtns = PALETTES.map((pp) => { const sw = pp.learned.concat(pp.learning); const b = h('button', { class: 'atom-chip pal', type: 'button', role: 'radio', 'data-id': pp.id }, h('i', { class: 'sw', style: `background:linear-gradient(135deg,${rgbToHex(pp.learned)},${rgbToHex(pp.learning)})` }), pp.name);
    b.addEventListener('click', () => { pal = pp; paintColors(); mark(); save(); drawOnce(); }); palRow.append(b); return b; });
  hueIn.addEventListener('input', () => { hue = +hueIn.value; paintColors(); save(); drawOnce(); });
  function mark() { shapeBtns.forEach((b) => { const on = b.dataset.id === shapeId; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); palBtns.forEach((b) => { const on = b.dataset.id === pal.id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
  // ثيمات عالم الذرات بتتخزن لكل عالم (لغة) لوحده، عشان عالم الألماني ما يغيّرش عالم الإنجليزي.
  let wsfx = '';
  // العربي بيقعد على المفاتيح القديمة زي ما هي (عشان اللي محفوظ عند الناس ما يضيعش)، وكل عالم تاني ليه مفتاحه.
  const withWorld = (m) => m.getSettings().then((st) => { const w = m.worldOf(st); wsfx = w === 'ar' ? '' : ':' + w; return m; }).catch(() => m);
let saveT = 0; function save() { depMap[shapeId] = depId; clearTimeout(saveT); saveT = setTimeout(() => import('../js/store.js').then((m) => withWorld(m).then((mm) => { mm.kvSet('atomTheme' + wsfx, { shape: shapeId, pal: pal.id, hue }); mm.kvSet('atomDepict' + wsfx, depMap); })).catch(() => {}), 350); }
  // الشيت: يتفتح من ✨، ويتقفل بالدوسة على الخلفية أو Escape (زي أي bottom sheet).
  const setSheet = (on) => { themes.classList.toggle('on', on); wrap.classList.toggle('sheet-open', on); bd.classList.toggle('on', on); tgt.panY = on ? 1.5 : 0; tgt.panX = 0; };
  themeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeSheet(); setSheet(!themes.classList.contains('on')); });
  bd.addEventListener('click', () => setSheet(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && themes.classList.contains('on')) setSheet(false); });
  ['pointerdown', 'pointerup', 'wheel'].forEach((n) => themes.addEventListener(n, (e) => e.stopPropagation()));
  applyShape('cluster', true); buildDeps(); mark();
  import('../js/store.js').then((m) => withWorld(m).then(async (mm) => {
    let v = await mm.kvGet('atomTheme' + wsfx), dm = await mm.kvGet('atomDepict' + wsfx);
    // عالم جديد لسه ملوش ثيم: يبدأ بثيم العربي المحفوظ بدل ما يرجع للافتراضي.
    if (wsfx && !v) v = await mm.kvGet('atomTheme');
    if (wsfx && !dm) dm = await mm.kvGet('atomDepict');
    return [v, dm];
  })).then(([v, dm]) => {
    depMap = dm && typeof dm === 'object' ? dm : {};
    if (v) { pal = PALETTES.find((x) => x.id === v.pal) || pal; hue = +v.hue || 0; hueIn.value = String(hue); }
    const sid = v && SHAPES.some((x) => x.id === v.shape) ? v.shape : 'cluster';
    depId = depFor(sid); buildDeps(sid); applyShape(sid, true);
    if (v) { tgt.pitch = WORLDS[shapeId].pitch; tgt.dist = homeDist(); cam.pitch = tgt.pitch; }
    mark();
  }).catch(() => {});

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
    // الكانفس بيتفضى مع أي تغيير مقاس؛ لو اللوب واقف لازم نرسم لقطة واحدة وإلا الشاشة تفضل فاضية
    if (atoms.length) drawOnce();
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
    const W = WORLDS[shapeId];
    for (let i = 0; i < N; i++) {
      const a = atoms[i]; let x, y, z;
      if (lay.orbit && a.orb) { const o = a.orb, q = rotAxis([o.r * Math.cos(o.ang + o.sp * t), 0, o.r * Math.sin(o.ang + o.sp * t)], [1, 0, 0], o.tl); x = o.c[0] + q[0]; y = o.c[1] + q[1]; z = o.c[2] + q[2]; }
      else if (lay.pol && a.pol) { const th = a.pol[1] + a.pol[3] * t; x = Math.cos(th) * a.pol[0]; z = Math.sin(th) * a.pol[0]; y = a.pol[2]; }
      else { x = a.base[0] + (reduce ? 0 : Math.sin(t * 0.35 + a.phase) * a.amp); y = a.base[1] + (reduce ? 0 : Math.cos(t * 0.28 + a.phase) * a.amp); z = a.base[2] + (reduce ? 0 : Math.sin(t * 0.31 + a.phase * 1.3) * a.amp); }
      if (fromPos) { x = fromPos[i * 3] + (x - fromPos[i * 3]) * me; y = fromPos[i * 3 + 1] + (y - fromPos[i * 3 + 1]) * me; z = fromPos[i * 3 + 2] + (z - fromPos[i * 3 + 2]) * me; }
      positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
      if (i !== hoverIdx) { flash[i] = Math.max(0, flash[i] - dt * 1.6); sizes[i] = baseSize[i] * (1 + 0.45 * flash[i]); }
    }
    for (let j = 0; j < nD; j++) { const d = lay.decor[j], k = (N + j) * 3;
      if (d.pol) { const th = d.pol[1] + d.pol[3] * t; positions[k] = Math.cos(th) * d.pol[0]; positions[k + 1] = d.pol[2]; positions[k + 2] = Math.sin(th) * d.pol[0]; }
      else if (d.rise) { const r = d.rise; const yy = ((r[1] + t * r[3] + 4) % 8 + 8) % 8 - 4; positions[k] = r[0] + Math.sin(t * 0.7 + r[4]) * 0.12; positions[k + 1] = yy; positions[k + 2] = r[2]; }
      sizes[N + j] = d.size * 0.55 * me; }
    for (let j = 0; j < nP; j++) { const p = lay.paths[j]; const prev = p.t; p.t = (p.t + dt * p.sp * (reduce ? 0 : 1)) % 1; if (p.t < prev && p.target >= 0) flash[p.target] = 1;
      const f = p.t * (p.pts.length - 1), i0 = Math.floor(f), fr = f - i0, A = p.pts[i0], B = p.pts[Math.min(i0 + 1, p.pts.length - 1)];
      const k = (N + nD + j) * 3; positions[k] = A[0] + (B[0] - A[0]) * fr; positions[k + 1] = A[1] + (B[1] - A[1]) * fr; positions[k + 2] = A[2] + (B[2] - A[2]) * fr; sizes[N + nD + j] = 7 * me; }
    for (let j = 0; j < nS; j++) { const d = lay.soft[j], k = (N + nD + nP + j) * 3;
      if (d.pol) { const th = d.pol[1] + d.pol[3] * t; positions[k] = Math.cos(th) * d.pol[0]; positions[k + 1] = d.pol[2]; positions[k + 2] = Math.sin(th) * d.pol[0]; }
      sizes[N + nD + nP + j] = d.size * me; }
    if (lay.tent) { let o = tentOff; for (let i = 0; i < N; i++) for (let q = 0; q < 3; q++) { let px = positions[i * 3] + (q - 1) * 0.05, py = positions[i * 3 + 1] - 0.05, pz = positions[i * 3 + 2] + ((q * 7 + i) % 3 - 1) * 0.04;
      for (let s = 1; s <= 5; s++) { const nx = positions[i * 3] + (q - 1) * 0.05 * (1 + s * 0.3) + Math.sin(t * 1.3 + s * 0.8 + i + q) * 0.045 * s, ny = positions[i * 3 + 1] - 0.05 - s * 0.12, nz = pz + Math.cos(t * 1.1 + s * 0.7 + q) * 0.035 * s;
        linePts[o++] = px; linePts[o++] = py; linePts[o++] = pz; linePts[o++] = nx; linePts[o++] = ny; linePts[o++] = nz; px = nx; py = ny; pz = nz; } } lineDirty = true; }
    const view = mul(translate(cam.panX, cam.panY, -cam.dist), mul(rotX(cam.pitch), rotY(cam.yaw)));
    mvp = mul(proj, view);
    const mvpFar = mul(proj, mul(translate(cam.panX * 0.18, cam.panY * 0.18, -26), mul(rotX(cam.pitch * 0.4), rotY(cam.yaw * 0.4))));

    for (let i = 0; i < N; i++) {
      const s = project(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      screen[i * 2] = s ? s[0] : -9999; screen[i * 2 + 1] = s ? s[1] : -9999;
    }

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const scl = Math.min(2, window.devicePixelRatio || 1);
    const bindPts = (pb, cb, sb, P, C, S, dyn) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, P, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(aPosP); gl.vertexAttribPointer(aPosP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, C, gl.STATIC_DRAW); gl.enableVertexAttribArray(aColP); gl.vertexAttribPointer(aColP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, S, gl.STATIC_DRAW); gl.enableVertexAttribArray(aSizeP); gl.vertexAttribPointer(aSizeP, 1, gl.FLOAT, false, 0, 0); };
    // طبقة بعيدة (parallax): بتتحرك أبطأ من العالم
    gl.useProgram(progP); gl.uniform1f(uScaleP, scl); gl.uniform1f(uFadeKP, 0.055 * Math.min(1, 14 / Math.max(1, cam.dist))); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    if (nF) { gl.uniformMatrix4fv(uMVPP, false, mvpFar); bindPts(farBufs[0], farBufs[1], farBufs[2], farPos, farCol, farSize, false); gl.uniform1f(uHaloP, 1.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 0.55); gl.drawArrays(gl.POINTS, 0, nF); }
    // هالات ناعمة كبيرة (سدم / غيوم)
    gl.uniformMatrix4fv(uMVPP, false, mvp);
    bindPts(posBuf, colBuf, sizeBuf, positions, colors, sizes, true);
    if (nS) { gl.uniform1f(uHaloP, 1.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 0.7 * me); gl.drawArrays(gl.POINTS, N + nD + nP, nS); }
    // خيوط
    gl.useProgram(progL); gl.uniformMatrix4fv(uMVPL, false, mvp);
    if (lineGroups.length) { gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); if (lineDirty) { gl.bufferData(gl.ARRAY_BUFFER, linePts, gl.DYNAMIC_DRAW); lineDirty = false; } gl.enableVertexAttribArray(aPosL); gl.vertexAttribPointer(aPosL, 3, gl.FLOAT, false, 0, 0);
      for (const g of lineGroups) { const c = g.c === 'light' ? [Math.min(1, palC.link[0] + 0.3), Math.min(1, palC.link[1] + 0.3), Math.min(1, palC.link[2] + 0.2)] : palC.link; gl.uniform3fv(uColorL, c); gl.uniform1f(uAlphaL, g.a * me); gl.drawArrays(gl.LINES, g.from, g.count); } }
    // هالة حوالين الذرات والنجوم والنبضات، بعدين النواة المجسمة
    gl.useProgram(progP); gl.uniformMatrix4fv(uMVPP, false, mvp);
    bindPts(posBuf, colBuf, sizeBuf, positions, colors, sizes, true);
    gl.uniform1f(uHaloP, 1.0); gl.uniform1f(uSizeMulP, W.halo[0]); gl.uniform1f(uAlphaP, W.halo[1]);
    gl.drawArrays(gl.POINTS, 0, N);
    // الديكور (نجوم/جزيئات/نبضات): نقط ناعمة باهتة، مش كرات مجسمة، عشان متتلخبطش مع الكلمات
    gl.uniform1f(uHaloP, 2.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 1.0); gl.drawArrays(gl.POINTS, N, nD + nP);
    gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(uHaloP, 0.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 1.0);
    gl.drawArrays(gl.POINTS, 0, N); // الكلمات بس هي الكرات المجسمة

    if (shapeId === 'galaxy' && rect) {
      // المجرة البيضاوية/غير المنتظمة ملهاش أذرع، فبنلف أسماء المجموعات على دايرة حوالي العالم بدل ما تختفي (المستخدم بيخسر السياق).
      const armFn = lay.armFn || ((gi, r) => (gi / Math.max(1, armChips.length)) * Math.PI * 2 + 0.4);
      const tint = (lay.armTint && lay.armTint.length) ? lay.armTint : [[0.55, 0.62, 0.85]];
      const k2 = canvas.width / (cssW || 1); armBox.hidden = false; armBox.classList.toggle('many', armChips.length > 8);
      armChips.forEach((c, gi) => { if (!c) return; const cr = armChips.length <= 6 ? 2.5 : 2.2 + (gi % 3) * 0.7, th = armFn(gi, cr, t), s2 = project(Math.cos(th) * cr * GS, 0.08, Math.sin(th) * cr * GS);
        if (!s2) { c.style.opacity = '0'; return; } c.style.opacity = '';
        // اسم المجموعة بيتحبس جوه حدود الشاشة: من غير كده النص بيتقص عند الحرف (Rea…) أو نصه برة الشمال.
        const cw = c.offsetWidth || 92, ch = c.offsetHeight || 26, vw = cssW || 320, vh = (rect && rect.height) || 420;
        const cx = clamp(s2[0] / k2, cw / 2 + 4, Math.max(cw / 2 + 4, vw - cw / 2 - 4)), cy = clamp(s2[1] / k2, ch / 2 + 4, Math.max(ch / 2 + 4, vh - ch / 2 - 4));
        c.style.transform = `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px) translate(-50%,-50%)`;
        const col = tint[gi % tint.length]; c.style.setProperty('--arm', `rgb(${col.map((x) => Math.round(clamp(x, 0, 1) * 255)).join(',')})`); });
    } else if (!armBox.hidden) armBox.hidden = true;
    // الكلمة اللي بتظهر عند الإشارة بتتحرك مع الذرة
    if (hoverIdx >= 0 && labelOn && rect) {
      const sx = screen[hoverIdx * 2], sy = screen[hoverIdx * 2 + 1];
      const k2 = canvas.width / (cssW || 1);
      if (sx < -9000) hideLabel();
      else { label.style.left = sx / k2 + 'px'; label.style.top = sy / k2 + 'px'; }
    }

    fpsFrames++; if (now - fpsAt > 1000) { window.__atomFps = Math.round((fpsFrames * 1000) / (now - fpsAt)); fpsFrames = 0; fpsAt = now; }
    if (window.__atomDebug && rect) { const kk = canvas.width / (cssW || 1); window.__atomScreenPx = Array.from({ length: atoms.length }, (_, i) => [screen[i * 2] / kk, screen[i * 2 + 1] / kk, atoms[i].term]); }
    window.__atomState = { shape: shapeId, dep: depId, nP, nD, nF, pal: pal.id, hue, dist: +cam.dist.toFixed(2), yaw: +cam.yaw.toFixed(3), pitch: +cam.pitch.toFixed(3), hover: hoverIdx, label: labelOn, atoms: atoms.length };
    raf = requestAnimationFrame(frame);
  }
  // في وضع الغمر العالم بيبقى fixed وبيغطي الشاشة: لو visible فضلت false (زي ما بيحصل لما الكارت يبقى تحت الشاشة وقت الدخول)
  // كان اللوب مبيبدأش خالص، والكانفس بيفضل فاضي بعد ما resize يمسحه.
  function start() { if (running || document.hidden || (!visible && !immersive)) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  // لقطة واحدة بس: لما اللوب واقف (الكارت مش في الشاشة) أي تغيير في الشكل أو اللون لازم يترسم فورًا
  function drawOnce() { if (!running) { running = true; frame(performance.now()); running = false; } }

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
  function focusArm(gi) {
    if (!lay.armFn) return; const t = (performance.now() - t0) / 1000, th = lay.armFn(gi, 3.2, t); let y = th - Math.PI / 2;
    const TWO = Math.PI * 2; y += Math.round((tgt.yaw - y) / TWO) * TWO; // أقرب لفّة للوضع الحالي
    tgt.yaw = y; tgt.pitch = 0.62; tgt.dist = wd(WORLDS.galaxy) * 0.62; tgt.panX = 0; tgt.panY = 0; idleUntil = nowMs() + 9000; hideLabel();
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
  const hintOff = () => { if (!immersive) return; hint.classList.add('off'); if (!hintSeen) { hintSeen = true; import('../js/store.js').then((m) => m.kvSet('atomHintSeen', true)).catch(() => {}); } };
  hintX.addEventListener('click', (e) => { e.stopPropagation(); hintOff(); });
  ['pointerdown', 'pointerup'].forEach((n) => hintX.addEventListener(n, (e) => e.stopPropagation()));

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    rect = canvas.getBoundingClientRect();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0; idleUntil = nowMs() + 5000; if (pointers.size === 1) { downPick = immersive ? pickAt(e.clientX, e.clientY, e.pointerType === 'mouse' ? 30 : 46) : -1; downAt = nowMs(); }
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
        const rr = e.pointerType === 'mouse' ? 30 : 46; let i = downPick >= 0 ? downPick : pickAt(e.clientX, e.clientY, rr); if (i < 0) i = pickAt(e.clientX, e.clientY, rr);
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
  reset.addEventListener('click', () => { tgt.yaw = HOME.yaw; tgt.pitch = WORLDS[shapeId].pitch; tgt.dist = homeDist(); tgt.panX = 0; tgt.panY = 0; setHover(-1); idleUntil = nowMs() + 1500; });

  /* ---------- تاب الكلمة جوه العالم ---------- */
  let sheetTerm = '';
  const say = () => { if (sheetTerm) import('../services/speechService.js').then((m) => m.speak(sheetTerm, 'us')).catch(() => {}); };
  function recall(i) { if (shapeId !== 'neural') return; const a = atoms[i]; const near = atoms.map((b, j) => [Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1], a.base[2] - b.base[2]), j]).filter((x) => x[1] !== i).sort((x, y) => x[0] - y[0]).slice(0, 4); flash[i] = 1; near.forEach(([, j], q) => setTimeout(() => { flash[j] = 1; }, 160 + q * 140)); }
  async function openSheet(i) { recall(i);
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
    if (immersive) return; immersive = true; closeSheet(); if (!hintSeen) setTimeout(() => { if (immersive && !hintSeen) hint.classList.remove('off'); }, 900);
    document.body.classList.add('atom-lock'); wrap.classList.add('immersive', 'is-diving');
    visible = true; resize(); start();
    if (!reduce) { cam.dist = 15; cam.pitch = -0.55; cam.yaw -= 1.1; }
    tgt.dist = wd(WORLDS[shapeId]); tgt.pitch = WORLDS[shapeId].pitch; tgt.panX = 0; tgt.panY = 0; idleUntil = nowMs() + 1200;
    setTimeout(() => wrap.classList.remove('is-diving'), reduce ? 0 : 900);
  }
  function exitWorld() {
    if (!immersive) return; closeSheet(); closeThemes(); setHover(-1);
    wrap.classList.add('is-surfacing');
    setTimeout(() => { immersive = false; document.body.classList.remove('atom-lock'); wrap.classList.remove('immersive', 'is-surfacing'); tgt.dist = homeDist(); tgt.panX = 0; tgt.panY = 0; cam.dist = 5; resize(); start(); }, reduce ? 0 : 320);
  }
  enterBtn.addEventListener('click', (e) => { e.stopPropagation(); enterWorld(); });
  exitBtn.addEventListener('click', (e) => { e.stopPropagation(); exitWorld(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && immersive) exitWorld(); });
  wrap.addEventListener('atom:exit', () => { if (immersive) { immersive = false; document.body.classList.remove('atom-lock'); wrap.classList.remove('immersive'); resize(); } });
  window.__atomEnter = enterWorld;

  /* ---------- دخول وخروج الكاميرا ---------- */
  function enter() {
    wrap.classList.remove('is-leaving');
    if (reduce) { wrap.classList.remove('is-entering'); cam.dist = homeDist(); tgt.dist = homeDist(); return; }
    cam.dist = 17; tgt.dist = homeDist();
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
