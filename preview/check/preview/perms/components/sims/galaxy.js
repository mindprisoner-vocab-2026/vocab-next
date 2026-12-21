// محاكاة المجرة: حلزونية / بيضاوية / غير منتظمة. Canvas 2D خفيف، بيقف لما الشيت يتقفل.
export function mount(canvas, kind = 'spiral', opts = {}) {
  const ctx = canvas.getContext('2d');
  let raf = 0, W = 0, H = 0, dpr = 1, stars = [], t0 = performance.now(), stop = false;
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 320; H = canvas.clientHeight || 200;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const seed = () => {
    const R = Math.min(W, H) * 0.45; stars = [];
    for (let i = 0; i < 520; i++) {
      if (kind === 'spiral') {
        const arm = i % 2, r = Math.pow(Math.random(), 0.62) * R;
        stars.push({ r, a: arm * Math.PI + r * 0.016 + (Math.random() - 0.5) * 0.55, w: 0.6 + Math.random() * 0.7, c: Math.random() < 0.28 ? '255,214,160' : '207,227,255', s: 0.6 + Math.random() * 1.5 });
      } else if (kind === 'elliptical') {
        const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), rr = Math.pow(Math.random(), 0.5) * R;
        stars.push({ x: Math.sin(v) * Math.cos(u) * rr, y: Math.cos(v) * rr * 0.62, c: '255,230,191', s: 0.6 + Math.random() * 1.5, w: 0.4 + Math.random() * 0.4 });
      } else {
        const cl = i % 3, cx = [-0.36, 0.3, 0.02][cl] * R, cy = [0.16, -0.2, 0.3][cl] * R;
        stars.push({ x: cx + (Math.random() - 0.5) * R * 0.52, y: cy + (Math.random() - 0.5) * R * 0.42, c: Math.random() < 0.5 ? '207,227,255' : '255,201,216', s: 0.6 + Math.random() * 1.5, w: 0.5 + Math.random() * 0.5 });
      }
    }
  };
  const core = (x, y, r, a) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,246,220,${a})`); g.addColorStop(0.35, `rgba(255,214,160,${a * 0.35})`); g.addColorStop(1, 'rgba(255,200,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
  };
  const draw = () => {
    if (stop) return;
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
    bg.addColorStop(0, 'rgba(22,26,48,1)'); bg.addColorStop(1, 'rgba(8,10,22,1)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    if (kind === 'spiral') {
      core(cx, cy, Math.min(W, H) * 0.3, 0.5 + Math.sin(t * 1.2) * 0.06);
      for (const s of stars) {
        const a = s.a + t * 0.16 * s.w;
        const x = cx + Math.cos(a) * s.r, y = cy + Math.sin(a) * s.r * 0.55;
        ctx.fillStyle = `rgba(${s.c},${0.5 + 0.5 * Math.sin(t * 1.6 + s.r)})`;
        ctx.beginPath(); ctx.arc(x, y, s.s, 0, 6.283); ctx.fill();
      }
    } else {
      core(cx, cy, Math.min(W, H) * (kind === 'elliptical' ? 0.34 : 0.18), 0.42);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.05);
      for (const s of stars) {
        ctx.fillStyle = `rgba(${s.c},${0.35 + 0.4 * Math.abs(Math.sin(t * 1.1 + (s.x || 0) * 0.05))})`;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
    raf = requestAnimationFrame(draw);
  };
  fit(); seed(); draw();
  const onResize = () => { fit(); seed(); };
  window.addEventListener('resize', onResize);
  return { stop() { stop = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); } };
}
