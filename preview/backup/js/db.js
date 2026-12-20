// IndexedDB wrapper. All user data lives here, on the device.
const DB_NAME = 'kalima-app-backup';
const DB_VERSION = 1;
const STORES = {
  words: { keyPath: 'term' },       // cached dictionary entries
  lists: { keyPath: 'id' },         // vocabulary lists {id,name,terms[],createdAt}
  states: { keyPath: 'term' },      // learning state per word
  notes: { keyPath: 'term' },       // personal notes
  images: { keyPath: 'key' },       // saved images (blobs)
  results: { keyPath: 'id', autoIncrement: true }, // quiz + review results
  activity: { keyPath: 'day' },     // per-day activity (streak, study time)
  kv: { keyPath: 'key' },           // settings, translation cache, misc
};
let dbPromise;
export function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [name, opts] of Object.entries(STORES)) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, opts);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function run(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const out = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export const dbGet = (s, k) => run(s, 'readonly', (st) => st.get(k));
export const dbAll = (s) => run(s, 'readonly', (st) => st.getAll());
export const dbPut = (s, v) => run(s, 'readwrite', (st) => st.put(v));
export const dbDelete = (s, k) => run(s, 'readwrite', (st) => st.delete(k));
export const dbClear = (s) => run(s, 'readwrite', (st) => st.clear());
export const storeNames = () => Object.keys(STORES);
