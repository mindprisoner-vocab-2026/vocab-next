// تنضيف جمل السياق المحفوظة (اللي بتظهر تحت الكلمة في القايمة).
// المشكلة اللي اتنضفت: جمل محفوظة فيها HTML entities زي &nbsp; و&amp; و&quot;،
// وجمل فاضية أو مكررة. التنضيف بيحصل مرة واحدة على جهاز المستخدم،
// وبنسيب نسخة من القيم القديمة في kv تحت ctxclean:backup قبل أي تغيير.
import { dbAll } from '../js/db.js';
import { kvGet, kvSet } from '../js/store.js';

const FLAG = 'clean:ctx:1';
const BACKUP = 'ctxclean:backup';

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

// «apple: &nbsp;» بعد فك الترميز بتبقى «apple:» — مفيش جملة، فبتتشال.
const junkOnly = (s, term) => {
  const t = String(term || '').replace(/^ctx:/, '');
  let rest = s;
  if (t && rest.toLowerCase().startsWith(t.toLowerCase())) rest = rest.slice(t.length);
  rest = rest.replace(/^[\s:،,\-–—]+/, '').trim();
  return !hasWord(rest);
};

export async function cleanContextsOnce({ force = false } = {}) {
  let done = false;
  try { done = !force && !!(await kvGet(FLAG)); } catch { return { skipped: true }; }
  if (done) return { skipped: true };
  let rows = [];
  try { rows = await dbAll('kv'); } catch { return { skipped: true }; }
  const ctxRows = (rows || []).filter((r) => r && typeof r.key === 'string' && r.key.startsWith('ctx:'));
  const report = { keys: ctxRows.length, fixed: 0, dropped: 0, dupes: 0, emptied: 0, changedKeys: 0 };
  const backup = {};
  for (const row of ctxRows) {
    const list = Array.isArray(row.value) ? row.value : [];
    if (!list.length) continue;
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const raw = typeof item === 'string' ? item : (item && item.s);
      const s = decode(raw);
      if (!s || s.length < 3 || !hasWord(s) || junkOnly(s, row.key)) { report.dropped++; continue; }
      const norm = s.toLowerCase();
      if (seen.has(norm)) { report.dupes++; continue; }
      seen.add(norm);
      if (s !== String(raw == null ? '' : raw)) report.fixed++;
      out.push(typeof item === 'string' ? s : { ...item, s });
    }
    const same = out.length === list.length && out.every((x, i) => (typeof x === 'string' ? x : x.s) === (typeof list[i] === 'string' ? list[i] : list[i].s));
    if (same) continue;
    backup[row.key] = row.value;
    report.changedKeys++;
    if (!out.length) report.emptied++;
    try { await kvSet(row.key, out); } catch { /* المرة الجاية */ }
  }
  try { if (report.changedKeys) await kvSet(BACKUP, { at: Date.now(), rows: backup }); } catch { /* مش أساسي */ }
  try { await kvSet(FLAG, { at: Date.now(), ...report }); } catch { /* مش أساسي */ }
  try { window.__ctxClean = report; } catch { /* مش متصفح */ }
  return report;
}
