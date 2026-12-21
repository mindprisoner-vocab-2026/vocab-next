// «كلماتي»: بوكس التمارين مقفول فوق، والقوايم تحته بشكلها الحالي.
// الصفحة دي هي اللي زرار «كلماتي» بيفتحها، وهي بديل #/lists و#/quiz و#/listen في الشريط تحت.
import { h } from '../dom.js';
import { icon } from '../../components/icons.js';
import { t as tr } from '../i18n.js';

export async function render(host, ctx = {}) {
  const params = ctx.params || {};
  const body = h('div', { class: 'ex-body' });
  // مقفول افتراضيًا: سطر واحد بس (أيقونة + عنوان + سهم) عشان ما ياخدش مساحة من القوايم.
  const box = h('details', { class: 'card ex-box', id: 'exercises' },
    h('summary', { class: 'ex-sum' },
      h('span', { class: 'ex-ico', 'aria-hidden': 'true' }, icon('quiz')),
      h('span', { class: 'ex-title' }, tr('nav.practice')),
      h('span', { class: 'ex-chev', 'aria-hidden': 'true' }, icon('chevron'))),
    body);
  host.append(box);
  const listsHost = h('div', { class: 'mywords-lists' });
  host.append(listsHost);

  // التمارين نفسها زي صفحة التمرين بالظبط، بس مش بنحمّلها غير لما البوكس يتفتح (أو اللينك يطلبها مفتوحة).
  let loaded = false;
  const loadEx = () => {
    if (loaded) return; loaded = true;
    import('./practice.js').then((m) => m.render(body, ctx)).catch(() => { body.append(h('p', { class: 'muted' }, tr('err.generic'))); });
  };
  box.addEventListener('toggle', () => { if (box.open) loadEx(); });
  if (params.ex === '1' || params.ex === 'open') { box.open = true; loadEx(); }

  const lists = await import('./lists.js');
  await lists.render(listsHost, ctx);
}
