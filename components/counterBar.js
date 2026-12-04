import { dot } from './icons.js';
import { h, clear } from '../js/dom.js';
import { getCounts, bus } from '../js/store.js';
import { arNum } from '../js/utils.js';
// Sticky Learning / Learned counter with a My lists panel listing every list and its word count.
export function mountCounterBar(host) {
  let open = false;
  const panel = h('div', { class: 'counter-panel', id: 'counter-panel', hidden: true });
  const btn = h('button', { class: 'expand-btn', 'aria-expanded': 'false', 'aria-controls': 'counter-panel', 'aria-label': 'اعرض قوايمي وعدد كلماتها', onclick: () => { open = !open; panel.hidden = !open; btn.setAttribute('aria-expanded', open); btn.textContent = open ? 'اقفل ▴' : 'قوايمي ▾'; } }, 'قوايمي ▾');
  const learning = h('strong', { id: 'cnt-learning' }, '0'); const learned = h('strong', { id: 'cnt-learned' }, '0');
  host.append(h('div', { class: 'counter-row' },
    h('span', { class: 'chip learning', 'aria-label': 'كلمات بتتعلمها' }, [dot('learning'), 'بتتعلم '], arNum(learning)),
    h('span', { class: 'chip learned', 'aria-label': 'كلمات متعلمة' }, [dot('learned'), 'متعلمة '], arNum(learned)), btn), panel);
  async function refresh() {
    const c = await getCounts(); learning.textContent = c.learning; learned.textContent = c.learned;
    clear(panel);
    if (!c.perList.length) panel.append(h('p', { class: 'muted' }, 'مفيش قوايم لسه. اعمل واحدة من «قوايمي».'));
    for (const l of c.perList) panel.append(h('a', { class: 'panel-row', href: '#/list/' + l.id }, h('span', {}, l.name), h('span', { class: 'muted' }, `${arNum(l.count)} كلمة · ${arNum(l.learning)} بتتعلم · ${arNum(l.learned)} متعلمة`)));
  }
  bus.addEventListener('change', refresh); refresh();
}
