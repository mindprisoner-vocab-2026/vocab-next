// محاكاة «أعماق البحر»: أمواج / تيار / مد وجزر. Canvas 2D خفيف، بيقف لما الشيت يتقفل.
export function mount(canvas, kind = 'waves', opts = {}) {
  const ctx = canvas.getContext('2d');
  let raf = 0, W = 0, H = 0, dpr = 1, parts = [], t0 = performance.now(), stop = false;
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 300; H = canvas.clientHeight || 200;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const seed = () => {
    parts = [];
    const n = opts.mini ? 40 : 70;
    for (let i = 0; i < n; i++) parts.push({ x: Math.random() * W, y: Math.random() * H, r: 0.7 + Math.random() * 1.8, sp: 0.4 + Math.random() * 1.1, ph: Math.random() * 6.283 });
  };
  const water = (y0) => {
    const g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, 'rgba(40,140,190,0.55)'); g.addColorStop(1, 'rgba(6,20,44,0.95)');
    return g;
  };
  const draw = () => {
    if (stop) return;
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(10,26,52,1)'); bg.addColorStop(1, 'rgba(4,9,22,1)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    if (kind === 'waves') {
      const layers = opts.mini ? 2 : 3;
      for (let l = 0; l < layers; l++) {
        const y0 = H * (0.3 + l * 0.16), amp = H * (0.055 - l * 0.012), k = (6.283 / W) * (1.4 + l * 0.9);
        ctx.beginPath(); ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 4) ctx.lineTo(x, y0 + Math.sin(x * k + t * (1.6 - l * 0.35)) * amp);
        ctx.lineTo(W, H); ctx.closePath();
        ctx.fillStyle = water(y0); ctx.fill();
      }
      for (const p of parts) { // فقاعات بتطلع
        const y = (p.y - t * 18 * p.sp) % H;
        ctx.fillStyle = `rgba(170,225,255,${0.18 + 0.25 * Math.abs(Math.sin(t + p.ph))})`;
        ctx.beginPath(); ctx.arc((p.x + Math.sin(t + p.ph) * 4 + W) % W, (y + H) % H, p.r, 0, 6.283); ctx.fill();
      }
    } else if (kind === 'current') {
      ctx.save();
      ctx.beginPath();
      for (let x = 0; x <= W; x += 6) ctx.lineTo(x, H / 2 + Math.sin(x / W * 3.1 + t * 0.7) * H * 0.16);
      for (let x = W; x >= 0; x -= 6) ctx.lineTo(x, H / 2 + Math.sin(x / W * 3.1 + t * 0.7) * H * 0.16 + H * 0.34);
      ctx.closePath(); ctx.fillStyle = water(H * 0.3); ctx.fill();
      ctx.restore();
      for (const p of parts) { // حبيبات ماشية مع التيار
        const x = ((p.x + t * 60 * p.sp) % (W + 40)) - 20;
        const y = H / 2 + Math.sin(x / W * 3.1 + t * 0.7) * H * 0.16 + (p.y / H) * H * 0.3;
        ctx.fillStyle = `rgba(150,255,230,${0.25 + 0.35 * Math.abs(Math.sin(t * 1.3 + p.ph))})`;
        ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.283); ctx.fill();
      }
    } else { // مد وجزر: القمر بيشد المية
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.26;
      const mx = cx + Math.cos(t * 0.5) * Math.min(W, H) * 0.4, my = cy + Math.sin(t * 0.5) * Math.min(W, H) * 0.4;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(my - cy, mx - cx));
      const g = ctx.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.55);
      g.addColorStop(0, 'rgba(90,200,255,0.55)'); g.addColorStop(1, 'rgba(40,140,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, R * 1.5, R * 1.02, 0, 0, 6.283); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(46,92,140,1)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(120,190,120,0.85)'; ctx.beginPath(); ctx.arc(cx - R * 0.25, cy - R * 0.15, R * 0.42, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(235,240,255,0.95)'; ctx.beginPath(); ctx.arc(mx, my, R * 0.24, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  };
  fit(); seed(); draw();
  const onResize = () => { fit(); seed(); };
  window.addEventListener('resize', onResize);
  return { stop() { stop = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); } };
}
