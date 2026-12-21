// محاكاة الذرة: نماذج دالتون/طومسون/رذرفورد/بور/السحابة الكمية. Canvas 2D خفيف.
export function mount(canvas, kind = 'dalton', opts = {}) {
  const ctx = canvas.getContext('2d');
  let raf = 0, W = 0, H = 0, dpr = 1, t0 = performance.now(), stop = false;
  let elec = [], alpha = [], cloud = [], orbits = [];
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 320; H = canvas.clientHeight || 200;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const R = () => Math.min(W, H) * 0.42;
  const seed = () => {
    const r = R();
    elec = Array.from({ length: 7 }, () => ({ a: Math.random() * 6.283, d: Math.random() * r * 0.62, s: (Math.random() - 0.5) * 0.9 }));
    alpha = Array.from({ length: 5 }, (_, i) => ({ x: -r * 1.25, y: (i - 2) * r * 0.3 + (Math.random() - 0.5) * 10, vx: 1.5 + Math.random() * 0.7, vy: 0 }));
    cloud = Array.from({ length: 460 }, () => { const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), rr = Math.pow(Math.random(), 0.55) * r * 1.05; return { x: Math.sin(v) * Math.cos(u) * rr, y: Math.cos(v) * rr, p: Math.random() * 6.283 }; });
    orbits = [{ rx: r * 0.5, ry: r * 0.5, rot: 0, n: 2 }, { rx: r * 0.72, ry: r * 0.72, rot: 1.05, n: 3 }, { rx: r * 0.94, ry: r * 0.94, rot: -1.05, n: 4 }];
  };
  const nucleus = (cx, cy, rr, t) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
    g.addColorStop(0, 'rgba(255,190,120,.95)'); g.addColorStop(0.6, 'rgba(240,120,90,.55)'); g.addColorStop(1, 'rgba(240,90,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rr * (1 + Math.sin(t * 2) * 0.04), 0, 6.283); ctx.fill();
  };
  const dot = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); };
  const draw = () => {
    if (stop) return;
    const t = (performance.now() - t0) / 1000, cx = W / 2, cy = H / 2, r = R();
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
    bg.addColorStop(0, 'rgba(18,22,40,1)'); bg.addColorStop(1, 'rgba(8,10,20,1)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (kind === 'dalton') {
      const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r * 0.9);
      g.addColorStop(0, 'rgba(210,222,245,.95)'); g.addColorStop(0.55, 'rgba(120,140,180,.9)'); g.addColorStop(1, 'rgba(60,72,100,.85)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, 0, 6.283); ctx.fill();
    } else if (kind === 'thomson') {
      const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 0.9);
      g.addColorStop(0, 'rgba(255,150,190,.5)'); g.addColorStop(0.7, 'rgba(180,90,160,.35)'); g.addColorStop(1, 'rgba(120,60,140,.12)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 0.85, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(255,170,210,.35)'; ctx.lineWidth = 1; ctx.stroke();
      for (const e of elec) {
        e.a += e.s * 0.03; e.d = Math.min(r * 0.7, e.d + Math.sin(t + e.a) * 0.3);
        dot(cx + Math.cos(e.a) * e.d, cy + Math.sin(e.a) * e.d, 3.4, 'rgba(140,215,255,.95)');
      }
    } else if (kind === 'rutherford') {
      nucleus(cx, cy, r * 0.12, t);
      for (const a of alpha) {
        a.x += a.vx; a.y += a.vy;
        const dx = a.x - cx, dy = a.y - cy, d2 = dx * dx + dy * dy, lim = r * 0.16;
        if (d2 < lim * lim * 9) { const d = Math.sqrt(d2) || 1; a.vx += (dx / d) * 0.22; a.vy += (dy / d) * 0.22; }
        ctx.fillStyle = 'rgba(255,225,150,.9)'; ctx.beginPath(); ctx.arc(cx + a.x, cy + a.y, 2.4, 0, 6.283); ctx.fill();
        ctx.strokeStyle = 'rgba(255,225,150,.18)'; ctx.beginPath(); ctx.moveTo(cx + a.x - a.vx * 9, cy + a.y - a.vy * 9); ctx.lineTo(cx + a.x, cy + a.y); ctx.stroke();
        if (a.x > r * 1.4 || Math.abs(a.y) > r * 1.4) { a.x = -r * 1.25; a.y = (Math.random() - 0.5) * r * 1.2; a.vx = 1.5 + Math.random() * 0.7; a.vy = 0; }
      }
    } else if (kind === 'bohr') {
      nucleus(cx, cy, r * 0.13, t);
      const mini = !!opts.mini;
      for (const o of orbits) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(o.rot);
        ctx.strokeStyle = mini ? 'rgba(140,233,154,.85)' : 'rgba(140,233,154,.28)'; ctx.lineWidth = mini ? 1.6 : 1;
        ctx.beginPath(); ctx.ellipse(0, 0, o.rx, o.ry * 0.42, 0, 0, 6.283); ctx.stroke();
        for (let i = 0; i < o.n; i++) { const a = t * (0.9 - o.rot * 0.12) + (i * 6.283) / o.n; dot(Math.cos(a) * o.rx, Math.sin(a) * o.ry * 0.42, mini ? 4.6 : 3.6, 'rgba(160,255,175,1)'); }
        ctx.restore();
      }
    } else {
      nucleus(cx, cy, r * 0.09, t);
      const mini2 = !!opts.mini;
      for (const p of cloud) {
        const k = 0.35 + 0.5 * Math.abs(Math.sin(t * 1.4 + p.p));
        ctx.fillStyle = `rgba(201,167,255,${mini2 ? 0.35 + k * 0.55 : 0.10 + k * 0.45})`;
        ctx.beginPath(); ctx.arc(cx + p.x, cy + p.y, mini2 ? 2.1 : 1.5, 0, 6.283); ctx.fill();
      }
    }
    raf = requestAnimationFrame(draw);
  };
  fit(); seed(); draw();
  const onResize = () => { fit(); seed(); };
  window.addEventListener('resize', onResize);
  return { stop() { stop = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); } };
}
