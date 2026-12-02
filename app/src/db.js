// IndexedDB への保存（localStorage は iOS で容量が約5MBしかなく、データが増えると保存に失敗するため）
const DB_NAME = 'ongeki-viewer';
const STORE = 'kv';

let dbPromise = null;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB が使えません')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}
function tx(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    let result;
    Promise.resolve(fn(store)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('保存が中断されました'));
  }));
}
export function idbGet(key) {
  return tx('readonly', (s) => new Promise((resolve, reject) => {
    const r = s.get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
export function idbSet(key, value) { return tx('readwrite', (s) => { s.put(value, key); }); }
export function idbDelete(key) { return tx('readwrite', (s) => { s.delete(key); }); }

// ブラウザに「このサイトのデータを消さないで」と頼む。iOS では、ホーム画面に追加したアプリだと認められやすい
export async function requestPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (e) { return null; }
}
export async function storageInfo() {
  try {
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    return { persisted, usage: est ? est.usage : null, quota: est ? est.quota : null };
  } catch (e) { return { persisted: null, usage: null, quota: null }; }
}
