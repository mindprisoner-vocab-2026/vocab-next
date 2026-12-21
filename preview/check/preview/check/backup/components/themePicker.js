// Appearance panel: one place for themes, your own colours, text and feel.
// Opens from the moon button in the header (or from Settings > Appearance).
import { h, clear } from '../js/dom.js';
import { icon } from './icons.js';
import { getSettings, saveSettings } from '../js/store.js';
import { themeChooser, PALETTES, paletteById, isDarkNow, contrast, readableOn, mixHex } from './themeChooser.js';
import { PRESETS, presetById, currentPreset, applyPreset, presetPreview, ICON_STYLES, BACKGROUNDS, TX_STYLES } from './themes.js';
import { speak } from '../services/speechService.js';
import { t as tr, num } from '../js/i18n.js';

const FONTS = [['system', 'font.system'], ['serif', 'font.serif'], ['rounded', 'font.rounded'], ['naskh', 'font.naskh'], ['mono', 'font.mono']];
// أطقم خطوط: بتظبط خط الواجهة والخط العربي مع بعض بضغطة واحدة (الفردي تحت لسه شغال للتخصيص).
// كل طقم = خط للعناوين + خط للنص، والاتنين فيهم عربي وإنجليزي مع بعض.
// font/fontAr = النص، fontHead/fontArHead = العناوين.
const FONT_SETS = [
  ['system', 'ap.fontset_system', { font: 'system', fontAr: 'system', fontHead: 'system', fontArHead: 'system' }],
  ['naskh', 'ap.fontset_naskh', { font: 'system', fontAr: 'system', fontHead: 'naskh', fontArHead: 'naskh' }],
  ['classic', 'ap.fontset_classic', { font: 'serif', fontAr: 'naskh', fontHead: 'serif', fontArHead: 'classic' }],
  ['modern', 'ap.fontset_modern', { font: 'rounded', fontAr: 'sans', fontHead: 'rounded', fontArHead: 'sans' }],
];
const AR_FONTS = [['system', 'fontAr.system'], ['naskh', 'fontAr.naskh'], ['classic', 'fontAr.classic'], ['sans', 'fontAr.sans']];
const RADII = [['square', 'radius.square'], ['soft', 'radius.soft'], ['balanced', 'radius.balanced'], ['round', 'radius.round']];
const DENSITY = [['compact', 'density.compact'], ['cozy', 'density.cozy'], ['roomy', 'density.roomy']];
const ACCENTS = ['#2f5bd8', '#0e7490', '#0f766e', '#2f7d4f', '#6d28d9', '#86198f', '#be185d', '#c2410c', '#b45309', '#374151'];

