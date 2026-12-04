// عالم الذرات: عرض تقدّم بـWebGL خام من غير أي مكتبة خارجية.
// كل قايمة = مجموعة ذرات، والمجموعات مربوطة بخيوط. دوس على ذرة تفتح كارت الكلمة.
import { h } from '../js/dom.js';
import { arNum } from '../js/utils.js';

const MAX_ATOMS = 600;
const LEARNED = [0.49, 0.76, 1.0];   // أزرق فاتح
const LEARNING = [0.96, 0.75, 0.28]; // ذهبي
const LINK = [0.45, 0.55, 0.75];

const VS_POINT = `attribute vec3 aPos; attribute vec3 aColor; attribute float aSize;
uniform mat4 uMVP; uniform float uScale; varying vec3 vColor;
void main(){ gl_Position = uMVP * vec4(aPos, 1.0); gl_PointSize = aSize * uScale * (7.2 / max(0.6, gl_Position.w)); vColor = aColor; }`;
const FS_POINT = `precision mediump float; varying vec3 vColor;
void main(){ vec2 d = gl_PointCoord - vec2(0.5); float r = length(d); if (r > 0.5) discard; gl_FragColor = vec4(vColor, smoothstep(0.5, 0.18, r)); }`;
const VS_LINE = `attribute vec3 aPos; uniform mat4 uMVP; void main(){ gl_Position = uMVP * vec4(aPos, 1.0); }`;
const FS_LINE = `precision mediump float; uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 0.22); }`;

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

// يبني الإحداثيات: كل قايمة مجموعة على سطح كورة، والذرات حوالين مركزها.
function build(groups) {
  const total = groups.reduce((a, g) => a + g.terms.length, 0);
  const keep = total > MAX_ATOMS ? MAX_ATOMS / total : 1;
  const atoms = []; const centers = []; const links = [];
  const n = Math.max(1, groups.length);
  groups.forEach((g, gi) => {
    // مراكز المجموعات على كورة بنصف قطر 2.4
    const phi = Math.acos(1 - (2 * (gi + 0.5)) / n); const theta = Math.PI * (1 + Math.sqrt(5)) * gi;
    const c = [Math.sin(phi) * Math.cos(theta) * 1.95, Math.cos(phi) * 1.95, Math.sin(phi) * Math.sin(theta) * 1.95];
    centers.push({ name: g.name, pos: c, count: g.terms.length });
    const take = Math.max(1, Math.round(g.terms.length * keep));
    for (let i = 0; i < take; i++) {
      const t = g.terms[i];
      // توزيع داخلي (كورة صغيرة) + شوية عشوائية ثابتة لكل كلمة
      const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), r = 0.3 + Math.random() * 0.42;
      atoms.push({ term: t.term, learned: !!t.learned, base: [c[0] + Math.sin(b) * Math.cos(a) * r, c[1] + Math.cos(b) * r, c[2] + Math.sin(b) * Math.sin(a) * r], phase: Math.random() * Math.PI * 2, amp: 0.05 + Math.random() * 0.05, gi });
    }
  });
  for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) links.push([centers[i].pos, centers[j].pos]);
  return { atoms, centers, links, shown: atoms.length, total };
}

