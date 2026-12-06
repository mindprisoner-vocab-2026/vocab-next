import { dot } from './icons.js';
import { h, clear } from '../js/dom.js';
import { getCounts, bus } from '../js/store.js';
import { t as tr, num } from '../js/i18n.js';
// Sticky Learning / Learned counter with a My lists panel listing every list and its word count.
export function mountCounterBar(host) {
  let open = false;
  const panel = h('div', { class: 'counter-panel', id: 'counter-panel', hidden: true });
  const btn = h('button', { class: 'expand-btn', 'aria-expanded': 'false', 'aria-controls': 'counter-panel', 'aria-label': tr('counter.toggle_aria'), onclick: () => { open = !open; panel.hidden = !open; btn.setAttribute('aria-expanded', open); btn.textContent = tr(open ? 'counter.close' : 'counter.open'); } }, tr('counter.open'));
  const learning = h('strong', { id: 'cnt-learning' }, '0'); const learned = h('strong', { id: 'cnt-learned' }, '0');
  host.append(h('div', { class: 'counter-row' },
    h('span', { class: 'chip learning', 'aria-label': tr('counter.learning_aria') }, [dot('learning'), tr('counter.learning') + ' '], learning),
    h('span', { class: 'chip learned', 'aria-label': tr('counter.learned_aria') }, [dot('learned'), tr('counter.learned') + ' '], learned), btn), panel);
  async function refresh() {
    const c = await getCounts(); learning.textContent = num(c.learning); learned.textContent = num(c.learned);
    clear(panel);
    if (!c.perList.length) panel.append(h('p', { class: 'muted' }, tr('counter.empty')));
    for (const l of c.perList) panel.append(h('a', { class: 'panel-row', href: '#/list/' + l.id }, h('span', {}, l.name), h('span', { class: 'muted' }, `${tr('counter.words', { n: l.count })} · ${tr('counter.learning')} ${num(l.learning)} · ${tr('counter.learned')} ${num(l.learned)}`)));
  }
  bus.addEventListener('change', refresh); refresh();
}
