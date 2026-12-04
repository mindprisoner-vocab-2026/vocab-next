// Header theme button: one tap opens a small panel with the colour palettes and the Light/Dark/Auto mode.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { getSettings, saveSettings } from '../js/store.js';
import { themeChooser } from './themeChooser.js';
import { speak } from '../services/speechService.js';
export function mountThemePicker(applyTheme) {
  const bar = document.querySelector('.topbar'); const anchor = bar?.querySelector('a[href="#/settings"]'); if (!bar || !anchor || document.getElementById('theme-btn')) return;
  const dotEl = icon('moon', 'theme-moon');
  const btn = h('button', { id: 'theme-btn', type: 'button', class: 'icon-btn', 'aria-label': 'Change colour theme', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, dotEl);
  const panel = h('div', { class: 'theme-pop', role: 'dialog', 'aria-label': 'Colour theme', hidden: true });
  const paint = () => {};
  async function draw() {
    const s = { ...(await getSettings()) }; s.palette = s.palette || 'blue';
    panel.replaceChildren(h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('div', { class: 'lbl' }, 'Colour theme'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close theme panel', onclick: () => close() }, icon('x'))),
      themeChooser({ get: () => ({ palette: s.palette, mode: s.theme }), onPick: async (id) => { s.palette = id; await saveSettings({ palette: id }); await applyTheme(); paint(); } }),
      h('div', { class: 'lbl' }, 'Custom colours'),
      h('div', { class: 'seg' }, h('button', { type: 'button', class: 'btn small', 'aria-pressed': s.palette === 'custom', onclick: async () => {
        const dark = s.theme === 'dark' || (s.theme !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
        s.custom = s.custom || { p: '#2f5bd8', bg: dark ? '#0f1420' : '#f6f7f9', text: dark ? '#edf1f7' : '#161b26' };
        s.palette = 'custom'; await saveSettings({ palette: 'custom', custom: s.custom }); await applyTheme(); draw();
      } }, 'Custom')),
      s.palette === 'custom' ? h('div', { class: 'col-picks' }, [['Accent', 'p'], ['Background', 'bg'], ['Text', 'text']].map(([lb, k]) => h('label', { class: 'col-pick' },
        h('input', { type: 'color', value: (s.custom || {})[k] || '#2f5bd8', 'aria-label': lb + ' colour', oninput: async (e) => { s.custom = { ...(s.custom || {}), [k]: e.target.value }; await saveSettings({ custom: s.custom }); await applyTheme(); } }),
        h('span', {}, lb)))) : null,
      h('div', { class: 'lbl' }, 'Font'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Font' }, [['system', 'Default'], ['serif', 'Serif'], ['rounded', 'Rounded'], ['naskh', 'Naskh']].map(([v, l]) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': (s.font || 'system') === v, onclick: async () => { await saveSettings({ font: v }); await applyTheme(); draw(); } }, l))),
      h('div', { class: 'lbl' }, 'Text size'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Text size' }, [[90, 'S'], [100, 'M'], [112, 'L'], [125, 'XL']].map(([v, l]) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': (+s.fs || 100) === v, onclick: async () => { await saveSettings({ fs: v }); await applyTheme(); draw(); } }, l))),
      h('div', { class: 'lbl' }, 'Pronunciation'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Accent' }, [['us', 'American'], ['uk', 'British']].map(([v, l]) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': (s.accent || 'us') === v, onclick: async () => { await saveSettings({ accent: v }); speak('hello', v, {}); draw(); } }, l))),
      h('div', { class: 'lbl' }, 'Mode'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Mode' }, ['auto', 'light', 'dark'].map((t) => h('button', { type: 'button', class: 'btn small', 'aria-pressed': s.theme === t, onclick: async () => { await saveSettings({ theme: t }); await applyTheme(); paint(); draw(); } }, t[0].toUpperCase() + t.slice(1)))));
  }
  const close = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', async (e) => { e.stopPropagation(); if (!panel.hidden) return close(); await draw(); panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); });
  document.addEventListener('click', (e) => { if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('hashchange', close);
  bar.prepend(btn); document.body.append(panel); paint(); setTimeout(paint, 600);
}
