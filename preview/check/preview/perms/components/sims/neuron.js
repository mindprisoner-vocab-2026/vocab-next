// محاكاة الخلية العصبية: أجزاء الخلية / السيال الكهربي / المشبك. Canvas 2D خفيف.
export function mount(canvas, kind = 'parts', opts = {}) {
  const ctx = canvas.getContext('2d');
  let raf = 0, W = 0, H = 0, dpr = 1, t0 = performance.now(), stop = false, ves = [], nt = [];
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 320; H = canvas.clientHeight || 200;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const seed = () => {
    ves = Array.from({ length: 6 }, () => ({ x: 0.1 + Math.random() * 0.35, y: 0.15 + Math.random() * 0.7, r: 3 + Math.random() * 2.4, s: 0.05 + Math.random() * 0.05 }));
    nt = Array.from({ length: 14 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6.283 }));
  };
  const label = (txt, x, y, col = 'rgba(226,232,240,.86)') => {
    if (opts.mini) return;
    ctx.font = '600 11px system-ui,-apple-system,"Noto Sans Arabic",sans-serif';
    ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.fillText(txt, x, y);
  };
  const neuron = (t, pulse) => {
    const cy = H / 2, sx = W * 0.3, ax0 = W * 0.42, ax1 = W * 0.76;
    ctx.lineCap = 'round';
    // تشعبات
    ctx.strokeStyle = 'rgba(140,233,154,.75)'; ctx.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.62 + i * 0.13), L = W * (0.14 + (i % 2) * 0.05);
      const ex = sx + Math.cos(a) * L, ey = cy + Math.sin(a) * L;
      ctx.beginPath(); ctx.moveTo(sx, cy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.lineWidth = 1.2;
      for (let k = 1; k <= 2; k++) {
        const bx = sx + Math.cos(a) * L * (0.45 + k * 0.2), by = cy + Math.sin(a) * L * (0.45 + k * 0.2);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + 0.5) * 12, by + Math.sin(a + 0.5) * 12); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a - 0.5) * 12, by + Math.sin(a - 0.5) * 12); ctx.stroke();
      }
      ctx.lineWidth = 2.2;
    }
    // المحور
    ctx.strokeStyle = 'rgba(255,209,102,.9)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(ax0, cy); ctx.lineTo(ax1, cy); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,209,102,.35)'; ctx.lineWidth = 1;
    for (let x = ax0; x < ax1; x += 14) { ctx.beginPath(); ctx.moveTo(x, cy - 5); ctx.lineTo(x, cy + 5); ctx.stroke(); }
    // جسم الخلية
    const g = ctx.createRadialGradient(sx - 4, cy - 4, 2, sx, cy, W * 0.09);
    g.addColorStop(0, 'rgba(190,255,205,.98)'); g.addColorStop(1, 'rgba(80,170,110,.85)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, cy, W * 0.085, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(40,90,60,.55)'; ctx.beginPath(); ctx.arc(sx, cy, W * 0.03, 0, 6.283); ctx.fill();
    // نهايات
    for (let i = -1; i <= 1; i++) {
      ctx.strokeStyle = 'rgba(255,209,102,.9)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(ax1, cy); ctx.lineTo(ax1 + 14, cy + i * 13); ctx.stroke();
      ctx.fillStyle = 'rgba(255,209,102,.95)'; ctx.beginPath(); ctx.arc(ax1 + 14, cy + i * 13, 4.2, 0, 6.283); ctx.fill();
    }
    if (pulse != null) {
      const px = ax0 + (ax1 - ax0) * pulse;
      const pg = ctx.createRadialGradient(px, cy, 0, px, cy, 16);
      pg.addColorStop(0, 'rgba(255,255,255,.95)'); pg.addColorStop(0.5, 'rgba(255,236,150,.55)'); pg.addColorStop(1, 'rgba(255,209,102,0)');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, cy, 16, 0, 6.283); ctx.fill();
    }
    return { sx, cy, ax1 };
  };
  const draw = () => {
    if (stop) return;
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(14,18,34,1)'); bg.addColorStop(1, 'rgba(8,10,20,1)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (kind === 'synapse') {
      const cy = H / 2, cleft = W * 0.5, hw = W * 0.5;
      // الخلية اللي قبل
      ctx.fillStyle = 'rgba(120,190,255,.16)'; ctx.strokeStyle = 'rgba(120,190,255,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, cy - H * 0.34); ctx.lineTo(cleft - 12, cy - H * 0.2); ctx.lineTo(cleft - 12, cy + H * 0.2); ctx.lineTo(0, cy + H * 0.34); ctx.closePath(); ctx.fill(); ctx.stroke();
      // الخلية اللي بعد
      ctx.fillStyle = 'rgba(140,233,154,.16)'; ctx.strokeStyle = 'rgba(140,233,154,.55)';
      ctx.beginPath(); ctx.moveTo(W, cy - H * 0.34); ctx.lineTo(cleft + 12, cy - H * 0.2); ctx.lineTo(cleft + 12, cy + H * 0.2); ctx.lineTo(W, cy + H * 0.34); ctx.closePath(); ctx.fill(); ctx.stroke();
      // حويصلات
      for (const v of ves) {
        v.x += v.s * 0.0035; if (v.x > 0.46) { v.x = 0.08; v.y = 0.15 + Math.random() * 0.7; }
        const vx = hw * 0.62 + v.x * W * 0.9, vy = H * (0.12 + v.y * 0.76);
        ctx.fillStyle = 'rgba(255,209,102,.85)'; ctx.beginPath(); ctx.arc(vx, vy, v.r, 0, 6.283); ctx.fill();
        if (v.x > 0.42) { ctx.fillStyle = 'rgba(255,236,150,.9)'; ctx.beginPath(); ctx.arc(cleft + (v.x - 0.42) * 60, vy, 1.8, 0, 6.283); ctx.fill(); }
      }
      // نواقل بتعبر
      for (const n of nt) {
        n.x = (n.x + 0.004) % 1;
        const nx = cleft - 10 + n.x * 24, ny = H * (0.2 + n.y * 0.6) + Math.sin(t * 2 + n.p) * 4;
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(nx, ny, 2, 0, 6.283); ctx.fill();
      }
      // مستقبلات
      ctx.strokeStyle = 'rgba(140,233,154,.9)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const y = H * (0.28 + i * 0.15); ctx.beginPath(); ctx.moveTo(cleft + 12, y); ctx.lineTo(cleft + 20, y + 5); ctx.lineTo(cleft + 12, y + 10); ctx.stroke(); }
      label('الخلية اللي قبل', W * 0.22, H * 0.9, 'rgba(180,220,255,.9)');
      label('الفتحة', cleft + 2, H * 0.12, 'rgba(255,236,150,.9)');
      label('الخلية اللي بعد', W * 0.8, H * 0.9, 'rgba(180,255,205,.9)');
    } else {
      const p = kind === 'signal' ? (t * 0.42) % 1 : null;
      const { sx, cy, ax1 } = neuron(t, p);
      if (kind === 'parts') {
        label('تشعبات', sx - W * 0.2, cy - H * 0.32);
        label('جسم الخلية', sx, cy + H * 0.34);
        label('محور', (sx + ax1) / 2, cy - H * 0.18, 'rgba(255,225,150,.9)');
        label('نهايات', ax1 + 8, cy + H * 0.3, 'rgba(255,225,150,.9)');
      } else {
        label('النبضة بتمشي على المحور', W / 2, H * 0.86, 'rgba(255,236,150,.9)');
      }
    }
    raf = requestAnimationFrame(draw);
  };
  fit(); seed(); draw();
  const onResize = () => { fit(); seed(); };
  window.addEventListener('resize', onResize);
  return { stop() { stop = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); } };
}
