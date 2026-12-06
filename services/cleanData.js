// تنضيف البيانات المحفوظة على الجهاز مرة واحدة:
// 1) جمل السياق (kv: ctx:*) — فك HTML entities، شيل الفاضي والمكرر.
// 2) الأمثلة المحفوظة جوه الكلمات (words.meanings[].examples) — نفس التنضيف،
//    والأمثلة اللي بتبقى «الكلمة: &nbsp;» بعد الفك بتتشال لأنها مش جملة.
// بنسيب نسخة من الصفوف القديمة في kv تحت cleandata:backup قبل أي تغيير.
import { dbAll, dbPut } from '../js/db.js';
import { kvGet, kvSet } from '../js/store.js';

const FLAG = 'clean:data:2';
const BACKUP = 'cleandata:backup';

const decode = (s) => String(s == null ? '' : s)
  .replace(/&nbsp;?/gi, ' ')
  .replace(/&amp;?/gi, '&')
  .replace(/&quot;?/gi, '"')
  .replace(/&#0?39;|&apos;?/gi, "'")
  .replace(/&lt;?/gi, '<')
  .replace(/&gt;?/gi, '>')
  .replace(/&#(\d{2,5});/g, (_, d) => { try { return String.fromCharCode(Number(d)); } catch { return ' '; } })
  .replace(/\u00a0/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const hasWord = (s) => /[A-Za-z\u0600-\u06FF]{2,}/.test(s);

// «apple: &nbsp;» بعد الفك بتبقى «apple:» — مفيش جملة، فبتتشال.
const junkOnly = (s, term) => {
  let rest = String(s || '');
  const t = String(term || '').trim();
  if (t && rest.toLowerCase().startsWith(t.toLowerCase())) rest = rest.slice(t.length);
  rest = rest.replace(/^[\s:،,\-–—]+/, '').trim();
  return !hasWord(rest);
};

function cleanList(list, term) {
  const out = []; const seen = new Set(); let dropped = 0, fixed = 0, dupes = 0;
  for (const item of list) {
    const raw = typeof item === 'string' ? item : (item && item.en);
    const s = decode(raw);
    if (!s || s.length < 3 || !hasWord(s) || junkOnly(s, term)) { dropped++; continue; }
    const norm = s.toLowerCase();
    if (seen.has(norm)) { dupes++; continue; }
    seen.add(norm);
    if (s !== String(raw == null ? '' : raw)) fixed++;
    out.push(typeof item === 'string' ? s : { ...item, en: s });
  }
  return { out, dropped, fixed, dupes };
}

export async function cleanDataOnce({ force = false } = {}) {
  let done = false;
  try { done = !force && !!(await kvGet(FLAG)); } catch { return { skipped: true }; }
  if (done) return { skipped: true };

  const report = { ctxKeys: 0, ctxDropped: 0, ctxFixed: 0, words: 0, wordsChanged: 0, exDropped: 0, strFixed: 0 };
  const backup = { at: Date.now(), kv: {}, words: [] };

  // 1) جمل السياق
  let kvRows = [];
  try { kvRows = await dbAll('kv'); } catch { kvRows = []; }
  for (const row of kvRows || []) {
    if (!row || typeof row.key !== 'string' || !row.key.startsWith('ctx:')) continue;
    const list = Array.isArray(row.value) ? row.value : [];
    if (!list.length) continue;
    report.ctxKeys++;
    const { out, dropped, fixed } = cleanList(list, row.key.slice(4));
    report.ctxDropped += dropped; report.ctxFixed += fixed;
    if (out.length === list.length && !fixed) continue;
    backup.kv[row.key] = row.value;
    try { await kvSet(row.key, out); } catch { /* المرة الجاية */ }
  }

  // 2) الكلمات وأمثلتها
  let words = [];
  try { words = await dbAll('words'); } catch { words = []; }
  for (const w of words || []) {
    if (!w || !Array.isArray(w.meanings)) continue;
    report.words++;
    let changed = false;
    const meanings = w.meanings.map((m) => {
      if (!m || typeof m !== 'object') return m;
      const next = { ...m };
      for (const k of ['def_en', 'def_ar', 'short_ar']) {
        if (typeof next[k] === 'string') { const s = decode(next[k]); if (s !== next[k]) { next[k] = s; report.strFixed++; changed = true; } }
      }
      if (Array.isArray(m.examples) && m.examples.length) {
        const { out, dropped, fixed } = cleanList(m.examples, w.term);
        if (dropped || fixed) {
          report.exDropped += dropped; report.strFixed += fixed;
          next.examples = out; changed = true;
        }
      }
      return next;
    });
    if (!changed) continue;
    backup.words.push(w);
    report.wordsChanged++;
    try { await dbPut('words', { ...w, meanings }); } catch { /* المرة الجاية */ }
  }

  try { if (report.wordsChanged || Object.keys(backup.kv).length) await kvSet(BACKUP, backup); } catch { /* مش أساسي */ }
  try { await kvSet(FLAG, { at: Date.now(), ...report }); } catch { /* مش أساسي */ }
  try { window.__dataClean = report; } catch { /* مش متصفح */ }
  return report;
}
