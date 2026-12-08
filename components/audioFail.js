// رسالة فشل الصوت الموحّدة: بتقول إن الصوت مش متاح دلوقتي وبس، ومعاها زرار محاولة.
// ممنوع أي كلام عن صوت الجهاز هنا — صوت الجهاز بقى اختيار صريح من الإعدادات مش بديل تلقائي.
import { h } from '../js/dom.js';
import { t as tr } from '../js/i18n.js';

let el = null; let timer = 0;
function ensure() {
  if (el) return el;
  el = h('div', { class: 'notice info', id: 'audio-fail', role: 'status', hidden: true, style: 'position:fixed;left:12px;right:12px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:70' });
  document.body.append(el);
  return el;
}
export function showAudioFail(retry) {
  const box = ensure();
  const btn = h('button', { class: 'btn small', type: 'button', onclick: () => { hideAudioFail(); try { retry && retry(); } catch { /* ignore */ } } }, tr('tts.retry'));
  box.replaceChildren(h('span', {}, tr('tts.unavailable')), btn);
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { box.hidden = true; }, 9000);
}
export function hideAudioFail() { clearTimeout(timer); if (el) el.hidden = true; }

// (نشر تاني: نفس الكود، بس لإصلاح نسخة الـCDN اللي كانت بترجع فاضية)
