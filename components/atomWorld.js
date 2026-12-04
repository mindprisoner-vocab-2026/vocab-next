// عالم الذرات: عرض تقدّم بـWebGL خام من غير أي مكتبة خارجية.
// نسخة بريميوم: الكاميرا بتدخل جوه العالم، لف/تقريب/تحريك حر، والكلمة بتطلع بأنيميشن ناعم عند الإشارة أو اللمس.
import { h } from '../js/dom.js';
import { arNum } from '../js/utils.js';

const MAX_ATOMS = 600;
const LEARNED = [0.55, 0.82, 1.0];   // أزرق فاتح
const LEARNING = [1.0, 0.78, 0.36];  // ذهبي دافي
const LINK = [0.42, 0.55, 0.82];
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

// يبني الإحداثيات: كل قايمة مجموعة على سطح كورة، والذرات حوالين مركزها.
function build(groups) {
  const total = groups.reduce((a, g) => a + g.terms.length, 0);
  const keep = total > MAX_ATOMS ? MAX_ATOMS / total : 1;
  const atoms = []; const centers = []; const links = [];
  const n = Math.max(1, groups.length);
  groups.forEach((g, gi) => {
    const phi = Math.acos(1 - (2 * (gi + 0.5)) / n); const theta = Math.PI * (1 + Math.sqrt(5)) * gi;
    const c = [Math.sin(phi) * Math.cos(theta) * 1.95, Math.cos(phi) * 1.95, Math.sin(phi) * Math.sin(theta) * 1.95];
    centers.push({ name: g.name, pos: c, count: g.terms.length });
    const take = Math.max(1, Math.round(g.terms.length * keep));
    for (let i = 0; i < take; i++) {
      const t = g.terms[i];
      const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), r = 0.3 + Math.random() * 0.42;
      atoms.push({ term: t.term, learned: !!t.learned, base: [c[0] + Math.sin(b) * Math.cos(a) * r, c[1] + Math.cos(b) * r, c[2] + Math.sin(b) * Math.sin(a) * r], phase: Math.random() * Math.PI * 2, amp: 0.05 + Math.random() * 0.05, gi });
    }
  });
  for (let i = 0; i < centers.length; i++) for (let j = i + 1; j < centers.length; j++) links.push([centers[i].pos, centers[j].pos]);
  return { atoms, centers, links, shown: atoms.length, total };
}

const HOME = { yaw: 0, pitch: 0.18, dist: 7.2, panX: 0, panY: 0 };