export function mountThemePicker(applyTheme) {
  const bar = document.querySelector('.topbar'); const anchor = bar?.querySelector('a[href="#/settings"]');
  if (!bar || !anchor || document.getElementById('theme-btn')) return;
  const btn = h('button', { id: 'theme-btn', type: 'button', class: 'icon-btn', 'aria-label': tr('ap.btn_aria'), 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('palette'));
  const body = h('div', { class: 'ap-body' });
  const tabs = h('div', { class: 'ap-tabs', role: 'tablist', 'aria-label': tr('ap.tabs_aria') });
  const title = h('h2', { class: 'ap-title' }, [icon('palette'), tr('ap.title')]);
  const resetBtn = h('button', { type: 'button', class: 'btn small', onclick: () => resetAll(), title: tr('ap.reset_aria') }, tr('ap.reset'));
  const closeBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('ap.close_aria'), onclick: () => close() }, icon('x'));
  const panel = h('div', { class: 'ap-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('ap.title') },
    h('div', { class: 'ap-head' }, title, h('div', { class: 'row gap' }, resetBtn, closeBtn)),
    tabs, body);
  // الشيت بيتبني مرة واحدة وقت الإقلاع، ساعات قبل ما قاموس الترجمة الكامل يوصل. أي مفتاح ناقص
  // بيبان خام (زي ap.title) ومش بيتصلّح لوحده زي الصفحات — فبنعيد تسمية العنوان والزرار والـaria-labels
  // أول ما القاموس الكامل يوصل، وبنعيد رسم التابات/المحتوى لو الشيت مفتوح.
  const relabel = () => {
    try {
      btn.setAttribute('aria-label', tr('ap.btn_aria'));
      tabs.setAttribute('aria-label', tr('ap.tabs_aria'));
      panel.setAttribute('aria-label', tr('ap.title'));
      title.replaceChildren(icon('palette'), document.createTextNode(tr('ap.title')));
      resetBtn.textContent = tr('ap.reset'); resetBtn.title = tr('ap.reset_aria');
      closeBtn.setAttribute('aria-label', tr('ap.close_aria'));
      if (!overlay.hidden) draw();
    } catch { /* ignore */ }
  };
  document.addEventListener('i18n:full', relabel);
  const overlay = h('div', { class: 'ap-overlay', hidden: true, onclick: (e) => { if (e.target === overlay) close(); } }, panel);

  let tab = 'presets';
  const TABS = [['presets', 'ap.tab.presets', 'sparkles'], ['theme', 'ap.tab.theme', 'palette'], ['colors', 'ap.tab.colors', 'sliders'], ['text', 'ap.tab.text', 'type']];

  async function resetAll() {
    await saveSettings({ palette: 'blue', theme: 'auto', font: 'system', fontAr: 'system', fs: 100, radius: 'balanced', density: 'cozy', motion: 'on', custom: null, preset: '', icons: 'line', bg: 'none', tx: 'smooth', fontSet: 'system' });
    await applyTheme(); await draw();
  }

  async function draw() {
    const s = await getSettings();
    clear(tabs);
    for (const [id, label, ic] of TABS) tabs.append(h('button', {
      type: 'button', class: 'ap-tab', role: 'tab', 'aria-selected': tab === id, onclick: async () => { tab = id; await draw(); }
    }, [icon(ic), h('span', {}, tr(label))]));
    clear(body);
    if (tab === 'presets') drawPresets(s); else if (tab === 'theme') drawTheme(s); else if (tab === 'colors') drawColors(s); else drawText(s);
  }

  /* ----- أطقم كاملة ----- */
  function drawPresets(s) {
    const cur = currentPreset(s);
    const motionOn = (s.motion || 'on') !== 'off';
    const grid = h('div', { class: 'preset-grid', role: 'radiogroup', 'aria-label': tr('ap.presets_aria') });
    for (const p of PRESETS) {
      const on = cur === p.id;
      grid.append(h('button', {
        type: 'button', class: 'preset-card' + (on ? ' on' : ''), role: 'radio', 'aria-checked': on,
        'aria-label': tr('preset.' + p.id + '.name') + ' — ' + tr('preset.' + p.id + '.desc'),
        onclick: async () => { await applyPreset(p, saveSettings, applyTheme); await draw(); },
      },
        presetPreview(p, s.theme),
        h('span', { class: 'preset-name' }, h('b', {}, tr('preset.' + p.id + '.name')),
          p.live ? h('span', { class: 'preset-live' }, tr('ap.live_badge')) : null,
          on ? h('span', { class: 'preset-on', 'aria-hidden': 'true' }, icon('check')) : null),
        h('span', { class: 'preset-desc' }, tr('preset.' + p.id + '.desc'))));
    }
    const seg = (key, items, label) => h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, label),
      h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': label }, items.map(([v, l]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': String(s[key] ?? items[0][0]) === String(v),
        onclick: async () => { await saveSettings({ [key]: v }); await applyTheme(); await draw(); },
      }, tr(l)))));
    // شارة «معدّل» + رجّع لطقم: الطقم افتراضات بس، وأي تعديل بعده بيبان فورًا.
    const applied = presetById(s.preset);
    const dirty = !!applied && cur !== applied.id;
    const stateRow = h('div', { class: 'row between preset-state' },
      dirty
        ? h('span', { class: 'preset-dirty' }, tr('ap.preset_edited', { name: tr('preset.' + applied.id + '.name') }))
        : h('span', { class: 'muted small' }, cur ? tr('ap.preset_clean', { name: tr('preset.' + cur + '.name') }) : tr('ap.preset_none')),
      dirty ? h('button', { type: 'button', class: 'btn small', onclick: async () => { await applyPreset(applied, saveSettings, applyTheme); await draw(); } }, tr('ap.preset_revert')) : null);
    // أطقمي: لحد ٥ تركيبات محفوظة على الجهاز، باسم ومسح وتغيير اسم.
    const mine = Array.isArray(s.myThemes) ? s.myThemes : [];
    const STYLE_KEYS = ['theme', 'palette', 'custom', 'radius', 'density', 'fontSet', 'font', 'fontAr', 'fontHead', 'fontArHead', 'fs', 'icons', 'bg', 'tx', 'motion'];
    const snapshot = () => { const cfg = {}; for (const k of STYLE_KEYS) if (s[k] !== undefined) cfg[k] = s[k]; return cfg; };
    const myWrap = h('div', { class: 'my-themes' });
    for (const t of mine) {
      myWrap.append(h('div', { class: 'my-card' },
        h('button', { type: 'button', class: 'btn small primary', onclick: async () => { await saveSettings({ ...t.cfg, preset: '', myId: t.id }); await applyTheme(); await draw(); } }, tr('ap.my_apply')),
        h('span', { class: 'my-name' }, t.name),
        h('button', {
          type: 'button', class: 'icon-btn small', 'aria-label': tr('ap.my_rename'), title: tr('ap.my_rename'), onclick: async () => {
            const n = window.prompt(tr('ap.my_name_ph'), t.name); if (n == null) return;
            const name = String(n).trim().slice(0, 24); if (!name) return;
            await saveSettings({ myThemes: mine.map((x) => (x.id === t.id ? { ...x, name } : x)) }); await draw();
          },
        }, icon('edit')),
        h('button', {
          type: 'button', class: 'icon-btn small', 'aria-label': tr('ap.my_delete'), title: tr('ap.my_delete'), onclick: async () => {
            await saveSettings({ myThemes: mine.filter((x) => x.id !== t.id) }); await draw();
          },
        }, icon('trash'))));
    }
    const nameInput = h('input', { type: 'text', class: 'input', maxlength: '24', placeholder: tr('ap.my_name_ph'), 'aria-label': tr('ap.my_name_ph') });
    const saveRow = h('div', { class: 'row gap' }, nameInput,
      h('button', {
        type: 'button', class: 'btn small', onclick: async () => {
          const name = String(nameInput.value || '').trim().slice(0, 24);
          if (!name) { nameInput.focus(); return; }
          if (mine.length >= 5) { nameInput.value = ''; nameInput.placeholder = tr('ap.my_full'); return; }
          await saveSettings({ myThemes: [...mine, { id: 'm' + Date.now(), name, cfg: snapshot() }] }); await draw();
        },
      }, tr('ap.my_save')));

    body.append(
      h('p', { class: 'ap-lead' }, tr('ap.presets_lead')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.motion_lead')),
        h('button', {
          type: 'button', class: 'ap-toggle' + (motionOn ? ' on' : ''), 'aria-pressed': motionOn,
          onclick: async () => { await saveSettings({ motion: motionOn ? 'off' : 'on' }); await applyTheme(); await draw(); },
        }, [h('span', { class: 'ap-switch', 'aria-hidden': 'true' }), h('span', {}, tr(motionOn ? 'ap.motion_on' : 'ap.motion_off'))])),
      stateRow,
      grid,
      seg('icons', ICON_STYLES.map((v) => [v, 'icon.' + v]), tr('ap.icons')),
      seg('bg', BACKGROUNDS.map((v) => [v, 'bg.' + v]), tr('ap.bg')),
      seg('tx', Object.keys(TX_STYLES).map((v) => [v, 'tx.' + v]), tr('ap.tx')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.my_themes')), myWrap, saveRow));
  }

  /* ----- themes ----- */
  function drawTheme(s) {
    const modeSeg = h('div', { class: 'ap-seg', role: 'group', 'aria-label': tr('ap.mode_aria') },
      [['auto', 'mode.auto', 'clock'], ['light', 'mode.light', 'sun'], ['dark', 'mode.dark', 'moon']].map(([v, l, ic]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': (s.theme || 'auto') === v,
        onclick: async () => { await saveSettings({ theme: v }); await applyTheme(); await draw(); }
      }, [icon(ic), h('span', {}, tr(l))])));
    const chooser = themeChooser({
      get: () => ({ palette: s.palette || 'blue', mode: s.theme }),
      onPick: async (id) => { await saveSettings({ palette: id }); await applyTheme(); }
    });
    body.append(
      h('p', { class: 'ap-lead' }, tr('ap.theme_lead')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.mode')), modeSeg),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.theme_count', { n: PALETTES.length })), chooser));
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
        h('div', { class: 'ap-pv-bar' }, h('span', { class: 'ap-pv-logo' }, tr('app.name')), h('span', { class: 'ap-pv-pill' }, tr('common.new'))),
        h('div', { class: 'ap-pv-card' }, h('strong', {}, 'Improve'), h('span', { class: 'ap-pv-ar' }, tr('ap.pv_word')), h('span', { class: 'ap-pv-line' }), h('span', { class: 'ap-pv-line short' })),
        h('div', { class: 'ap-pv-btn' }, tr('ap.pv_start')));
      const ct = contrast(c.text, c.bg), ca = contrast(c.p, c.bg);
      const word = (v) => tr(v >= 7 ? 'ap.ct.excellent' : v >= 4.5 ? 'ap.ct.good' : v >= 3 ? 'ap.ct.low' : 'ap.ct.toolow');
      clear(meter);
      meter.append(
        h('span', { class: 'ap-meter-item ' + (ct >= 4.5 ? 'ok' : 'warn') }, tr('ap.meter_text', { r: num(ct), w: word(ct) })),
        h('span', { class: 'ap-meter-item ' + (ca >= 3 ? 'ok' : 'warn') }, tr('ap.meter_accent', { r: num(ca), w: word(ca) })));
    };
    const setKey = async (k, v) => {
      c[k] = v;
      await saveSettings({ palette: 'custom', custom: { p: c.p, bg: c.bg, text: c.text } });
      await applyTheme(); paint();
    };
    const picker = (key, label) => h('label', { class: 'ap-color' },
      h('input', { type: 'color', value: c[key], 'aria-label': tr('ap.color_aria', { name: label }), oninput: (e) => setKey(key, e.target.value) }),
      h('span', { class: 'ap-color-txt' }, h('b', {}, label), h('span', { class: 'muted small' }, c[key].toUpperCase())));
    const sw = h('div', { class: 'ap-swatches' }, ACCENTS.map((col) => h('button', {
      type: 'button', class: 'ap-swatch', style: `background:${col}`, 'aria-label': tr('ap.swatch_aria', { c: col }),
      onclick: async () => { c.p = col; await setKey('p', col); await draw(); }
    })));
    body.append(
      h('p', { class: 'ap-lead' }, tr('ap.colors_lead')),
      h('div', { class: 'ap-field' },
        h('button', { type: 'button', class: 'ap-toggle' + (on ? ' on' : ''), 'aria-pressed': on, onclick: async () => {
          if (on) { await saveSettings({ palette: 'blue' }); } else { await saveSettings({ palette: 'custom', custom: { p: c.p, bg: c.bg, text: c.text } }); }
          await applyTheme(); await draw();
        } }, [h('span', { class: 'ap-switch', 'aria-hidden': 'true' }), h('span', {}, tr(on ? 'ap.custom_on' : 'ap.custom_off'))])),
      preview, meter,
      h('div', { class: 'ap-colors' }, picker('p', tr('ap.color_p')), picker('bg', tr('ap.color_bg')), picker('text', tr('ap.color_text'))),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.quick')), sw),
      h('p', { class: 'muted small' }, tr('ap.colors_hint')));
    paint();
  }

  /* ----- text and feel ----- */
  function drawText(s) {
    const seg = (key, items, label) => h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, label),
      h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': label }, items.map(([v, l]) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': String(s[key] ?? items[0][0]) === String(v),
        onclick: async () => { await saveSettings({ [key]: v }); await applyTheme(); await draw(); }
      }, tr(l)))));
    const sizeLabel = h('b', {}, num(+s.fs || 100) + '%');
    const slider = h('input', { type: 'range', min: 85, max: 140, step: 5, value: +s.fs || 100, class: 'ap-range', 'aria-label': tr('ap.size') });
    slider.addEventListener('input', async () => { sizeLabel.textContent = num(slider.value) + '%'; await saveSettings({ fs: +slider.value }); await applyTheme(); });
    const sample = h('div', { class: 'ap-sample' }, h('span', { class: 'lbl' }, tr('ap.sample')), h('p', { class: 'ap-sample-word' }, 'Improve · ' + tr('ap.pv_word')), h('p', { class: 'muted' }, 'She worked hard to improve her English.'));
    body.append(
      h('p', { class: 'ap-lead' }, tr('ap.text_lead')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.fontset')),
        h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': tr('ap.fontset') }, FONT_SETS.map(([id, lbl, pair]) => h('button', {
          type: 'button', class: 'ap-opt',
          'aria-pressed': (String(s.font || 'system') === pair.font && String(s.fontAr || 'system') === pair.fontAr && String(s.fontHead || s.font || 'system') === pair.fontHead && String(s.fontArHead || s.fontAr || 'system') === pair.fontArHead),
          onclick: async () => { await saveSettings({ font: pair.font, fontAr: pair.fontAr, fontHead: pair.fontHead, fontArHead: pair.fontArHead }); await applyTheme(); await draw(); }
        }, tr(lbl))))),
      seg('font', FONTS, tr('ap.font')),
      seg('fontAr', AR_FONTS, tr('ap.font_ar')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.size')), h('div', { class: 'ap-size' }, slider, sizeLabel)),
      seg('radius', RADII, tr('ap.radius')),
      seg('density', DENSITY, tr('ap.density')),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.motion')),
        h('div', { class: 'ap-seg', role: 'group', 'aria-label': tr('ap.motion') }, [['on', 'motion.on'], ['off', 'motion.off']].map(([v, l]) => h('button', {
          type: 'button', class: 'ap-opt', 'aria-pressed': (s.motion || 'on') === v,
          onclick: async () => { await saveSettings({ motion: v }); await applyTheme(); await draw(); }
        }, tr(l))))),
      h('div', { class: 'ap-field' }, h('span', { class: 'lbl' }, tr('ap.voice')), h('div', { class: 'ap-seg wrap', role: 'group', 'aria-label': tr('ap.accent_aria') },
        [['us', 'accent.us'], ['uk', 'accent.uk'], ['au', 'accent.au']].map(([v, l]) => h('button', {
          type: 'button', class: 'ap-opt', 'aria-pressed': (s.accent || 'us') === v,
          onclick: async () => { await saveSettings({ accent: v }); speak('hello', v, {}); await draw(); }
        }, tr(l))))),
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