export function atomWorld(host, groups, { onPick, height = 420 } = {}) {
  const wrap = h('div', { class: 'atom-wrap', role: 'img', 'aria-label': 'عالم الذرات: كل قايمة مجموعة ذرات' });
  const canvas = h('canvas', { class: 'atom-canvas', width: 720, height: height * 2 });
  wrap.append(canvas);
  const { atoms, centers, links, shown, total } = build(groups);
  wrap.append(h('div', { class: 'atom-legend' },
    h('span', {}, h('i', { class: 'dot learned' }), ' متعلمة ', arNum(groups.reduce((a, g) => a + g.terms.filter((t) => t.learned).length, 0))),
    h('span', {}, h('i', { class: 'dot learning' }), ' بتتعلمها ', arNum(groups.reduce((a, g) => a + g.terms.filter((t) => !t.learned).length, 0))),
    shown < total ? h('span', { class: 'atom-count' }, `بنعرض ${arNum(shown)} من ${arNum(total)} ذرة`) : null));
  if (!atoms.length) { wrap.append(h('p', { class: 'muted' }, 'لسه مفيش كلمات في قوايمك. ضيف كلمات الأول وهتشوف عالمها هنا.')); return wrap; }

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) || canvas.getContext('experimental-webgl');
  if (!gl) { wrap.append(h('p', { class: 'muted' }, 'المتصفح ده مش بيدعم WebGL، فمش هنقدر نعرض عالم الذرات. الأرقام تحت شغالة عادي.')); return wrap; }

  const progP = program(gl, VS_POINT, FS_POINT), progL = program(gl, VS_LINE, FS_LINE);
  const aPosP = gl.getAttribLocation(progP, 'aPos'), aColP = gl.getAttribLocation(progP, 'aColor'), aSizeP = gl.getAttribLocation(progP, 'aSize');
  const uMVPP = gl.getUniformLocation(progP, 'uMVP'), uScaleP = gl.getUniformLocation(progP, 'uScale');
  const aPosL = gl.getAttribLocation(progL, 'aPos'), uMVPL = gl.getUniformLocation(progL, 'uMVP'), uColorL = gl.getUniformLocation(progL, 'uColor');

  const posBuf = gl.createBuffer(), colBuf = gl.createBuffer(), sizeBuf = gl.createBuffer(), lineBuf = gl.createBuffer();
  const positions = new Float32Array(atoms.length * 3), colors = new Float32Array(atoms.length * 3), sizes = new Float32Array(atoms.length);
  atoms.forEach((a, i) => { const c = a.learned ? LEARNED : LEARNING; colors.set(c, i * 3); sizes[i] = a.learned ? 7 : 6; });
  const linePts = new Float32Array(links.length * 6);
  links.forEach(([a, b], i) => { linePts.set(a, i * 6); linePts.set(b, i * 6 + 3); });

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, t0 = performance.now(), running = false, visible = true, fpsFrames = 0, fpsAt = performance.now();
  let mvp = null, proj = null;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = wrap.clientWidth || 320, hgt = height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = hgt + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
    proj = perspective(Math.PI / 4, w / hgt, 0.1, 100);
  }

  function frame(now) {
    if (!running) return;
    const t = reduce ? 0 : (now - t0) / 1000;
    // حركة بطيئة جدًا: دوران عام + تمايل لكل ذرة
    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i];
      positions[i * 3] = a.base[0] + (reduce ? 0 : Math.sin(t * 0.35 + a.phase) * a.amp);
      positions[i * 3 + 1] = a.base[1] + (reduce ? 0 : Math.cos(t * 0.28 + a.phase) * a.amp);
      positions[i * 3 + 2] = a.base[2] + (reduce ? 0 : Math.sin(t * 0.31 + a.phase * 1.3) * a.amp);
    }
    const view = mul(translate(0, 0, -7.2), mul(rotX(reduce ? 0.18 : 0.18 + Math.sin(t * 0.08) * 0.06), rotY(reduce ? 0 : t * 0.045)));
    mvp = mul(proj, view);

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

    // الخيوط بين المجموعات
    gl.useProgram(progL); gl.uniformMatrix4fv(uMVPL, false, mvp); gl.uniform3fv(uColorL, LINK);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, linePts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPosL); gl.vertexAttribPointer(aPosL, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.LINES, 0, linePts.length / 3);

    // الذرات
    gl.useProgram(progP); gl.uniformMatrix4fv(uMVPP, false, mvp); gl.uniform1f(uScaleP, Math.min(2, window.devicePixelRatio || 1));
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPosP); gl.vertexAttribPointer(aPosP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, colBuf); gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aColP); gl.vertexAttribPointer(aColP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuf); gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aSizeP); gl.vertexAttribPointer(aSizeP, 1, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, atoms.length);

    fpsFrames++; if (now - fpsAt > 1000) { window.__atomFps = Math.round((fpsFrames * 1000) / (now - fpsAt)); fpsFrames = 0; fpsAt = now; }
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; t0 = performance.now() - 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  resize();
  // الرسم بيقف لما التبويب أو العرض مش ظاهر
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: 0.05 }); io.observe(wrap); }
  window.addEventListener('resize', () => { resize(); if (!running) { const old = running; running = true; frame(performance.now()); running = old; } });
  start();

  // دوس على ذرة → كارت الكلمة
  canvas.addEventListener('click', (e) => {
    if (!mvp) return; const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * canvas.width, py = (e.clientY - r.top) / r.height * canvas.height;
    let best = -1, bestD = 26 * (canvas.width / r.width);
    for (let i = 0; i < atoms.length; i++) {
      const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
      const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
      const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
      const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      if (cw <= 0) continue;
      const sx = (cx / cw * 0.5 + 0.5) * canvas.width, sy = (1 - (cy / cw * 0.5 + 0.5)) * canvas.height;
      const d = Math.hypot(sx - px, sy - py); if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) { const a = atoms[best]; if (onPick) onPick(a.term); else location.hash = '#/word/' + encodeURIComponent(a.term); }
  });
  wrap.addEventListener('atom:stop', stop);
  return wrap;
}
