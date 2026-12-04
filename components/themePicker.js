// Appearance panel: one place for themes, your own colours, text and feel.
// Opens from the moon button in the header (or from Settings > Appearance).
import { h, clear } from '../js/dom.js';
import { icon } from './icons.js';
import { getSettings, saveSettings } from '../js/store.js';
import { themeChooser, PALETTES, paletteById, isDarkNow, contrast, readableOn, mixHex } from './themeChooser.js';
import { speak } from '../services/speechService.js';

const FONTS = [['system', 'Default'], ['serif', 'Serif'], ['rounded', 'Rounded'], ['naskh', 'Naskh'], ['mono', 'Mono']];
const AR_FONTS = [['system', 'Default'], ['naskh', 'Naskh'], ['classic', 'Classic'], ['sans', 'Modern']];
const RADII = [['square', 'Square'], ['soft', 'Soft'], ['balanced', 'Balanced'], ['round', 'Round']];
const DENSITY = [['compact', 'Compact'], ['cozy', 'Comfortable'], ['roomy', 'Roomy']];
const ACCENTS = ['#2f5bd8', '#0e7490', '#0f766e', '#2f7d4f', '#6d28d9', '#86198f', '#be185d', '#c2410c', '#b45309', '#374151'];

export function mountThemePicker(applyTheme) {
  const bar = document.querySelector('.topbar'); const anchor = bar?.querySelector('a[href="#/settings"]');
  if (!bar || !anchor || document.getElementById('theme-btn')) return;
  const btn = h('button', { id: 'theme-btn', type: 'button', class: 'icon-btn', 'aria-label': 'Appearance: themes, colours, text', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('palette'));
  const body = h('div', { class: 'ap-body' });
  const tabs = h('div', { class: 'ap-tabs', role: 'tablist', 'aria-label': 'Appearance sections' });
  const title = h('h2', { class: 'ap-title' }, [icon('palette'), 'Appearance']);
  const panel = h('div', { class: 'ap-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Appearance' },
    h('div', { class: 'ap-head' }, title, h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn small', onclick: () => resetAll(), title: 'Back to the default look' }, 'Reset'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close appearance', onclick: () => close() }, icon('x')))),
    tabs, body);
  const overlay = h('div', { class: 'ap-overlay', hidden: true, onclick: (e) => { if (e.target === overlay) close(); } }, panel);

  let tab = 'theme';
  const TABS = [['theme', 'Themes', 'palette'], ['colors', 'My colours', 'sliders'], ['text', 'Text & feel', 'type']];

  async function resetAll() {
    await saveSettings({ palette: 'blue', theme: 'auto', font: 'system', fontAr: 'system', fs: 100, radius: 'balanced', density: 'cozy', motion: 'on', custom: null });
    await applyTheme(); await draw();
  }

  async function draw() {
    const s = await getSettings();
    clear(tabs);
    for (const [id, label, ic] of TABS) tabs.append(h('button', {
      type: 'button', class: 'ap-tab', role: 'tab', 'aria-selected': tab === id, onclick: async () => { tab = id; await draw(); }
    }, [icon(ic), h('span', {}, label)]));
    clear(body);
    if (tab === 'theme') drawTheme(s); else if (tab === 'colors') drawColors(s); else drawText(s);
  }

  /* ----- themes ----- */
  function drawTheme(s) {
    const modeSeg = h('div', { class: 'ap-seg', role: 'group', 'aria-label': 'Light or dark' },
      [['auto', 'Auto', 'clock'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([v, l, ic]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': (s.theme || 'auto') === v,
        onclick: async () => { await saveSettings({ theme: v }); await applyTheme(); await draw(); }
      }, [icon(ic), h('span', {}, l)])));
    const chooser = themeChooser({
      get: () => ({ palette: s.palette || 'blue', mode: s.theme }),
      onPick: async (id) => { await saveSettings({ palette: id }); await applyTheme(); }
    });
    body.append(
      h('p', { class: 'ap-lead' }, 'Pick the look of the whole app. Every theme has a light and a dark version.'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Mode'), modeSeg),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Colour theme · ' + PALETTES.length + ' themes'), chooser));
  }

  /* ----- custom colours ----- */
  function drawColors(s) {
    const dark = isDarkNow(s.theme);
    const base = paletteById(s.palette === 'custom' ? 'blue' : s.palette);
    const cur = s.custom || (dark ? base.d : base.l);
    const on = s.palette === 'custom';
    const c = { p: cur.p, bg: cur.bg, text: cur.text };
    const preview = h('div', { class: 'ap-preview' });
    const meter = h('div', { class: 'ap-meter', role: 'status', 'aria-live': 'polite' });
    const paint = () => {
      preview.setAttribute('style', `--pv-bg:${c.bg};--pv-p:${c.p};--pv-text:${c.text};--pv-on:${readableOn(c.p)}`);
      preview.replaceChildren(
        h('div', { class: 'ap-pv-bar' }, h('span', { class: 'ap-pv-logo' }, 'كلمة'), h('span', { class: 'ap-pv-pill' }, 'New')),
        h('div', { class: 'ap-pv-card' }, h('strong', {}, 'Improve'), h('span', { class: 'ap-pv-ar' }, 'يُحسِّن'), h('span', { class: 'ap-pv-line' }), h('span', { class: 'ap-pv-line short' })),
        h('div', { class: 'ap-pv-btn' }, 'Start practice'));
      const ct = contrast(c.text, c.bg), ca = contrast(c.p, c.bg);
      const word = (v) => (v >= 7 ? 'excellent' : v >= 4.5 ? 'good' : v >= 3 ? 'low' : 'too low');
      clear(meter);
      meter.append(
        h('span', { class: 'ap-meter-item ' + (ct >= 4.5 ? 'ok' : 'warn') }, `Text on background ${ct}:1 · ${word(ct)}`),
        h('span', { class: 'ap-meter-item ' + (ca >= 3 ? 'ok' : 'warn') }, `Accent on background ${ca}:1 · ${word(ca)}`));
    };
    const setKey = async (k, v) => {
      c[k] = v;
      await saveSettings({ palette: 'custom', custom: { p: c.p, bg: c.bg, text: c.text } });
      await applyTheme(); paint();
    };
    const picker = (key, label) => h('label', { class: 'ap-color' },
      h('input', { type: 'color', value: c[key], 'aria-label': label + ' colour', oninput: (e) => setKey(key, e.target.value) }),
      h('span', { class: 'ap-color-txt' }, h('b', {}, label), h('span', { class: 'muted small' }, c[key].toUpperCase())));
    const sw = h('div', { class: 'ap-swatches' }, ACCENTS.map((col) => h('button', {
      type: 'button', class: 'ap-swatch', style: `background:${col}`, 'aria-label': 'Accent ' + col,
      onclick: async () => { c.p = col; await setKey('p', col); await draw(); }
    })));
    body.append(
      h('p', { class: 'ap-lead' }, 'Use your own three colours instead of a ready theme. The app works out the rest (cards, borders, muted text) from them.'),
      h('div', { class: 'ap-field' },
        h('button', { type: 'button', class: 'ap-toggle' + (on ? ' on' : ''), 'aria-pressed': on, onclick: async () => {
          if (on) { await saveSettings({ palette: 'blue' }); } else { await saveSettings({ palette: 'custom', custom: { p: c.p, bg: c.bg, text: c.text } }); }
          await applyTheme(); await draw();
        } }, [h('span', { class: 'ap-switch', 'aria-hidden': 'true' }), h('span', {}, on ? 'Using my own colours' : 'Use my own colours')])),
      preview, meter,
      h('div', { class: 'ap-colors' }, picker('p', 'Accent'), picker('bg', 'Background'), picker('text', 'Text')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Quick accent colours'), sw),
      h('p', { class: 'muted small' }, 'Tip: keep the text dark on a light background, or light on a dark background. The reading above tells you if it is easy to read.'));
    paint();
  }

  /* ----- text and feel ----- */
  function drawText(s) {
    const seg = (key, items, label) => h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, label),
      h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': label }, items.map(([v, l]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': String(s[key] ?? items[0][0]) === String(v),
        onclick: async () => { await saveSettings({ [key]: v }); await applyTheme(); await draw(); }
      }, l))));
    const sizeLabel = h('b', {}, (+s.fs || 100) + '%');
    const slider = h('input', { type: 'range', min: 85, max: 140, step: 5, value: +s.fs || 100, class: 'ap-range', 'aria-label': 'Text size' });
    slider.addEventListener('input', async () => { sizeLabel.textContent = slider.value + '%'; await saveSettings({ fs: +slider.value }); await applyTheme(); });
    const sample = h('div', { class: 'ap-sample' }, h('span', { class: 'lbl' }, 'Preview'), h('p', { class: 'ap-sample-word' }, 'Improve · يُحسِّن'), h('p', { class: 'muted' }, 'She worked hard to improve her English.'));
    body.append(
      h('p', { class: 'ap-lead' }, 'Text, spacing and motion. These apply everywhere in the app.'),
      seg('font', FONTS, 'Font'),
      seg('fontAr', AR_FONTS, 'Arabic font'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Text size'), h('div', { class: 'ap-size' }, slider, sizeLabel)),
      seg('radius', RADII, 'Corners'),
      seg('density', DENSITY, 'Spacing'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Animation'),
        h('div', { class: 'ap-seg', role: 'group', 'aria-label': 'Animation' }, [['on', 'On'], ['off', 'Off']].map(([v, l]) => h('button', {
          type: 'button', class: 'ap-opt', 'aria-pressed': (s.motion || 'on') === v,
          onclick: async () => { await saveSettings({ motion: v }); await applyTheme(); await draw(); }
        }, l)))),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'Pronunciation voice'), h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': 'Accent' },
        [['us', 'American'], ['uk', 'British'], ['au', 'Australian'], ['in', 'Indian']].map(([v, l]) => h('button', {
          type: 'button', class: 'ap-opt', 'aria-pressed': (s.accent || 'us') === v,
          onclick: async () => { await saveSettings({ accent: v }); speak('hello', v, {}); await draw(); }
        }, l)))),
      sample);
  }

  /* ----- open / close ----- */
  function open() { overlay.hidden = false; btn.setAttribute('aria-expanded', 'true'); document.body.classList.add('sheet-open'); draw(); setTimeout(() => panel.querySelector('.ap-tab')?.focus(), 40); }
  function close() { overlay.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.body.classList.remove('sheet-open'); btn.focus({ preventScroll: true }); }
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (overlay.hidden) open(); else close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
  window.addEventListener('hashchange', () => { if (!overlay.hidden) close(); });
  bar.prepend(btn); document.body.append(overlay);
  window.__openAppearance = open;
}
