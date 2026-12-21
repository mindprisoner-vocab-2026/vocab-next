// اسأل عن الكلمة: لوحة أسئلة بين الأصحاب. تسأل عن كلمة أو جملة، وأصحابك يجاوبوا.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import * as C from '../../services/community.js';
import { toast } from '../../components/toast.js';
import { openModal, confirmDialog } from '../../components/modal.js';
import { attachWordTools } from '../../components/wordTap.js';

const msg = (e) => {
  const m = (e && e.message) || '';
  if (m === 'too many asks') return 'سألت كتير النهاردة. جرب بكرة.';
  if (m === 'too many answers') return 'جاوبت كتير في وقت قصير. استنى شوية.';
  if (navigator.onLine === false) return 'مفيش إنترنت.';
  return 'حصلت مشكلة: ' + m.slice(0, 80);
};
const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const av = (p) => h('span', { class: 'k-av' }, p?.avatar_img ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
const nm = (p) => p?.display_name || p?.username || '؟';

function askModal(onSave) {
  const word = h('input', { class: 'input', placeholder: 'الكلمة أو الجملة', maxlength: 60, dir: 'ltr' });
  const body = h('textarea', { class: 'input', rows: 3, placeholder: 'إيه اللي مش واضح؟ مثال: الكلمة دي هنا معناها إيه؟', maxlength: 500 });
  const err = h('div', {});
  const save = h('button', { class: 'btn primary' }, 'اسأل');
  const m = openModal({ title: 'اسأل عن الكلمة', body: h('div', { class: 'col gap' }, word, body, h('p', { class: 'muted small' }, 'السؤال بيوصل لأصحابك بس.'), err), actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'إلغاء'), save] });
  save.onclick = async () => {
    if (!word.value.trim() || body.value.trim().length < 2) { err.replaceChildren(notice('اكتب الكلمة والسؤال.', 'error')); return; }
    save.disabled = true;
    try { await onSave({ word: word.value.trim().slice(0, 60), body: body.value.trim().slice(0, 500) }); m.close(); }
    catch (e) { err.replaceChildren(notice(msg(e), 'error')); save.disabled = false; }
  };
}
function askCard(a, me, host, params) {
  const answersBox = h('div', { class: 'col gap' });
  const btn = h('button', { class: 'btn' }, 'الردود');
  let loaded = false;
  btn.onclick = async () => {
    if (!loaded) {
      btn.disabled = true;
      try { const list = await C.answerList(a.id); loaded = true; answersBox.replaceChildren(...(list.length ? list.map((x) => h('div', { class: 'evl' }, av(x.profile), attachWordTools(h('div', { class: 'grow small' }, h('strong', {}, nm(x.profile)), ' ', x.body)) || null)) : [h('p', { class: 'muted small' }, 'لسه مفيش ردود.')])); }
      catch (e) { answersBox.replaceChildren(notice(msg(e), 'error')); }
      btn.disabled = false;
    }
    answersBox.hidden = !answersBox.hidden;
  };
  const input = h('input', { class: 'input', placeholder: 'اكتب ردك…', maxlength: 800 });
  const send = h('button', { class: 'btn primary' }, 'ابعت');
  send.onclick = async () => {
    if (!input.value.trim()) return;
    send.disabled = true;
    try { await C.answerPost(a.id, input.value.trim()); input.value = ''; loaded = false; answersBox.hidden = true; await btn.onclick(); toast('ردك اتبعت.', 'success'); }
    catch (e) { toast(msg(e), 'error'); send.disabled = false; }
  };
  return h('section', { class: 'card ask-card' },
    h('div', { class: 'row between wrap' }, h('div', { class: 'row gap' }, av(a.profile), h('div', {}, h('strong', {}, nm(a.profile)), h('div', { class: 'muted small' }, ago(a.created_at)))), h('span', { class: 'badge link', dir: 'ltr' }, a.word)),
    attachWordTools(h('p', { style: 'margin:.4rem 0' }, a.body)),
    h('div', { class: 'row gap wrap' }, btn, a.mine ? h('button', { class: 'btn danger', onclick: async () => { if (!(await confirmDialog('حذف السؤال', 'هيتشال هو وردوده. متأكد؟', 'احذف', true))) return; await C.askDelete(a.id); toast('اتحذف.', 'success'); render(clear(host), { params }); } }, 'احذف') : null),
    h('div', { class: 'row gap', style: 'margin-top:.5rem' }, input, send),
    answersBox);
}
export async function render(host, { params }) {
  const root = h('div', { class: 'asks', dir: 'rtl', lang: 'ar' }); host.append(root);
  if (!C.signedIn()) { root.append(h('h1', {}, 'اسأل عن الكلمة'), h('p', { class: 'muted' }, 'اللوحة دي لأصحابك في كلمة. اعمل حساب الأول.'), h('a', { class: 'btn primary', href: '#/friends' }, 'افتح حساب')); return; }
  root.append(spinner('بحمّل…'));
  let me, list;
  try { me = await C.myProfile(); list = await C.askList(); } catch (e) { clear(root); root.append(notice(msg(e), 'error')); return; }
  clear(root);
  root.append(h('div', { class: 'row between' }, h('h1', {}, [icon('sparkles'), ' اسأل عن الكلمة']),
    h('button', { class: 'btn primary', onclick: () => askModal(async (v) => { await C.askPost(v); toast('سؤالك اتنشر.', 'success'); render(clear(host), { params }); }) }, '+ اسأل')),
    h('p', { class: 'muted small' }, 'لو كلمة أو جملة وقفت قدامك، اسأل وأصحابك يجاوبوك. الردود بتظهر على السؤال.'));
  if (!list.length) root.append(notice('لسه مفيش أسئلة. ابدأ إنت.'));
  for (const a of list) root.append(askCard(a, me, host, params));
}
