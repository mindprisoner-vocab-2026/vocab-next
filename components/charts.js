// Minimal dependency-free SVG bar/line charts.
import { num } from '../js/i18n.js';
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
export function barChart({ labels, values, title, unit = '', max, color = '#4f7cff', line = false }) {
  const W = 320, H = 150, pad = 24, n = values.length; const top = max || Math.max(1, ...values);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${title}: ${values.map((v, i) => `${labels[i]} ${num(v)}${unit}`).join(', ')}` });
  svg.append(s('line', { x1: pad, y1: H - pad, x2: W - 6, y2: H - pad, stroke: '#9aa4b2', 'stroke-width': 1 }));
  const bw = (W - pad - 6) / Math.max(n, 1); const pts = [];
  values.forEach((v, i) => {
    const bh = ((H - pad - 14) * v) / top; const x = pad + i * bw; const y = H - pad - bh;
    if (line) pts.push(`${x + bw / 2},${y}`); else svg.append(s('rect', { x: x + bw * 0.15, y, width: bw * 0.7, height: Math.max(bh, v ? 2 : 0), rx: 3, fill: color }));
    if (n <= 7 || i % Math.ceil(n / 6) === 0) svg.append(s('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': 8, fill: 'currentColor' }, labels[i]));
    if (n <= 10 && v) svg.append(s('text', { x: x + bw / 2, y: y - 3, 'text-anchor': 'middle', 'font-size': 8, fill: 'currentColor' }, num(v) + unit));
  });
  if (line && pts.length) { svg.append(s('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5 })); pts.forEach((p) => svg.append(s('circle', { cx: p.split(',')[0], cy: p.split(',')[1], r: 3, fill: color }))); }
  return svg;
}
