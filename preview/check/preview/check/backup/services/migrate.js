// One-tap copy of the user's words from the OLD app (same browser, same site address) into this one.
// The old database is only READ. Nothing in it is changed or deleted. Rows already here are never overwritten.
import { dbGet, dbPut, dbAll, storeNames } from '../js/db.js';
import { notifyChange } from '../js/store.js';
const OLD = 'vocab-app';
const KEYS = { words: 'term', lists: 'id', states: 'term', notes: 'term', images: 'key', activity: 'day', kv: 'key' };
export async function oldAppExists() {
  try { if (!indexedDB.databases) return false; return (await indexedDB.databases()).some((d) => d.name === OLD); } catch { return false; }
}
function openOld() {
  return new Promise((resolve, reject) => { const req = indexedDB.open(OLD); req.onupgradeneeded = () => { try { req.transaction.abort(); } catch { /* ignore */ } };
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error || new Error('open failed')); req.onblocked = () => reject(new Error('blocked')); });
}
async function readAll(db, store) {
  if (!db.objectStoreNames.contains(store)) return [];
  return new Promise((resolve, reject) => { const r = db.transaction(store, 'readonly').objectStore(store).getAll(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}
export async function readOldSummary() {
  if (!(await oldAppExists())) return null;
  const db = await openOld(); try { const [w, l, s] = await Promise.all([readAll(db, 'words'), readAll(db, 'lists'), readAll(db, 'states')]); return { words: w.length, lists: l.length, states: s.length }; } finally { db.close(); }
}
export async function copyFromOld() {
  const db = await openOld(); let added = 0;
  try {
    for (const name of storeNames()) {
      const rows = await readAll(db, name);
      if (name === 'results') { if ((await dbAll('results')).length) continue; for (const r of rows) { const { id, ...rest } = r; await dbPut('results', rest); added++; } continue; }
      const key = KEYS[name]; if (!key) continue;
      for (const row of rows) { if (name === 'kv' && row.key === 'settings') continue; if (await dbGet(name, row[key]) === undefined) { await dbPut(name, row); added++; } }
    }
  } finally { db.close(); }
  notifyChange(); return added;
    }
