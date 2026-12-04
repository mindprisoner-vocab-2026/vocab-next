// Colour themes: one source of truth for the palette data, the colour maths and the picker grid.
// Every palette has a light and a dark variant, so Light / Dark / Auto all work with any colour.
export const PALETTES = [
 { id: 'blue', label: 'Blue', desc: 'Classic, calm, easy to read',
   l: { p: '#2f5bd8', bg: '#f4f6fb', surf: '#ffffff', border: '#e3e7f0', text: '#141a24' },
   d: { p: '#7b9bff', bg: '#0f1420', surf: '#18202f', border: '#2a3550', text: '#edf1f7' } },
 { id: 'ocean', label: 'Ocean', desc: 'Fresh teal, gentle on the eyes',
   l: { p: '#0e7490', bg: '#eef8fb', surf: '#ffffff', border: '#d9edf3', text: '#10222a' },
   d: { p: '#4cc9e0', bg: '#081820', surf: '#102830', border: '#1d4149', text: '#e6f7fb' } },
 { id: 'mint', label: 'Mint', desc: 'Clean green, light and airy',
   l: { p: '#0f766e', bg: '#eefaf6', surf: '#ffffff', border: '#d7ece6', text: '#0f1d1a' },
   d: { p: '#4fd1c5', bg: '#08171a', surf: '#0f2427', border: '#1d3b3d', text: '#e6fbf7' } },
 { id: 'forest', label: 'Forest', desc: 'Natural green, relaxing',
   l: { p: '#2f7d4f', bg: '#f0f8f2', surf: '#ffffff', border: '#dcecdf', text: '#12201a' },
   d: { p: '#5fd08a', bg: '#0d1a12', surf: '#15251b', border: '#25402f', text: '#e7f6ec' } },
 { id: 'sky', label: 'Sky', desc: 'Bright blue, fresh and clear',
   l: { p: '#0369a1', bg: '#eff7fd', surf: '#ffffff', border: '#dcebf7', text: '#0d1b26' },
   d: { p: '#7cc4ff', bg: '#07131d', surf: '#0d1f2c', border: '#1b3446', text: '#e7f4ff' } },
 { id: 'violet', label: 'Violet', desc: 'Creative purple, focused',
   l: { p: '#6d28d9', bg: '#f5f2fd', surf: '#ffffff', border: '#e6defa', text: '#191325' },
   d: { p: '#b197ff', bg: '#150f22', surf: '#1e162f', border: '#372a55', text: '#f0eaff' } },
 { id: 'plum', label: 'Plum', desc: 'Rich magenta, bold',
   l: { p: '#86198f', bg: '#fbf1fb', surf: '#ffffff', border: '#efdcef', text: '#1e0f1f' },
   d: { p: '#f0a6f7', bg: '#180a1a', surf: '#231026', border: '#3d1f42', text: '#fbeaff' } },
 { id: 'rose', label: 'Rose', desc: 'Soft pink, friendly',
   l: { p: '#be185d', bg: '#fdf0f6', surf: '#ffffff', border: '#f6dde8', text: '#231018' },
   d: { p: '#f78fb8', bg: '#1c0f16', surf: '#29161f', border: '#472535', text: '#ffeaf3' } },
 { id: 'sunset', label: 'Sunset', desc: 'Warm orange, energetic',
   l: { p: '#c2410c', bg: '#fcf5ef', surf: '#ffffff', border: '#f3e2d5', text: '#24140b' },
   d: { p: '#ff9a5c', bg: '#1c130e', surf: '#281b14', border: '#46301f', text: '#ffeede' } },
 { id: 'ember', label: 'Ember', desc: 'Deep red, strong contrast',
   l: { p: '#b91c1c', bg: '#fdf2f2', surf: '#ffffff', border: '#f2dcdc', text: '#1f0f0f' },
   d: { p: '#ff8f8f', bg: '#170a0a', surf: '#231010', border: '#40201f', text: '#ffeceb' } },
 { id: 'amber', label: 'Amber', desc: 'Warm honey, cozy',
   l: { p: '#b45309', bg: '#fdf7ec', surf: '#fffdf7', border: '#ecdfc4', text: '#221a0e' },
   d: { p: '#f5b84c', bg: '#191207', surf: '#241a0c', border: '#453418', text: '#f7efe0' } },
 { id: 'sand', label: 'Sand', desc: 'Warm paper, like a book',
   l: { p: '#a16207', bg: '#f7f3ea', surf: '#fffdf8', border: '#e6dcc8', text: '#1f1a10' },
   d: { p: '#e6c36a', bg: '#17140d', surf: '#221d12', border: '#403720', text: '#f3eee2' } },
 { id: 'cocoa', label: 'Cocoa', desc: 'Earthy brown, quiet',
   l: { p: '#78350f', bg: '#faf4ee', surf: '#fffdfa', border: '#ecdfd1', text: '#1f1409' },
   d: { p: '#e0a878', bg: '#150e08', surf: '#20160d', border: '#3b2a1a', text: '#f7ece1' } },
 { id: 'nord', label: 'Nord', desc: 'Cool slate, calm and clean',
   l: { p: '#4c6a92', bg: '#eef1f5', surf: '#ffffff', border: '#d9e0e8', text: '#1c2430' },
   d: { p: '#8fb3d9', bg: '#0d1219', surf: '#151c26', border: '#28323f', text: '#e6ecf3' } },
 { id: 'graphite', label: 'Graphite', desc: 'Neutral and minimal',
   l: { p: '#374151', bg: '#f4f4f5', surf: '#ffffff', border: '#e2e4e8', text: '#161b22' },
   d: { p: '#d1d5db', bg: '#111113', surf: '#1b1b1e', border: '#333338', text: '#f1f1f3' } },
 { id: 'midnight', label: 'Midnight', desc: 'Deep navy, best at night',
   l: { p: '#3b4cca', bg: '#eef0fb', surf: '#ffffff', border: '#dfe3f5', text: '#12162b' },
   d: { p: '#8ea2ff', bg: '#05070d', surf: '#0c1020', border: '#1a2240', text: '#e8ecff' } },
 { id: 'amoled', label: 'Amoled', desc: 'True black, saves battery',
   l: { p: '#111827', bg: '#f3f4f6', surf: '#ffffff', border: '#e0e2e6', text: '#111827' },
   d: { p: '#e5e7eb', bg: '#000000', surf: '#101012', border: '#26262a', text: '#f4f4f5' } }
];
export const paletteById = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];
export const isDarkNow = (mode) => mode === 'dark' || (mode !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);

