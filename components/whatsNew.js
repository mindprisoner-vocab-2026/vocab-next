// إعلان «اللي اتغير» جوه التطبيق: بيظهر مرة واحدة لكل إصدار، وبس لو في سطر في data/changelog.js.
import { h } from '../js/dom.js';
import { openModal } from './modal.js';
import { kvGet, kvSet } from '../js/store.js';
import { t as tr, getLang } from '../js/i18n.js';
import { VERSION } from '../js/version.js';
import { CHANGELOG } from '../data/changelog.js';

const KEY = 'seenVersion';

export async function maybeShowWhatsNew({ force = false } = {}) {
  let seen = null;
  try { seen = await kvGet(KEY); } catch { return false; }
  const entry = CHANGELOG.find((c) => c.v === VERSION);
  if (!force) {
    if (!seen) { kvSet(KEY, VERSION).catch(() => {}); return false; } // أول تثبيت: مفيش إعلان
    if (seen === VERSION) return false;
    if (!entry) { kvSet(KEY, VERSION).catch(() => {}); return false; }
    if (document.querySelector('.overlay')) return false; // في حاجة مفتوحة على الشاشة، بلاش نقاطع
  }
  const use = entry || CHANGELOG[0];
  if (!use) return false;
  const items = use.items[getLang()] || use.items.ar || [];
  const body = h('div', { class: 'wn' },
    h('p', { class: 'wn-ver' }, tr('wn.version', { v: use.v })),
    h('ul', { class: 'wn-list' }, items.map((x) => h('li', {}, x))));
  const m = openModal({
    title: tr('wn.title'),
    body,
    actions: [h('button', { class: 'btn primary', onclick: () => m.close() }, tr('wn.ok'))],
    onClose: () => { kvSet(KEY, VERSION).catch(() => {}); },
  });
  return true;
}

// للاختبار اليدوي من الكونتول: __whatsNew() بيعرض الإعلان على طول
window.__whatsNew = () => maybeShowWhatsNew({ force: true });
