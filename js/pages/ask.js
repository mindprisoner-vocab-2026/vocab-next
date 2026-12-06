// اسأل عن الكلمة: لوحة أسئلة بين الأصحاب. تسأل عن كلمة أو جملة، وأصحابك يجاوبوا.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { toast } from '../../components/toast.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import { attachWordTools } from '../../components/wordTap.js';
import { t as tr, uiDir, uiLang } from '../i18n.js';
import { withTimeout, isTimeout } from '../utils.js';

const msg = (e) => {
  const m = (e && e.message) || '';
  if (m === 'too many asks') return tr('as.toomany_asks');
  if (m === 'too many answers') return tr('as.toomany_answers');
  if (navigator.onLine === false) return tr('as.offline');
  return tr('as.err_prefix', { m: m.slice(0, 80) });
};
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? tr('as.now') : m < 60 ? tr('as.mins', { n: m }) : m < 1440 ? tr('as.hours', { n: Math.round(m / 60) }) : tr('as.days', { n: Math.round(m / 1440) }); };
const av = (p) => h('span', { class: 'k-av' }, p?.avatar_img ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
const nm = (p) => p?.display_name || p?.username || '؟';

function askModal(onSave) {
  const word = h('input', { class: 'input', placeholder: tr('as.word_ph'), maxlength: 60, dir: 'ltr' });
  const body = h('textarea', { class: 'input', rows: 3, placeholder: tr('as.body_ph'), maxlength: 500 });
  const err = h('div', {});
  const save = h('button', { class: 'btn primary' }, tr('as.ask'));
  const m = openModal({ title: tr('as.title'), body: h('div', { class: 'col gap' }, word, body, h('p', { class: 'muted small' }, tr('as.only_friends')), err), actions: [h('button', { class: 'btn', onclick: () => m.close() }, tr('as.cancel')), save] });
  save.onclick = async () => {
    if (!word.value.trim() || body.value.trim().length < 2) { err.replaceChildren(notice(tr('as.err_empty'), 'error')); return; }
    save.disabled = true;
    try { await onSave({ word: word.value.trim().slice(0, 60), body: body.value.trim().slice(0, 500) }); m.close(); }
    catch (e) { err.replaceChildren(notice(msg(e), 'error')); save.disabled = false; }
  };
}
function askCard(a, me, host, params) {
  const answersBox = h('div', { class: 'col gap' });
  // العدد على الزر: من غيره السؤال شكله زي ما هو قبل الرد وبعده، والسائل مش عارف إن حد رد.
  let count = (a.answers && a.answers[0] && a.answers[0].count) || 0;
  const btn = h('button', { class: 'btn' });
  const paintBtn = () => { btn.textContent = count ? tr('as.answers_n', { n: count }) : tr('as.answers'); };
  paintBtn();
  let loaded = false;
  btn.onclick = async () => {
    if (!loaded) {
      btn.disabled = true;
      try { const list = await C.answerList(a.id); count = list.length; paintBtn(); loaded = true; answersBox.replaceChildren(...(list.length ? list.map((x) => h('div', { class: 'evl' }, av(x.profile), attachWordTools(h('div', { class: 'grow small' }, h('strong', {}, nm(x.profile)), ' ', x.body)) || null)) : [h('p', { class: 'muted small' }, tr('as.no_answers'))])); }
      catch (e) { answersBox.replaceChildren(notice(msg(e), 'error')); }
      btn.disabled = false;
    }
    answersBox.hidden = !answersBox.hidden;
  };
  const input = h('input', { class: 'input', placeholder: tr('as.answer_ph'), maxlength: 800 });
  const send = h('button', { class: 'btn primary' }, tr('as.send'));
  send.onclick = async () => {
    if (!input.value.trim()) return;
    send.disabled = true;
    try { await C.answerPost(a.id, input.value.trim()); input.value = ''; loaded = false; count += 1; paintBtn(); answersBox.hidden = true; await btn.onclick(); toast(tr('as.sent'), 'success'); }
    catch (e) { toast(msg(e), 'error'); send.disabled = false; }
  };
  return h('section', { class: 'card ask-card' },
    h('div', { class: 'row between wrap' }, h('div', { class: 'row gap' }, av(a.profile), h('div', {}, h('strong', {}, nm(a.profile)), h('div', { class: 'muted small' }, ago(a.created_at)))), h('span', { class: 'badge link', dir: 'ltr' }, a.word)),
    attachWordTools(h('p', { style: 'margin:.4rem 0' }, a.body)),
    h('div', { class: 'row gap wrap' }, btn, a.mine ? h('button', { class: 'btn danger', onclick: async () => { if (!(await confirmDialog(tr('as.del_title'), tr('as.del_body'), tr('as.del'), true))) return; await C.askDelete(a.id); toast(tr('as.deleted'), 'success'); render(clear(host), { params }); } }, tr('as.del')) : null),
    h('div', { class: 'row gap', style: 'margin-top:.5rem' }, input, send),
    answersBox);
}
export async function render(host, { params }) {
  const root = h('div', { class: 'asks', dir: uiDir(), lang: uiLang() }); host.append(root);
  if (!C.signedIn()) { root.append(h('h1', {}, tr('as.title')), h('p', { class: 'muted' }, tr('as.need_account')), h('a', { class: 'btn primary', href: '#/friends' }, tr('cm.open_account'))); return; }
  root.append(spinner(tr('cm.loading')));
  let me, list;
  try { me = await withTimeout(C.myProfile(), 10000); list = await withTimeout(C.askList(), 10000); if (C.markAsksSeen) C.markAsksSeen().catch(() => {}); }
  catch (e) {
    clear(root);
    // الشبكة علّقت: بدل «بحمّل…» للأبد، رسالة وزرار يعيد المحاولة.
    if (isTimeout(e)) root.append(notice(tr('net.slow'), 'error'), h('button', { class: 'btn primary', style: 'margin-top:.6rem', onclick: () => render(clear(host), { params }) }, tr('net.retry')));
    else root.append(notice(msg(e), 'error'));
    return;
  }
  clear(root);
  root.append(h('div', { class: 'row between' }, h('h1', {}, [icon('sparkles'), ' ' + tr('as.title')]),
    h('button', { class: 'btn primary', onclick: () => askModal(async (v) => { await C.askPost(v); toast(tr('as.posted'), 'success'); render(clear(host), { params }); }) }, tr('as.ask_plus'))),
    h('p', { class: 'muted small' }, tr('as.lead')));
  if (!list.length) root.append(notice(tr('as.none')));
  for (const a of list) root.append(askCard(a, me, host, params));
}
