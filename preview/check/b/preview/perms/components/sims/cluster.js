// محاكاة «كلاسيك»: أشكال تجميع الكلمات — عناقيد / حلقة / شبكة. Canvas 2D خفيف، بيقف لما الشيت يتقفل.
export function mount(canvas, kind = 'cluster', opts = {}) {
  const ctx = canvas.getContext('2d');
  let raf = 0, W = 0, H = 0, dpr = 1, nodes = [], links = [], t0 = performance.now(), stop = false;
  const fit = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 300; H = canvas.clientHeight || 200;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const seed = () => {
    nodes = []; links = [];
    const R = Math.min(W, H) * 0.42, n = opts.mini ? 30 : 44;
    if (kind === 'ring') {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832 - Math.PI / 2;
        nodes.push({ x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R, r: 1.5 + (i % 3) * 0.6, ph: i * 0.7 });
      }
      for (let i = 0; i < n; i++) links.push([i, (i + 1) % n]);
    } else if (kind === 'mesh') {
      const cols = 7, rows = opts.mini ? 4 : 5;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) nodes.push({ x: W * 0.14 + (i / (cols - 1)) * W * 0.72, y: H * 0.16 + (j / (rows - 1)) * H * 0.68, r: 1.5, ph: (i + j) * 0.5 });
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i; if (i < cols - 1) links.push([k, k + 1]); if (j < rows - 1) links.push([k, k + cols]); }
    } else {
      const cl = 4, cs = [];
      for (let c = 0; c < cl; c++) { const a = (c / cl) * 6.2832 + 0.5; cs.push({ x: W / 2 + Math.cos(a) * R * 0.52, y: H / 2 + Math.sin(a) * R * 0.46 }); }
      for (let i = 0; i < n; i++) {
        const c = cs[i % cl];
        nodes.push({ x: c.x + (Math.random() - 0.5) * R * 0.62, y: c.y + (Math.random() - 0.5) * R * 0.52, r: 1.4 + Math.random() * 1.6, ph: Math.random() * 6.283 });
      }
      const lim = (R * 0.3) * (R * 0.3);
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
        if (dx * dx + dy * dy < lim) links.push([i, j]);
      }
    }
  };
  const draw = () => {
    if (stop) return;
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.72);
    bg.addColorStop(0, 'rgba(18,24,44,1)'); bg.addColorStop(1, 'rgba(7,9,20,1)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const sw = kind === 'ring' ? 0.12 : kind === 'mesh' ? 0 : 0.06; // الحلقة بتلف، العنقود بيلف شوية، الشبكة ثابتة
    const cx = W / 2, cy = H / 2;
    const pos = nodes.map((nd, i) => {
      if (!sw) return [nd.x, nd.y];
      const dx = nd.x - cx, dy = nd.y - cy, a = t * sw * (1 + (i % 3) * 0.1);
      return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
    });
    ctx.strokeStyle = 'rgba(120,170,255,0.22)'; ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const [a, b] of links) { ctx.moveTo(pos[a][0], pos[a][1]); ctx.lineTo(pos[b][0], pos[b][1]); }
    ctx.stroke();
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i], al = 0.55 + 0.45 * Math.sin(t * 1.6 + nd.ph);
      ctx.fillStyle = `rgba(180,215,255,${al})`;
      ctx.beginPath(); ctx.arc(pos[i][0], pos[i][1], nd.r, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  };
  fit(); seed(); draw();
  const onResize = () => { fit(); seed(); };
  window.addEventListener('resize', onResize);
  return { stop() { stop = true; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); } };
}
