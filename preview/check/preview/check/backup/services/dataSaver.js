// توفير البيانات: وضعين (عادي / توفير البيانات) وأربع مفاتيح بتقفل الطلبات فعلًا مش شكل.
// المفاتيح بتشتغل جوه وضع التوفير بس، والافتراضي إن الأربعة مقفولين لما تدخل الوضع.
import { getSettings, saveSettings } from '../js/store.js';
const LS = 'dsv1:';
export const KINDS = ['audio', 'images', 'translate', 'examples'];
let cache = null;
const read = (s) => {
  const d = (s && s.dataSaver) || {};
  const b = d.block || {};
  return { mode: d.mode === 'saver' ? 'saver' : 'normal', block: { audio: b.audio !== false, images: b.images !== false, translate: b.translate !== false, examples: b.examples !== false } };
};
export async function refreshSaver() { cache = read(await getSettings()); return cache; }
// الحالة قبل ما الإعدادات توصل: بنفترض التوفير شغال (مقفول)، مش العكس. الافتراض القديم كان 'normal'،
// فأول لحظة في الصفحة (قبل refreshSaver) كانت الترجمة والصور بتعدي كأن مفيش وضع توفير.
export const saverState = () => cache || { mode: 'saver', block: { audio: true, images: true, translate: true, examples: true } };
// بتتأكد إن الإعدادات متحمّلة فعلًا قبل أي قرار بيدفع فلوس أو كوتة (ترجمة/صور/صوت).
export async function ensureSaver() { if (!cache) { try { await refreshSaver(); } catch { /* مقفول */ } } return saverState(); }
// هل الطلب ده مقفول دلوقتي؟
export function isBlocked(kind) { const s = saverState(); return s.mode === 'saver' && s.block[kind] !== false; }
export function noteBlocked(kind) {
  try {
    const today = new Date().toISOString().slice(0, 10);
    let d = JSON.parse(localStorage.getItem(LS + 'day') || 'null');
    if (!d || d.day !== today) d = { day: today, n: {} };
    d.n[kind] = (d.n[kind] || 0) + 1;
    localStorage.setItem(LS + 'day', JSON.stringify(d));
  } catch { /* ignore */ }
}
export function blockedToday() {
  try { const d = JSON.parse(localStorage.getItem(LS + 'day') || 'null'); return d && d.day === new Date().toISOString().slice(0, 10) ? d.n : {}; } catch { return {}; }
}
export async function setSaver(patch) {
  const s = await getSettings(); const cur = read(s);
  const next = { mode: patch.mode || cur.mode, block: { ...cur.block, ...(patch.block || {}) } };
  await saveSettings({ dataSaver: next }); cache = next; return next;
}
