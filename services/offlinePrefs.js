// إذن المستخدم للتنزيل الأوفلاين: مفيش أي تنزيل تلقائي قبل ما يقول «نزّل» بنفسه.
const KEY = 'kalima-offline-consent';
export function wasAsked() { try { return localStorage.getItem(KEY) !== null; } catch { return false; } }
export function wantsOffline() { try { return localStorage.getItem(KEY) === 'yes'; } catch { return false; } }
export function setConsent(v) { try { localStorage.setItem(KEY, v === 'yes' ? 'yes' : 'no'); } catch { /* ignore */ } }
// أرقام حقيقية من البيلد: ملفات الواجهة 113 ملف ~2.9 ميجا، صور الكلمات 406 صورة ~23 ميجا، قاموس الألماني 102 كيلو.
export const SIZE_TEXT = 'الواجهة ~٣ ميجا · صور الكلمات ~٢٣ ميجا · قاموس الألماني ٠٫١ ميجا';
export async function usageMb() {
  try { const e = await navigator.storage?.estimate?.(); if (!e) return null; return Math.round(((e.usage || 0) / 1048576) * 10) / 10; } catch { return null; }
}
export async function clearOffline() {
  try {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k.startsWith('next-') || k.startsWith('kalima-img-') || k.startsWith('kalima-packs-')).map((k) => caches.delete(k)));
  } catch { /* ignore */ }
}
export function warmNow() {
  try { const nav = navigator.serviceWorker; if (!nav) return; const w = nav.controller || nav.__w || null; if (w) w.postMessage({ type: 'WARM_IMAGES' }); } catch { /* ignore */ }
}
// سؤال واحد بس، أول مرة. لو قفل النافذة من غير اختيار، مش بنعتبره رفض: بنسأله تاني المرة الجاية.
export async function askOnce() {
  if (wasAsked()) return wantsOffline();
  const [{ openModal }, { h }] = await Promise.all([import('../components/modal.js'), import('../js/dom.js')]);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); m.close(); };
    const body = h('div', {},
      h('p', {}, 'عشان التطبيق يشتغل من غير نت، بينزّل حاجات على جهازك.'),
      h('p', { class: 'muted small' }, SIZE_TEXT),
      h('p', { class: 'muted small' }, 'لو قلت لأ، التطبيق بيفضل شغال عادي بالنت، ومش هنسألك تاني.'));
    const m = openModal({ title: 'تنزّل حاجات أوفلاين؟', body, onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [h('button', { class: 'btn', onclick: () => { setConsent('no'); finish(false); } }, 'لأ'),
        h('button', { class: 'btn primary', onclick: () => { setConsent('yes'); warmNow(); finish(true); } }, 'نزّل')] });
  });
}
