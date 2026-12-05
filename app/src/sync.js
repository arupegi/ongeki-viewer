// クラウド同期の制御（取得→マージ→保存）
import * as store from './store.js';
import { normalizePassphrase, deriveKeys, pullRemote, pushRemote, deleteRemote } from './cloud.js';

let inflight = null;
let timer = null;

async function pullMergePush(keys, { requireRemote = false } = {}) {
  const attempt = async (mustExist) => {
    const remote = await pullRemote(keys);
    if (mustExist && !remote) throw new Error('この合言葉のデータはクラウドにありません');
    if (remote) {
      const merged = store.mergeSnapshots(store.exportSnapshot(), remote.data);
      store.applySnapshot(merged);
    }
    return pushRemote(keys, store.exportSnapshot(), remote ? remote.rev : undefined);
  };

  try {
    return await attempt(requireRemote);
  } catch (err) {
    // 別の端末とぶつかったら1回だけやり直す
    if (err && err.code === 'conflict') return attempt(false);
    throw err;
  }
}

export function syncNow() {
  const passphrase = store.getSync().passphrase;
  if (!passphrase) return Promise.resolve(false);
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const keys = await deriveKeys(passphrase);
      const res = await pullMergePush(keys);
      if (store.getSync().passphrase === passphrase) {
        await store.setSync({ rev: res.rev, lastSyncAt: new Date().toISOString(), lastError: null });
      }
      return true;
    } catch (err) {
      const msg = (err && err.message) || '同期に失敗しました';
      if (store.getSync().passphrase === passphrase) {
        await store.setSync({ lastError: msg });
      }
      return false;
    } finally {
      inflight = null;
      store.notify();
    }
  })();

  store.notify();
  return inflight;
}

export function scheduleSync(delayMs = 2000) {
  if (!store.getSync().passphrase) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncNow();
  }, delayMs);
}

export async function startSync(passphrase, { isNew } = {}) {
  const p = normalizePassphrase(passphrase);
  if (!p) throw new Error('合言葉を入力してください');
  if (inflight) await inflight;

  const task = (async () => {
    try {
      const keys = await deriveKeys(p);
      const res = await pullMergePush(keys, { requireRemote: !isNew });
      await store.setSync({ passphrase: p, rev: res.rev, lastSyncAt: new Date().toISOString(), lastError: null });
    } finally {
      inflight = null;
      store.notify();
    }
  })();
  inflight = task;
  store.notify();
  return task;
}

export async function stopSync() {
  if (timer) { clearTimeout(timer); timer = null; }
  await store.setSync(null);
}

export async function deleteCloudData() {
  const passphrase = store.getSync().passphrase;
  if (!passphrase) return;
  const keys = await deriveKeys(passphrase);
  await deleteRemote(keys);
  await stopSync();
}

export function getSyncStatus() {
  const s = store.getSync();
  return {
    enabled: !!s.passphrase,
    lastSyncAt: s.lastSyncAt || null,
    lastError: s.lastError || null,
    running: !!inflight,
  };
}
