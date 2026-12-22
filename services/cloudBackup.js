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

// عدد الصفوف اللي بتفرق: كل حاجة النسخة بتحملها فعلًا — القوايم وحالة الكلمات والملاحظات والنشاط
// ومفاتيح المستخدم المحفوظة. صفر = مفيش بيانات مستخدم تتحفظ.
// كان بيعد القوايم والحالات بس، فنسخة فيها ملاحظات أو نشاط من غير قوايم كانت بتتحسب فاضية وتترفض.
// 'settings' مستثنى: بيتكتب لوحده أول ما التطبيق يفتح، فلو اتعد كل جهاز يبقى «مش فاضي» والنسخة الفاضية هتعدي.
const rowsOf = (d) => {
  const s = (d && d.stores) || {};
  const rows = ((s.lists) || []).length + ((s.states) || []).length + ((s.notes) || []).length + ((s.activity) || []).length;
  const kv = ((d && d.kv) || []).filter((r) => r && r.key !== 'settings').length;
  return rows + kv;
};

export async function backupNow() {
  const c = await C(); if (!c.signedIn()) throw new Error('not_signed_in');
  const data = await buildSnapshot();
  // ممنوع نرفع نسخة فاضية فوق نسخة فيها بيانات: النسخة الفاضية بتتبدّل مكان القديمة (upsert).
  if (!rowsOf(data)) throw new Error('empty_snapshot');
  await c.rest('POST', 'cloud_backups', { user_id: c.session().user_id, data, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
  await kvSet('cloudBackupAt', Date.now());
  // نسخة بتاريخها في جدول النسخ المتعددة (آخر ١٠ بتتحفظ). لو الجدول لسه مش موجود، النسخة الأساسية شغالة زي ما هي.
  try {
    const uid = c.session().user_id;
    await c.rest('POST', 'cloud_backup_versions', { user_id: uid, lists: (data.stores.lists || []).length, words: (data.stores.states || []).length, data }, 'return=minimal');
    const rows = await c.rest('GET', `cloud_backup_versions?user_id=eq.${uid}&select=id&order=created_at.desc`);
    // الحذف بالـid وبصاحب الصف مع بعض: مستخدم تاني ما يقدرش يمسح نسخة مش بتاعته حتى لو عرف الـid.
    for (const r of (rows || []).slice(10)) await c.rest('DELETE', `cloud_backup_versions?id=eq.${r.id}&user_id=eq.${uid}`, null, 'return=minimal');
  } catch { /* النسخ المتعددة مش متاحة */ }
  return summary(data);
}

// قايمة النسخ المحفوظة (آخر ١٠) — للعرض في صفحة التشخيص.
export async function listVersions(limit = 10) {
  const c = await C(); if (!c.signedIn()) return [];
  const rows = await c.rest('GET', `cloud_backup_versions?user_id=eq.${c.session().user_id}&select=id,created_at,lists,words&order=created_at.desc&limit=${limit}`);
  return rows || [];
}

export async function fetchVersion(id) {
  const c = await C(); if (!c.signedIn()) return null;
  // القراءة مقصورة على نسخ صاحب الجلسة: الـid لوحده مش كفاية.
  const rows = await c.rest('GET', `cloud_backup_versions?id=eq.${encodeURIComponent(String(id))}&user_id=eq.${c.session().user_id}&select=id,created_at,lists,words,data&limit=1`);
  const r = rows && rows[0];
  return r ? { id: r.id, updated_at: r.created_at, lists: r.lists, words: r.words, data: r.data } : null;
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
  // نسخة فاضية مش بتمسح حاجة: لو مفيش قوايم ولا كلمات، بنرفض قبل أي dbClear.
  if (!rowsOf(data)) throw new Error('empty_backup');
  // نسخة محلية مؤقتة قبل أي مسح، عشان نقدر نرجّع لو حصلت مشكلة.
  try { await kvSet('restore:pre', { at: Date.now(), data: await buildSnapshot() }); } catch { /* المساحة */ }
  for (const s of STORES) { await dbClear(s); for (const r of data.stores[s] || []) await dbPut(s, r); }
  for (const r of data.kv || []) await dbPut('kv', r);
}
// بيشتغل لوحده بعد فتح التطبيق لو مسجّل دخول ومعدّى ١٢ ساعة على آخر نسخة. أي فشل بيتجاهل (مفيش نت مثلًا).
export async function autoBackupIfDue() {
  try {
    if (!(await cloudAvailable())) return;
    // مفيش بيانات على الجهاز = مفيش رفع خالص (بعد مسح محلي، «آخر نسخة = ٠» مش سبب للرفع).
    if (!rowsOf(await buildSnapshot())) return;
    const last = (await kvGet('cloudBackupAt')) || 0;
    if (Date.now() - last < 12 * 3600e3) return;
    await backupNow();
  } catch { /* هنحاول المرة الجاية */ }
}
