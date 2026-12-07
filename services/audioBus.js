// صوت واحد بس في التطبيق كله.
// أي نُطق جديد بيلغي اللي شغال (mp3 أو صوت الجهاز)، والدوسة التانية على نفس النص بتوقفه بدل ما تكرره.
const els = new Set();
let curKey = null;   // النص اللي بيتكلم دلوقتي
let until = 0;       // تقدير لمدة النُّطق
let lastAt = 0;      // وقت آخر دوسة على نفس النص (عشان نعرف الدوسة السريعة)
const TAP_WINDOW = 1600;

export const keyOf = (t) => String(t == null ? '' : t).trim().toLowerCase().replace(/\s+/g, ' ');

// سجّل أي عنصر صوت بتاعك عشان أي نُطق تاني يوقفه.
export function registerAudio(el) {
  if (!el) return el;
  els.add(el);
  const off = () => { els.delete(el); };
  try { el.addEventListener('ended', off, { once: true }); el.addEventListener('error', off, { once: true }); } catch { /* ignore */ }
  if (els.size > 12) els.delete(els.values().next().value);
  return el;
}

export function audible() {
  for (const el of els) { try { if (!el.paused && !el.ended) return true; } catch { /* ignore */ } }
  try { const s = window.speechSynthesis; if (s && (s.speaking || s.pending)) return true; } catch { /* ignore */ }
  return false;
}

// سكوت فوري: وقّف كل mp3 ورجّعه لأوله، وألغي أي نُطق لصوت الجهاز.
export function stop() {
  for (const el of els) { try { el.pause(); el.currentTime = 0; } catch { /* ignore */ } }
  els.clear();
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
  curKey = null; until = 0;
}

export function playingKey() { return curKey; }

// 'stop' = نفس النص شغال والمستخدم دوس تاني، 'start' = نُطق جديد (والقديم اتلغى).
export function claim(text, estMs = 1200) {
  const k = keyOf(text);
  const now = Date.now();
  if (k && k === curKey && audible() && now - lastAt < TAP_WINDOW) { stop(); lastAt = now; return 'stop'; }
  stop();
  curKey = k || null; until = now + Math.max(400, estMs); lastAt = now;
  return 'start';
}

// نهاية طبيعية للنُّطق: بنفكّ القفل عشان دوسة جديدة تشتغل من أول وجديد.
export function done(text) { const k = keyOf(text); if (k === curKey) { curKey = null; until = 0; } }
export const estimateMs = (t) => 700 + String(t || '').length * 85;
