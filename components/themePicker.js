// Appearance panel: one place for themes, your own colours, text and feel.
// Opens from the moon button in the header (or from Settings > Appearance).
import { h, clear } from '../js/dom.js';
import { icon } from './icons.js';
import { getSettings, saveSettings } from '../js/store.js';
import { themeChooser, PALETTES, paletteById, isDarkNow, contrast, readableOn, mixHex } from './themeChooser.js';
import { speak } from '../services/speechService.js';

const FONTS = [['system', 'الافتراضي'], ['serif', 'مشطوف'], ['rounded', 'مدور'], ['naskh', 'نسخ'], ['mono', 'ثابت']];
const AR_FONTS = [['system', 'الافتراضي'], ['naskh', 'نسخ'], ['classic', 'كلاسيكي'], ['sans', 'حديث']];
const RADII = [['square', 'مربع'], ['soft', 'ناعم'], ['balanced', 'متوازن'], ['round', 'مدور']];
const DENSITY = [['compact', 'مضغوط'], ['cozy', 'مريح'], ['roomy', 'واسع']];
const ACCENTS = ['#2f5bd8', '#0e7490', '#0f766e', '#2f7d4f', '#6d28d9', '#86198f', '#be185d', '#c2410c', '#b45309', '#374151'];

export function mountThemePicker(applyTheme) {
  const bar = document.querySelector('.topbar'); const anchor = bar?.querySelector('a[href="#/settings"]');
  if (!bar || !anchor || document.getElementById('theme-btn')) return;
  const btn = h('button', { id: 'theme-btn', type: 'button', class: 'icon-btn', 'aria-label': 'المظهر: ثيمات وألوان وخط', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('palette'));
  const body = h('div', { class: 'ap-body' });
  const tabs = h('div', { class: 'ap-tabs', role: 'tablist', 'aria-label': 'أقسام المظهر' });
  const title = h('h2', { class: 'ap-title' }, [icon('palette'), 'المظهر']);
  const panel = h('div', { class: 'ap-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'المظهر' },
    h('div', { class: 'ap-head' }, title, h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn small', onclick: () => resetAll(), title: 'رجّع الشكل الافتراضي' }, 'رجّع'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'اقفل المظهر', onclick: () => close() }, icon('x')))),
    tabs, body);
  const overlay = h('div', { class: 'ap-overlay', hidden: true, onclick: (e) => { if (e.target === overlay) close(); } }, panel);

  let tab = 'theme';
  const TABS = [['theme', 'الثيمات', 'palette'], ['colors', 'ألواني', 'sliders'], ['text', 'الخط والإحساس', 'type']];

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
    const modeSeg = h('div', { class: 'ap-seg', role: 'group', 'aria-label': 'فاتح ولا غامق' },
      [['auto', 'تلقائي', 'clock'], ['light', 'فاتح', 'sun'], ['dark', 'غامق', 'moon']].map(([v, l, ic]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': (s.theme || 'auto') === v,
        onclick: async () => { await saveSettings({ theme: v }); await applyTheme(); await draw(); }
      }, [icon(ic), h('span', {}, l)])));
    const chooser = themeChooser({
      get: () => ({ palette: s.palette || 'blue', mode: s.theme }),
      onPick: async (id) => { await saveSettings({ palette: id }); await applyTheme(); }
    });
    body.append(
      h('p', { class: 'ap-lead' }, 'اختار شكل التطبيق كله. كل ثيم ليه نسخة فاتحة ونسخة غامقة.'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'الوضع'), modeSeg),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'الثيم · ' + PALETTES.length + ' ثيم'), chooser));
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
        h('div', { class: 'ap-pv-bar' }, h('span', { class: 'ap-pv-logo' }, 'كلمة'), h('span', { class: 'ap-pv-pill' }, 'جديد')),
        h('div', { class: 'ap-pv-card' }, h('strong', {}, 'Improve'), h('span', { class: 'ap-pv-ar' }, 'يُحسِّن'), h('span', { class: 'ap-pv-line' }), h('span', { class: 'ap-pv-line short' })),
        h('div', { class: 'ap-pv-btn' }, 'ابدأ التمرين'));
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
      type: 'button', class: 'ap-swatch', style: `background:${col}`, 'aria-label': 'لون ' + col,
      onclick: async () => { c.p = col; await setKey('p', col); await draw(); }
    })));
    body.append(
      h('p', { class: 'ap-lead' }, 'استخدم تلات ألوان من عندك بدل ثيم جاهز. التطبيق بيطلع منهم الباقي (الكروت والحدود والنص الباهت).'),
      h('div', { class: 'ap-field' },
        h('button', { type: 'button', class: 'ap-toggle' + (on ? ' on' : ''), 'aria-pressed': on, onclick: async () => {
          if (on) { await saveSettings({ palette: 'blue' }); } else { await saveSettings({ palette: 'custom', custom: { p: c.p, bg: c.bg, text: c.text } }); }
          await applyTheme(); await draw();
        } }, [h('span', { class: 'ap-switch', 'aria-hidden': 'true' }), h('span', {}, on ? 'بستخدم ألواني' : 'استخدم ألواني')])),
      preview, meter,
      h('div', { class: 'ap-colors' }, picker('p', 'اللون الأساسي'), picker('bg', 'الخلفية'), picker('text', 'النص')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'ألوان سريعة'), sw),
      h('p', { class: 'muted small' }, 'نصيحة: خلي النص غامق على خلفية فاتحة، أو فاتح على خلفية غامقة. القراية فوق بتقولك لو سهل يتقري.'));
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
    const slider = h('input', { type: 'range', min: 85, max: 140, step: 5, value: +s.fs || 100, class: 'ap-range', 'aria-label': 'حجم الخط' });
    slider.addEventListener('input', async () => { sizeLabel.textContent = slider.value + '%'; await saveSettings({ fs: +slider.value }); await applyTheme(); });
    const sample = h('div', { class: 'ap-sample' }, h('span', { class: 'lbl' }, 'معاينة'), h('p', { class: 'ap-sample-word' }, 'Improve · يُحسِّن'), h('p', { class: 'muted' }, 'She worked hard to improve her English.'));
    body.append(
      h('p', { class: 'ap-lead' }, 'الخط والمسافات والحركة. كلها بتتطبق على التطبيق كله.'),
      seg('font', FONTS, 'الخط'),
      seg('fontAr', AR_FONTS, 'الخط العربي'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'حجم الخط'), h('div', { class: 'ap-size' }, slider, sizeLabel)),
      seg('radius', RADII, 'الزوايا'),
      seg('density', DENSITY, 'المسافات'),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'الحركة'),
        h('div', { class: 'ap-seg', role: 'group', 'aria-label': 'الحركة' }, [['on', 'تشغيل'], ['off', 'إيقاف']].map(([v, l]) => h('button', {
          type: 'button', class: 'ap-opt', 'aria-pressed': (s.motion || 'on') === v,
          onclick: async () => { await saveSettings({ motion: v }); await applyTheme(); await draw(); }
        }, l)))),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, 'صوت النطق'), h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': 'اللهجة' },
        [['us', 'أمريكي'], ['uk', 'بريطاني'], ['au', 'أسترالي'], ['in', 'هندي']].map(([v, l]) => h('button', {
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
