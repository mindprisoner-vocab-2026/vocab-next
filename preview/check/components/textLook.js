// «شكل النص»: نافذة واحدة فيها شكل المستند وراحة العين مع بعض، بدل زرارين في مكانين مختلفين.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { t } from '../js/i18n.js';
import { buildDocThemeList } from './docThemePicker.js';
import { buildEyePanel } from './eyeComfort.js';

export async function openTextLook(routeName = 'scan') {
  const theme = await buildDocThemeList(routeName);
  const eye = await buildEyePanel();
  const body = h('div', { class: 'text-look' },
    h('h3', {}, t('look.theme_h')), h('p', { class: 'muted small' }, t('dt.lead')), theme,
    h('h3', { style: 'margin-top:1.2rem' }, t('look.eye_h')), h('p', { class: 'muted small' }, t('eye.lead')), eye);
  const m = openModal({ title: t('look.title'), body, actions: [h('button', { class: 'btn primary', type: 'button', onclick: () => m.close() }, t('common.done'))] });
  m.dialog.classList.add('modal-look');
}

export const textLookButton = (cls = 'btn', routeName = 'scan') => h('button', { type: 'button', class: cls, 'aria-haspopup': 'dialog', onclick: () => openTextLook(routeName) }, [icon('palette'), t('look.btn')]);
