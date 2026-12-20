// نافذة اختيار شكل المستند: افتراضي + ستة ثيمات. الاختيار بيتطبّق فورًا وبيتحفظ في الإعدادات.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { t } from '../js/i18n.js';
import { getSettings, saveSettings } from '../js/store.js';
import { DOC_THEMES, syncDocTheme } from '../js/docThemes.js';
import { worldSettings } from '../js/store.js';

export async function buildDocThemeList(routeName = 'scan') {
  const s = await getSettings(); const wde = worldSettings(s).world === 'de'; let cur = worldSettings(s).docTheme || 'default';
  const rows = [{ id: 'default', bg: 'var(--bg)', text: 'var(--text)', p: 'var(--primary)', border: 'var(--border)' }, ...DOC_THEMES.map((x) => ({ id: x.id, bg: x.bg, text: x.text, p: x.p, border: x.border, font: x.font }))];
  const list = h('div', { class: 'dt-list', role: 'radiogroup', 'aria-label': t('dt.title') });
  const paint = () => list.querySelectorAll('.dt-row').forEach((el) => { const on = el.dataset.id === cur; el.setAttribute('aria-checked', on ? 'true' : 'false'); el.classList.toggle('on', on); });
  for (const r of rows) {
    const sw = h('span', { class: 'dt-sw', 'aria-hidden': 'true', style: `background:${r.bg};color:${r.text};border-color:${r.border}`, dir: 'ltr' }, h('b', { style: r.font ? `font-family:${r.font}` : '' }, 'Aa'), h('i', { style: `background:${r.p}` }));
    const row = h('button', { type: 'button', class: 'dt-row', role: 'radio', 'data-id': r.id, onclick: async () => { cur = r.id; paint(); await saveSettings(wde ? { docThemeDe: r.id } : { docTheme: r.id }); await syncDocTheme(routeName); } },
      sw, h('span', { class: 'dt-txt' }, h('strong', {}, t('dt.n_' + r.id)), h('span', { class: 'muted small' }, t('dt.d_' + r.id))));
    list.append(row);
  }
  paint();
  return list;
}

export async function openDocThemePicker(routeName = 'scan') {
  const list = await buildDocThemeList(routeName);
  const m = openModal({ title: t('dt.title'), body: h('div', {}, h('p', { class: 'muted small' }, t('dt.lead')), list), actions: [h('button', { class: 'btn primary', type: 'button', onclick: () => m.close() }, t('common.done'))] });
}
export const docThemeButton = (cls = 'btn', routeName = 'scan') => h('button', { type: 'button', class: cls, onclick: () => openDocThemePicker(routeName) }, [icon('palette'), t('dt.btn')]);
