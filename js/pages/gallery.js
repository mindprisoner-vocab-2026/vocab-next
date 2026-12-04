// معرض الصور: المستخدم يتصفح كل صور المكتبة ويعلّم اللي مش مناسب. التعليم بيشيل الصورة من التطبيق كله.
import { h, clear } from '../dom.js';
import { arNum } from '../utils.js';
import { t as tr } from '../i18n.js';
import { icon } from '../../components/icons.js';
import { IMAGE_MANIFEST } from '../../data/photoMap.js';
import { loadImagePrefs, setImageHidden, isImageHidden, hiddenCount, remoteState } from '../../services/imagePrefs.js';
import { openModal } from '../../components/modal.js';
import { toast } from '../../components/toast.js';

const url = (f) => new URL('../../assets/words/' + f, import.meta.url).href;
const PAGE = 48;
export async function render(host) {
  await loadImagePrefs();
  let filter = 'all', q = '', shown = PAGE, io = null;
  const counter = h('p', { class: 'gal-count', role: 'status' });
  const grid = h('div', { class: 'gal-grid' });
  const more = h('div', { class: 'gal-more' });
  const input = h('input', { class: 'input', type: 'search', placeholder: tr('gal.search_ph'), 'aria-label': tr('gal.search_ph'), dir: 'ltr' });
  const seg = h('div', { class: 'gal-seg', role: 'group', 'aria-label': tr('gal.filter_label') });
  const chips = [['all', tr('gal.all')], ['new', tr('gal.new')], ['bad', tr('gal.bad')]].map(([k, l]) => {
    const b = h('button', { class: 'btn', type: 'button', 'aria-pressed': k === 'all' ? 'true' : 'false', onclick: () => { filter = k; shown = PAGE; chips.forEach(([kk, bb]) => bb.setAttribute('aria-pressed', kk === k ? 'true' : 'false')); draw(); } }, l);
    return [k, b];
  });
  chips.forEach(([, b]) => seg.append(b));
  const list = () => IMAGE_MANIFEST.filter((e) => {
    if (q && !e.word.includes(q)) return false;
    if (filter === 'new') return e.set === 'new' && !isImageHidden(e.word);
    if (filter === 'bad') return isImageHidden(e.word);
    return true;
  });
  const upCount = () => { counter.textContent = tr('gal.count', { n: arNum(hiddenCount()), m: arNum(IMAGE_MANIFEST.length) }) + ' ' + (remoteState() === 'on' ? tr('gal.saved_account') : tr('gal.saved_device')); };
  async function toggle(e, tile) {
    const on = !isImageHidden(e.word); await setImageHidden(e.word, on); upCount();
    toast(on ? tr('gal.removed') : tr('gal.restored'), 'success', on ? 5000 : 1600, on ? { label: tr('gal.undo'), onClick: async () => { await setImageHidden(e.word, false); upCount(); if (tile.isConnected) paint(tile, e); else draw(); } } : null);
    if (filter === 'bad' && !on || on && filter === 'new') tile.remove(); else paint(tile, e);
  }
  function paint(tile, e) { tile.classList.toggle('bad', isImageHidden(e.word)); const b = tile.querySelector('.gal-flag'); b.textContent = isImageHidden(e.word) ? tr('gal.restore') : tr('gal.flag'); }
  function open(e, tile) {
    const flag = h('button', { class: 'btn danger-outline', type: 'button', onclick: async () => { await toggle(e, tile); flag.textContent = isImageHidden(e.word) ? tr('gal.restore') : tr('gal.flag'); } }, isImageHidden(e.word) ? tr('gal.restore') : tr('gal.flag'));
    openModal({ title: e.word, body: h('div', { class: 'gal-big' }, h('img', { src: url(e.file), alt: tr('gal.alt', { w: e.word }) }),
      h('p', { class: 'muted small', dir: 'ltr' }, (e.author_clean || '') + ' · ' + (e.license || '')),
      h('p', { class: 'small' }, e.license_url ? h('a', { href: e.license_url, target: '_blank', rel: 'noopener noreferrer' }, tr('gal.license')) : null, ' ', h('a', { href: e.source_page, target: '_blank', rel: 'noopener noreferrer' }, tr('gal.source')))), actions: [flag] });
  }
  function tileOf(e) {
    const t = h('div', { class: 'gal-tile' });
    t.append(h('button', { class: 'gal-img', type: 'button', 'aria-label': tr('gal.zoom', { w: e.word }), onclick: () => open(e, t) }, h('img', { src: url(e.file), alt: '', loading: 'lazy', decoding: 'async', width: 160, height: 160 })),
      h('div', { class: 'gal-word', dir: 'ltr' }, e.word), h('button', { class: 'gal-flag', type: 'button', onclick: () => toggle(e, t) }, tr('gal.flag')));
    paint(t, e); return t;
  }
  function draw() {
    clear(grid); clear(more); if (io) io.disconnect(); upCount();
    const items = list();
    if (!items.length) { grid.append(h('p', { class: 'muted' }, filter === 'bad' ? tr('gal.none_flagged') : tr('gal.none'))); return; }
    const add = () => {
      const from = grid.children.length; const part = items.slice(from, shown);
      const fr = document.createDocumentFragment(); part.forEach((e) => fr.append(tileOf(e))); grid.append(fr);
      clear(more); if (grid.children.length < items.length) { const s = h('button', { class: 'btn', type: 'button', onclick: () => { shown += PAGE; add(); } }, tr('gal.more', { n: arNum(items.length - grid.children.length) })); more.append(s);
        if ('IntersectionObserver' in window) { io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); shown += PAGE; add(); } }, { rootMargin: '600px' }); io.observe(s); } }
    };
    add();
  }
  let tm; input.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { q = input.value.trim().toLowerCase(); shown = PAGE; draw(); }, 150); });
  host.append(h('a', { href: '#/settings', class: 'muted' }, tr('gal.back')), h('h1', {}, [icon('image'), tr('gal.title')]),
    h('p', { class: 'muted small' }, tr('gal.lead')),
    counter, input, seg, grid, more);
  const stick = () => { const c = document.getElementById('counter'); seg.style.top = Math.round(c ? c.getBoundingClientRect().bottom + window.scrollY * 0 : 0) + 'px'; };
  stick(); window.addEventListener('resize', stick); setTimeout(stick, 400);
  draw();
}