/* ---------- colour maths (shared with the theme panel) ---------- */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
}
export function hexA(hex, alpha) {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
export function luminance(hex) {
  const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export const contrast = (a, b) => { const l1 = luminance(a), l2 = luminance(b); return +(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)); };
// Text colour that stays readable on top of `bg`.
export const readableOn = (bg) => (luminance(bg) > 0.55 ? '#11141b' : '#ffffff');

// A small picture of the app in each theme, so the choice is visible before it is made.
export function themeChooser({ get, onPick, compact = false }) {
  const wrap = document.createElement('div'); wrap.className = 'theme-grid' + (compact ? ' compact' : '');
  wrap.setAttribute('role', 'radiogroup'); wrap.setAttribute('aria-label', 'Colour theme');
  const el = (t, c, s, x) => { const n = document.createElement(t); if (c) n.className = c; if (s) n.setAttribute('style', s); if (x) n.textContent = x; return n; };
  function draw() {
    const { palette, mode } = get(); const dark = isDarkNow(mode); wrap.replaceChildren();
    for (const p of PALETTES) {
      const c = dark ? p.d : p.l; const on = (palette || 'blue') === p.id; const ink = readableOn(c.p);
      const b = el('button', 'theme-card' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', on); b.setAttribute('aria-label', p.label + ' theme. ' + p.desc);
      const pv = el('div', 'theme-prev', `background:${c.bg};border-color:${c.border}`);
      const bar = el('div', 'tp-bar', `background:${c.surf};border-bottom:1px solid ${c.border}`);
      bar.append(el('span', 'tp-logo', `background:${c.p}`), el('span', 'tp-line', `background:${c.text};opacity:.55;width:34%`), el('span', 'tp-dot', `background:${c.p};opacity:.25`));
      const card = el('div', 'tp-card', `background:${c.surf};border:1px solid ${c.border}`);
      card.append(el('span', 'tp-title', `color:${c.p}`, 'Word'), el('span', 'tp-line', `background:${c.text};opacity:.5;width:80%`), el('span', 'tp-line', `background:${c.text};opacity:.28;width:55%`));
      const row = el('div', 'tp-row'); row.append(el('span', 'tp-btn', `background:${c.p};color:${ink}`, 'Practice'), el('span', 'tp-chip', `border:1px solid ${c.p};color:${c.p}`, 'New'));
      pv.append(bar, card, row);
      const name = el('div', 'theme-name'); name.append(el('b', '', '', p.label), on ? el('span', 'theme-on', `background:${c.p};color:${ink}`, '✓ Selected') : el('span', 'theme-desc', '', p.desc));
      b.append(pv, name); b.addEventListener('click', async () => { await onPick(p.id); draw(); }); wrap.append(b);
    }
  }
  draw(); wrap.redraw = draw; return wrap;
}
