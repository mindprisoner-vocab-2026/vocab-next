// Anki export + word of the day. Everything is local and free.
import { getLists, getWord, getState, kvGet, kvSet, getSettings, termsOfLists } from '../js/store.js';
import { todayKey } from '../js/utils.js';
import { CHANGELOG } from '../data/changelog.js';
import { getLang, t as tr, fullTranslationsReady } from '../js/i18n.js';

const clean = (s) => String(s || '').replace(/[\t\r\n]+/g, ' ').trim();
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Words that are not yet "learned" -> a tab-separated file Anki imports directly (File > Import).
export async function buildAnkiDeck(listIds = null) {
  const lists = await getLists(); const seen = new Set(); const rows = []; let skipped = 0;
  for (const l of lists) {
    if (listIds && !listIds.includes(l.id)) continue;
    for (const t of l.terms) {
      if (seen.has(t)) continue; seen.add(t);
      const st = await getState(t); if (st?.status === 'learned') { skipped++; continue; }
      const w = await getWord(t); const m = w?.meanings?.[0];
      const back = [m?.short_ar ? `<div dir="rtl" style="font-size:1.3em">${esc(m.short_ar)}</div>` : '', m?.pos ? `<i>${esc(m.pos)}</i> ` : '', m?.def_en ? esc(m.def_en) : (w ? '' : '(open the word in the app while online to download its meaning)')].join('');
      const ex = m?.examples?.[0]; const exText = typeof ex === 'string' ? ex : (ex?.en || ex?.text || '');
      const ctx = await kvGet('ctx:' + t); const mine = Array.isArray(ctx) && ctx[0]?.s;
      const extra = [mine ? `<div><b>Your sentence:</b> ${esc(mine)}</div>` : '', exText ? `<div><i>${esc(exText)}</i></div>` : ''].join('');
      rows.push([esc(t) + (m?.pos ? ` <small>(${esc(m.pos)})</small>` : ''), back + extra, `vocab ${clean(l.name).replace(/\s+/g, '_')}`].join('\t'));
    }
  }
  const text = ['#separator:tab', '#html:true', '#tags column:3', ...rows].join('\n') + '\n';
  return { text, count: rows.length, skipped };
}

// Word of the day: stable for the whole day, prefers words that are not learned yet.
export async function wordOfTheDay() {
  const day = todayKey(); const saved = await kvGet('wotd'); if (saved?.day === day && saved.term) return saved.term;
  const all = await termsOfLists(null); if (!all.length) return null;
  const open = []; const weak = {}; for (const t of all) { const st = await getState(t); if (st?.status !== 'learned') { open.push(t); weak[t] = (st?.lapses || 0) * 3 + (st?.wrong || 0) - (st?.right || 0) * 0.4; } }
  const pool = (open.length ? open : all).sort((a, b) => (weak[b] || 0) - (weak[a] || 0) || (a < b ? -1 : 1)).slice(0, 8); // weakest words first let n = 0; for (const c of day) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  let term = pool[n % pool.length]; if (saved?.term === term && pool.length > 1) term = pool[(n + 1) % pool.length];
  await kvSet('wotd', { day, term }); return term;
}

// Called by the in-app scheduler. Shows a system notification when allowed (app must be open or installed and running).
export async function maybeFireWotd(show) {
  const s = await getSettings(); const c = s.wotd; if (!c?.on) return;
  const now = new Date(); const [hh, mm] = (c.time || '09:00').split(':').map(Number); const due = new Date(now); due.setHours(hh, mm, 0, 0);
  const today = todayKey(now); if (c.lastFired === today || now < due || now - due > 6 * 3600e3) return;
  const { saveSettings } = await import('../js/store.js'); await saveSettings({ wotd: { ...c, lastFired: today } });
  const term = await wordOfTheDay(); if (!term) return; const w = await getWord(term); const m = w?.meanings?.[0];
  const body = [m?.short_ar, m?.def_en?.slice(0, 90)].filter(Boolean).join(' · ') || 'Tap to learn it';
  show?.(term, body);
  if ('Notification' in window && Notification.permission === 'granted') {
    try { const reg = await navigator.serviceWorker?.getRegistration(); const opts = { body, tag: 'wotd', data: { url: '#/word/' + encodeURIComponent(term) } };
      if (reg?.showNotification) await reg.showNotification('Word of the day: ' + term, opts); else new Notification('Word of the day: ' + term, opts); } catch { /* ignore */ }
  }
}

/* ---------- جديد في التطبيق: من نفس سجل التغييرات اللي بيظهر في الإعلان ---------- */
// مصدر واحد للحقيقة: data/changelog.js. الأحدث فوق، واللغة هي لغة الواجهة الحالية.
export const WHATS_NEW = CHANGELOG.flatMap((c) => ((c.items[getLang()] || c.items.ar || []).map((t) => ({ d: c.date, t }))));

/* ---------- نصيحة واحدة في اليوم ---------- */
// نصيحة واحدة بس في اليوم، وبتختفي لوحدها لبكرة. لو مش عايزها، زر الإيقاف بيطفيها للأبد.
// النصايح بتتبني وقت الطلب مش وقت تحميل الملف: قبل كده كانت بتتبني قبل ما القاموس يوصل،
// فالمستخدم كان بيشوف مفتاح خام زي ft.4 بدل النصيحة. وبتتبني تاني لو اللغة اتغيّرت.
let tipsCache = null;
export function tips() {
  const lg = getLang();
  if (tipsCache && tipsCache.lang === lg) return tipsCache.list;
  tipsCache = { lang: lg, list: [
    { i: 'scan', text: tr('ft.1') },
    { i: 'word', text: tr('ft.2') },
    { i: 'lists', text: tr('ft.3') },
    { i: 'review', text: tr('ft.4') },
    { i: 'progress', text: tr('ft.5') },
    { i: 'scan', text: tr('ft.6') },
  ] };
  return tipsCache.list;
}
export const TIPS = { get length() { return tips().length; }, at(i) { return tips()[i]; } };
export async function dailyTip() {
  const s = await getSettings(); if (s.tips === false) return null;
  // النصيحة بتتكتب بالقاموس، فبنستنى القاموس الكامل يوصل قبل ما نبنيها (بس مش أكتر من ١.٥ ثانية).
  await fullTranslationsReady(1500);
  const list = tips();
  const day = todayKey(); const saved = await kvGet('tip');
  if (saved?.day === day && Number.isInteger(saved.idx)) return list[saved.idx] ? { ...list[saved.idx], idx: saved.idx } : null;
  let n = 0; for (const c of day) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const idx = n % list.length; await kvSet('tip', { day, idx });
  // القاموس لسه ما وصلش؟ منعرضش مفتاح خام زي ft.4 في الشاشة: النصيحة بتظهر بعد ما القاموس يوصل.
  if (!list[idx] || /^ft\.\d+$/.test(String(list[idx].text || ''))) return null;
  return { ...list[idx], idx };
}
