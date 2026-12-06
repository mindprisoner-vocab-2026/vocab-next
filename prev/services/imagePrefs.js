// الصور اللي المستخدم علّم عليها «مش مناسبة»: بتتشال من التطبيق كله (الكلمة تفضل موجودة، بس من غير صورة)
// وتقدر ترجّعها من معرض الصور. التخزين على الجهاز، ولو فيه حساب مفتوح بيتحفظ في الحساب كمان.
// الشكل: word -> { on: true|false, at: وقت آخر تغيير }  (بنحتفظ بالتغيير نفسه عشان المزامنة تعرف الأحدث)
import { kvGet, kvSet } from '../js/store.js';

const KEY = 'imgHidden';
const norm = (w) => String(w || '').toLowerCase().trim();
let map = new Map();          // word -> {on, at}
let ready = null;             // وعد التحميل: أي حد محتاج القايمة بيستناه
let remote = 'unknown';       // unknown | on | off (مفيش جدول أو مفيش نت)

const plain = () => { const o = {}; for (const [k, v] of map) o[k] = v; return o; };

export function isImageHidden(word) { const r = map.get(norm(word)); return !!(r && r.on); }
export function hiddenCount() { let n = 0; for (const v of map.values()) if (v.on) n++; return n; }
export function hiddenWords() { const out = []; for (const [k, v] of map) if (v.on) out.push(k); return out.sort(); }

async function saveLocal() { try { await kvSet(KEY, plain()); } catch { /* مفيش مساحة: القايمة في الذاكرة على الأقل */ } }

function absorb(obj) {
  let changed = false;
  for (const [k, v] of Object.entries(obj || {})) {
    if (!v || typeof v !== 'object') continue;
    const word = norm(k); if (!word) continue;
    const at = +v.at || 0; const cur = map.get(word);
    if (!cur || at > (cur.at || 0)) { map.set(word, { on: !!v.on, at }); changed = true; }
  }
  return changed;
}

// بيسحب اللي محفوظ في الحساب (لو فيه حساب وجدول)، ويدمجه مع المحلي: الأحدث بيكسب.
async function pullRemote() {
  try {
    const C = await import('./community.js');
    if (!C.signedIn()) return;
    const rows = await C.rest('GET', `image_prefs?user_id=eq.${C.session().user_id}&select=hidden`);
    remote = 'on';
    if (rows && rows[0] && rows[0].hidden && absorb(rows[0].hidden)) await saveLocal();
  } catch (e) {
    // 404/400 = مفيش جدول image_prefs في قاعدة البيانات: بنكمل محلي وبنبطل نحاول في الجلسة دي.
    if (e && (e.status === 404 || e.status === 400 || e.status === 401 || e.status === 403)) remote = 'off';
  }
}

async function pushRemote() {
  if (remote === 'off') return;
  try {
    const C = await import('./community.js');
    if (!C.signedIn()) return;
    await C.rest('POST', 'image_prefs', { user_id: C.session().user_id, hidden: plain(), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
    remote = 'on';
  } catch (e) {
    if (e && (e.status === 404 || e.status === 400 || e.status === 401 || e.status === 403)) remote = 'off';
  }
}

export function loadImagePrefs() {
  if (!ready) ready = (async () => {
    try { const v = await kvGet(KEY); if (v && typeof v === 'object') absorb(v); } catch { /* أول مرة */ }
    await pullRemote();
    return map;
  })();
  return ready;
}

// علّم/شيل. بيرجع الحالة الجديدة. بيتحفظ على الجهاز فورًا، وبعدين في الحساب لو متاح.
export async function setImageHidden(word, on) {
  await loadImagePrefs();
  const w = norm(word); if (!w) return false;
  map.set(w, { on: !!on, at: Date.now() });
  await saveLocal();
  pushRemote();
  return !!on;
}

// هل المزامنة شغالة؟ (بس للعرض في المعرض، عشان نقول الحقيقة للمستخدم)
export const remoteState = () => remote;
