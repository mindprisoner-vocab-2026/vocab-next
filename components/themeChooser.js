// Colour themes: single source for the Settings page and the header chooser.
export const PALETTES = [
 {
  "id": "blue",
  "label": "Blue",
  "desc": "Classic and calm",
  "l": {
   "p": "#2f5bd8",
   "bg": "#f6f7f9",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#7b9bff",
   "bg": "#0f1420",
   "surf": "#18202f",
   "border": "#2a3550",
   "text": "#edf1f7"
  }
 },
 {
  "id": "ocean",
  "label": "Ocean",
  "desc": "Fresh teal, easy on the eyes",
  "l": {
   "p": "#0e7490",
   "bg": "#eef8fb",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#4cc9e0",
   "bg": "#0a1a20",
   "surf": "#11262e",
   "border": "#1f3d49",
   "text": "#edf1f7"
  }
 },
 {
  "id": "forest",
  "label": "Forest",
  "desc": "Natural green, relaxing",
  "l": {
   "p": "#2f7d4f",
   "bg": "#f0f8f2",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#5fd08a",
   "bg": "#0d1a12",
   "surf": "#15251b",
   "border": "#25402f",
   "text": "#edf1f7"
  }
 },
 {
  "id": "sunset",
  "label": "Sunset",
  "desc": "Warm orange, energetic",
  "l": {
   "p": "#c2410c",
   "bg": "#fcf5ef",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#ff9a5c",
   "bg": "#1c130e",
   "surf": "#281b14",
   "border": "#46301f",
   "text": "#edf1f7"
  }
 },
 {
  "id": "rose",
  "label": "Rose",
  "desc": "Soft pink, friendly",
  "l": {
   "p": "#be185d",
   "bg": "#fdf0f6",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#f78fb8",
   "bg": "#1c0f16",
   "surf": "#29161f",
   "border": "#472535",
   "text": "#edf1f7"
  }
 },
 {
  "id": "violet",
  "label": "Violet",
  "desc": "Creative purple, focused",
  "l": {
   "p": "#6d28d9",
   "bg": "#f5f2fd",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#b197ff",
   "bg": "#150f22",
   "surf": "#1e162f",
   "border": "#372a55",
   "text": "#edf1f7"
  }
 },
 {
  "id": "sand",
  "label": "Sand",
  "desc": "Warm paper, like a book",
  "l": {
   "p": "#a16207",
   "bg": "#f7f3ea",
   "surf": "#fffdf8",
   "border": "#e6dcc8",
   "text": "#1f1a10"
  },
  "d": {
   "p": "#e6c36a",
   "bg": "#17140d",
   "surf": "#221d12",
   "border": "#403720",
   "text": "#f3eee2"
  }
 },
 {
  "id": "midnight",
  "label": "Midnight",
  "desc": "Deep navy, best at night",
  "l": {
   "p": "#3b4cca",
   "bg": "#eef0fb",
   "surf": "#ffffff",
   "border": "#dfe3f5",
   "text": "#12162b"
  },
  "d": {
   "p": "#8ea2ff",
   "bg": "#05070d",
   "surf": "#0c1020",
   "border": "#1a2240",
   "text": "#e8ecff"
  }
 },
 {
  "id": "graphite",
  "label": "Graphite",
  "desc": "Neutral and minimal",
  "l": {
   "p": "#374151",
   "bg": "#f4f4f5",
   "surf": "#ffffff",
   "border": "#e1e4ea",
   "text": "#161b26"
  },
  "d": {
   "p": "#d1d5db",
   "bg": "#111113",
   "surf": "#1b1b1e",
   "border": "#333338",
   "text": "#f1f1f3"
  }
 },
 {
   "id": "nord",
   "label": "Nord",
   "desc": "Cool slate, calm and clean",
   "l": {
     "p": "#4c6a92",
     "bg": "#eef1f5",
     "surf": "#ffffff",
     "border": "#d9e0e8",
     "text": "#1c2430"
   },
   "d": {
     "p": "#8fb3d9",
     "bg": "#0d1219",
     "surf": "#151c26",
     "border": "#28323f",
     "text": "#e6ecf3"
   }
 },
 {
   "id": "amber",
   "label": "Amber",
   "desc": "Warm honey, cozy",
   "l": {
     "p": "#b45309",
     "bg": "#fdf7ec",
     "surf": "#fffdf7",
     "border": "#ecdfc4",
     "text": "#221a0e"
   },
   "d": {
     "p": "#f5b84c",
     "bg": "#191207",
     "surf": "#241a0c",
     "border": "#453418",
     "text": "#f7efe0"
   }
 },
 {
   "id": "amoled",
   "label": "Amoled",
   "desc": "True black, saves battery",
   "l": {
     "p": "#111827",
     "bg": "#f3f4f6",
     "surf": "#ffffff",
     "border": "#e0e2e6",
     "text": "#111827"
   },
   "d": {
     "p": "#e5e7eb",
     "bg": "#000000",
     "surf": "#101012",
     "border": "#26262a",
     "text": "#f4f4f5"
   }
 }
];
export const isDarkNow = (mode) => mode === 'dark' || (mode !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
// A small picture of the app in each theme, so he can see what he is choosing.
export function themeChooser({ get, onPick }) {
  const wrap = document.createElement('div'); wrap.className = 'theme-grid'; wrap.setAttribute('role', 'radiogroup'); wrap.setAttribute('aria-label', 'Colour theme');
  const el = (t, c, s, x) => { const n = document.createElement(t); if (c) n.className = c; if (s) n.setAttribute('style', s); if (x) n.textContent = x; return n; };
  function draw() {
    const { palette, mode } = get(); const dark = isDarkNow(mode); wrap.replaceChildren();
    for (const p of PALETTES) {
      const c = dark ? p.d : p.l; const on = (palette || 'blue') === p.id;
      const b = el('button', 'theme-card' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); b.setAttribute('aria-label', p.label + ' theme. ' + p.desc);
      const pv = el('div', 'theme-prev', `background:${c.bg};border-color:${c.border}`);
      const bar = el('div', 'tp-bar', `background:${c.surf};border-bottom:1px solid ${c.border}`); bar.append(el('span', 'tp-logo', `background:${c.p}`), el('span', 'tp-line', `background:${c.text};opacity:.55;width:34%`));
      const card = el('div', 'tp-card', `background:${c.surf};border:1px solid ${c.border}`);
      card.append(el('span', 'tp-title', `color:${c.p}`, 'Word'), el('span', 'tp-line', `background:${c.text};opacity:.5;width:80%`), el('span', 'tp-line', `background:${c.text};opacity:.3;width:55%`));
      const row = el('div', 'tp-row'); row.append(el('span', 'tp-btn', `background:${c.p};color:${dark ? '#0b0f1a' : '#fff'}`, 'Practice'), el('span', 'tp-chip', `border:1px solid ${c.p};color:${c.p}`, 'New'));
      pv.append(bar, card, row);
      const name = el('div', 'theme-name'); name.append(el('b', '', '', p.label), on ? el('span', 'theme-on', `background:${c.p};color:${dark ? '#0b0f1a' : '#fff'}`, '✓ Selected') : el('span', 'theme-desc', '', p.desc));
      b.append(pv, name); b.addEventListener('click', async () => { await onPick(p.id); draw(); }); wrap.append(b);
    }
  }
  draw(); wrap.redraw = draw; return wrap;
}
