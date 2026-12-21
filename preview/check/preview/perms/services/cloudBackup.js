// نسخة احتياطية في حساب المستخدم (Supabase، الخطة المجانية): القوايم، حالة تعلّم الكلمات، الملاحظات، النشاط، الإعدادات، الصور المعلّمة.
// القاموس المخزّن (معاني الكلمات) مش داخل النسخة: بيتنزّل تاني لوحده من النت.
import { dbAll, dbClear, dbPut } from '../js/db.js';
import { kvGet, kvSet } from '../js/store.js';

const STORES = ['lists', 'states', 'notes', 'activity'];
// مفاتيح صغيرة بتخص المستخدم نفسه، وكانت بتضيع لما يفتح من جهاز جديد: الهدف اليومي وهدفه الكبير،
// سجل التحدي، ومسودة النص اللي كتبها. بقت جوه النسخة مع الإعدادات.
const KEEP_KEYS = new Set(['settings', 'imgHidden', 'dailyGoal', 'goalTarget', 'challengeLog', 'docDraft']);
const keepKv = (k) => KEEP_KEYS.has(k) || String(k).startsWith('ctx:');
const C = () => import('./community.js');

export async function cloudAvailable() { const c = await C(); return c.signedIn(); }
export async function buildSnapshot() {
  const data = { v: 1, at: new Date().toISOString(), stores: {} };
  for (const s of STORES) data.stores[s] = await dbAll(s);
  data.kv = (await dbAll('kv')).filter((r) => keepKv(r.key));
  return data;
}
export const summary = (d) => ({ lists: (d.stores?.lists || []).length, words: (d.stores?.states || []).length, at: d.at });

export async function backupNow() {
  const c = await C(); if (!c.signedIn()) throw new Error('not_signed_in');
  const data = await buildSnapshot();
  await c.rest('POST', 'cloud_backups', { user_id: c.session().user_id, data, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
  await kvSet('cloudBackupAt', Date.now());
  return summary(data);
}
export async function fetchBackup() {
  const c = await C(); if (!c.signedIn()) throw new Error('not_signed_in');
  const rows = await c.rest('GET', `cloud_backups?user_id=eq.${c.session().user_id}&select=data,updated_at`);
  return rows && rows[0] ? { data: rows[0].data, updated_at: rows[0].updated_at } : null;
}
export async function backupTime() {
  const c = await C(); if (!c.signedIn()) return null;
  const rows = await c.rest('GET', `cloud_backups?user_id=eq.${c.session().user_id}&select=updated_at`);
  return rows && rows[0] ? rows[0].updated_at : null;
}
export async function restoreFrom(data) {
  if (!data || data.v !== 1 || !data.stores) throw new Error('bad_backup');
  for (const s of STORES) { await dbClear(s); for (const r of data.stores[s] || []) await dbPut(s, r); }
  for (const r of data.kv || []) await dbPut('kv', r);
}
// بيشتغل لوحده بعد فتح التطبيق لو مسجّل دخول ومعدّى ١٢ ساعة على آخر نسخة. أي فشل بيتجاهل (مفيش نت مثلًا).
export async function autoBackupIfDue() {
  try {
    if (!(await cloudAvailable())) return;
    const last = (await kvGet('cloudBackupAt')) || 0;
    if (Date.now() - last < 12 * 3600e3) return;
    await backupNow();
  } catch { /* هنحاول المرة الجاية */ }
}
