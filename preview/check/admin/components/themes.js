// أطقم كاملة: كل طقم بيغيّر مع بعضه الألوان + شكل الزوايا + كثافة المسافات + الخطوط + شكل الأيقونات + خلفية فيها حركة + سرعة الانتقالات.
// الطقم بيتطبّق كله بضغطة واحدة، وكل حاجة فيه تتعدّل لوحده من بانل التخصيص بعدها.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { PALETTES, paletteById, isDarkNow, readableOn } from './themeChooser.js';
import { t as tr } from '../js/i18n.js';

// نفس أطقم الخطوط اللي في بانل التخصيص (نسخة هنا عشان مايبقاش فيه استيراد دائري).
export const FONT_SETS = {
  system: { font: 'system', fontAr: 'system', fontHead: 'system', fontArHead: 'system' },
  naskh: { font: 'system', fontAr: 'system', fontHead: 'naskh', fontArHead: 'naskh' },
  classic: { font: 'serif', fontAr: 'naskh', fontHead: 'serif', fontArHead: 'classic' },
  modern: { font: 'rounded', fontAr: 'sans', fontHead: 'rounded', fontArHead: 'sans' },
};
export const ICON_STYLES = ['line', 'bold', 'duotone'];
export const BACKGROUNDS = ['none', 'paper', 'mesh', 'stars', 'aurora', 'waves', 'northern', 'silk', 'bokeh'];
export const TX_STYLES = {
  calm: { dur: '180ms', ease: 'ease-out' },
  smooth: { dur: '240ms', ease: 'cubic-bezier(.2,.7,.3,1)' },
  glide: { dur: '380ms', ease: 'cubic-bezier(.16,.8,.24,1)' },
  snap: { dur: '110ms', ease: 'cubic-bezier(.2,.9,.2,1)' },
};
export const RADIUS_PX = { square: 4, soft: 12, balanced: 18, round: 26 };

export const PRESETS = [
  { id: 'calm', pal: 'blue', mode: '', radius: 'balanced', density: 'cozy', fontSet: 'system', icons: 'line', bg: 'none', tx: 'smooth' },
  { id: 'aurora', pal: 'violet', mode: '', radius: 'round', density: 'cozy', fontSet: 'modern', icons: 'duotone', bg: 'aurora', tx: 'glide', live: true },
  { id: 'paper', pal: 'sand', mode: 'light', radius: 'soft', density: 'roomy', fontSet: 'classic', icons: 'line', bg: 'paper', tx: 'calm' },
  { id: 'night', pal: 'midnight', mode: 'dark', radius: 'soft', density: 'cozy', fontSet: 'system', icons: 'bold', bg: 'stars', tx: 'glide', live: true },
  { id: 'mint', pal: 'mint', mode: 'light', radius: 'round', density: 'roomy', fontSet: 'modern', icons: 'duotone', bg: 'mesh', tx: 'smooth' },
  { id: 'ember', pal: 'ember', mode: '', radius: 'square', density: 'compact', fontSet: 'classic', icons: 'bold', bg: 'none', tx: 'snap' },
  { id: 'ocean', pal: 'ocean', mode: '', radius: 'soft', density: 'cozy', fontSet: 'system', icons: 'line', bg: 'waves', tx: 'smooth', live: true },
  { id: 'graphite', pal: 'graphite', mode: '', radius: 'square', density: 'compact', fontSet: 'system', icons: 'line', bg: 'none', tx: 'snap' },
];

export const presetById = (id) => PRESETS.find((p) => p.id === id) || null;
// الطقم الحالي = اللي كل مفاتيحه مطابقة للإعدادات. أي تعديل يدوي بيطلّعه من الطقم.
export function currentPreset(s) {
  const hit = PRESETS.find((p) => p.pal === (s.palette || 'blue') && p.radius === (s.radius || 'balanced')
    && p.icons === (s.icons || 'line') && p.bg === (s.bg || 'none') && p.tx === (s.tx || 'smooth')
    && p.density === (s.density || 'cozy') && p.fontSet === (s.fontSet || fontSetOf(s)));
  return hit ? hit.id : '';
}
function fontSetOf(s) {
  for (const [id, pair] of Object.entries(FONT_SETS)) {
    if ((s.font || 'system') === pair.font && (s.fontAr || 'system') === pair.fontAr
      && (s.fontHead || s.font || 'system') === pair.fontHead && (s.fontArHead || s.fontAr || 'system') === pair.fontArHead) return id;
  }
  return 'system';
}

// تطبيق الطقم كله مرة واحدة.
export async function applyPreset(p, save, apply) {
  const pair = FONT_SETS[p.fontSet] || FONT_SETS.system;
  await save({ preset: p.id, palette: p.pal, theme: p.mode || 'auto', radius: p.radius, density: p.density, icons: p.icons, bg: p.bg, tx: p.tx, fontSet: p.fontSet, ...pair });
  await apply();
}

// صورة صغيرة للطقم: نفس ألوانه وشكله وأيقوناته وخلفيته، عشان الاختيار يبان قبل ما يتطبّق.
export function presetPreview(p, mode) {
  const dark = isDarkNow(mode || p.mode || 'auto');
  const c = (paletteById(p.pal)[dark ? 'd' : 'l']);
  const ink = readableOn(c.p);
  const r = RADIUS_PX[p.radius] || 18;
  const wrap = h('div', { class: 'preset-prev', dir: 'ltr', 'aria-hidden': 'true', style: `background:${c.bg};border-color:${c.border}` });
  if (p.bg !== 'none') wrap.append(h('span', { class: 'pp-amb ' + 'amb-' + p.bg, style: `--pp-p:${c.p}` }));
  const bar = h('div', { class: 'pp-bar', style: `background:${c.surf};border-bottom:1px solid ${c.border}` });
  bar.append(h('span', { class: 'pp-logo', style: `background:${c.p}` }), h('span', { class: 'pp-line', style: `background:${c.text};opacity:.5;width:32%` }));
  const ic = h('span', { class: 'pp-icons pp-ic-' + p.icons, style: `color:${c.text}` });
  for (const n of ['star', 'volume', 'chart']) ic.append(icon(n));
  bar.append(ic);
  const card = h('div', { class: 'pp-card', style: `background:${c.surf};border:1px solid ${c.border};border-radius:${r}px` });
  card.append(h('span', { class: 'pp-title', style: `color:${c.p}` }, tr('app.name')),
    h('span', { class: 'pp-line', style: `background:${c.text};opacity:.45;width:78%` }),
    h('span', { class: 'pp-line', style: `background:${c.text};opacity:.24;width:52%` }));
  const row = h('div', { class: 'pp-row' },
    h('span', { class: 'pp-btn', style: `background:${c.p};color:${ink};border-radius:${Math.max(6, r - 8)}px` }, tr('nav.practice')),
    h('span', { class: 'pp-chip', style: `border:1px solid ${c.p};color:${c.p};border-radius:99px` }, tr('common.new')));
  wrap.append(bar, card, row);
  return wrap;
}