export function atomWorld(host, groups, { onPick, height = 420 } = {}) {
  const wrap = h('div', { class: 'atom-wrap is-entering', role: 'img', 'aria-label': 'عالم الذرات: كل قايمة مجموعة ذرات' });
  const canvas = h('canvas', { class: 'atom-canvas', width: 720, height: height * 2 });
  wrap.append(canvas);
  const { atoms, centers, links, shown, total } = build(groups);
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
  wrap.append(label, reset, hint, enterBtn, exitBtn, sheet);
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
  const positions = new Float32Array(atoms.length * 3), colors = new Float32Array(atoms.length * 3), sizes = new Float32Array(atoms.length);
  const baseSize = atoms.map((a) => (a.learned ? 11 : 10));
  atoms.forEach((a, i) => { colors.set(a.learned ? LEARNED : LEARNING, i * 3); sizes[i] = baseSize[i]; });
  const screen = new Float32Array(atoms.length * 2);
  const linePts = new Float32Array(links.length * 6);
  links.forEach(([a, b], i) => { linePts.set(a, i * 6); linePts.set(b, i * 6 + 3); });

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, t0 = performance.now(), last = t0, running = false, visible = true, fpsFrames = 0, fpsAt = performance.now();
  let immersive = false, mvp = null, proj = null, cssW = 320, rect = null, hoverIdx = -1, labelOn = false, tapTimer = 0, idleUntil = 0;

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

    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i];
      positions[i * 3] = a.base[0] + (reduce ? 0 : Math.sin(t * 0.35 + a.phase) * a.amp);
      positions[i * 3 + 1] = a.base[1] + (reduce ? 0 : Math.cos(t * 0.28 + a.phase) * a.amp);
      positions[i * 3 + 2] = a.base[2] + (reduce ? 0 : Math.sin(t * 0.31 + a.phase * 1.3) * a.amp);
    }
    const view = mul(translate(cam.panX, cam.panY, -cam.dist), mul(rotX(cam.pitch), rotY(cam.yaw)));
    mvp = mul(proj, view);

    for (let i = 0; i < atoms.length; i++) {
      const s = project(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      screen[i * 2] = s ? s[0] : -9999; screen[i * 2 + 1] = s ? s[1] : -9999;
    }

    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

    // خيوط رقيقة بين المجموعات
    gl.useProgram(progL); gl.uniformMatrix4fv(uMVPL, false, mvp); gl.uniform3fv(uColorL, LINK); gl.uniform1f(uAlphaL, 0.16);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, linePts, gl.STATIC_DRAW);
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
    gl.drawArrays(gl.POINTS, 0, atoms.length);
    gl.depthMask(true); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(uHaloP, 0.0); gl.uniform1f(uSizeMulP, 1.0); gl.uniform1f(uAlphaP, 1.0);
    gl.drawArrays(gl.POINTS, 0, atoms.length);

    // الكلمة اللي بتظهر عند الإشارة بتتحرك مع الذرة
    if (hoverIdx >= 0 && labelOn && rect) {
      const sx = screen[hoverIdx * 2], sy = screen[hoverIdx * 2 + 1];
      const k2 = canvas.width / (cssW || 1);
      if (sx < -9000) hideLabel();
      else { label.style.left = sx / k2 + 'px'; label.style.top = sy / k2 + 'px'; }
    }

    fpsFrames++; if (now - fpsAt > 1000) { window.__atomFps = Math.round((fpsFrames * 1000) / (now - fpsAt)); fpsFrames = 0; fpsAt = now; }
    if (window.__atomDebug && rect) { const kk = canvas.width / (cssW || 1); window.__atomScreenPx = Array.from({ length: atoms.length }, (_, i) => [screen[i * 2] / kk, screen[i * 2 + 1] / kk, atoms[i].term]); }
    window.__atomState = { dist: +cam.dist.toFixed(2), yaw: +cam.yaw.toFixed(3), pitch: +cam.pitch.toFixed(3), hover: hoverIdx, label: labelOn, atoms: atoms.length };
    raf = requestAnimationFrame(frame);
  }
  function start() { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  function setHover(i) {
    if (i === hoverIdx) return;
    if (hoverIdx >= 0) { sizes[hoverIdx] = baseSize[hoverIdx]; colors.set(atoms[hoverIdx].learned ? LEARNED : LEARNING, hoverIdx * 3); }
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
        if (i < 0) { setHover(-1); closeSheet(); }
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
    sheet.classList.add('on');
    try {
      const { getWord } = await import('../js/store.js'); const w = await getWord(t); if (sheetTerm !== t) return;
      const m = w?.meanings?.[0];
      if (m) { sAr.textContent = m.short_ar || ''; sDef.textContent = m.def_en || ''; sPos.textContent = m.pos || ''; }
      else sDef.textContent = 'لسه مفيش تفسير محفوظ للكلمة دي.';
    } catch { sDef.textContent = ''; }
  }
  function closeSheet() { sheet.classList.remove('on'); sheetTerm = ''; }
  sWord.addEventListener('click', say); sRead.addEventListener('click', say); sClose.addEventListener('click', closeSheet);
  sOpen.addEventListener('click', () => { if (!sheetTerm) return; if (onPick) onPick(sheetTerm); else location.hash = '#/word/' + encodeURIComponent(sheetTerm); });
  ['pointerdown', 'pointerup', 'wheel'].forEach((n) => sheet.addEventListener(n, (e) => e.stopPropagation()));

  /* ---------- دخول وخروج العالم (كاميرا تغطس جوه) ---------- */
  function enterWorld() {
    if (immersive) return; immersive = true; hintOff(); closeSheet();
    document.body.classList.add('atom-lock'); wrap.classList.add('immersive', 'is-diving');
    resize();
    if (!reduce) { cam.dist = 15; cam.pitch = -0.55; cam.yaw -= 1.1; }
    tgt.dist = 6.2; tgt.pitch = HOME.pitch; tgt.panX = 0; tgt.panY = 0; idleUntil = nowMs() + 1200;
    setTimeout(() => wrap.classList.remove('is-diving'), reduce ? 0 : 900);
  }
  function exitWorld() {
    if (!immersive) return; closeSheet(); setHover(-1);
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
