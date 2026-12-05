// バックアップの保存（iPhone では共有シートから「ファイルに保存」や iCloud Drive を選べる）
import * as store from './store.js';

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
export const inArtifact = window.self !== window.top;

const fileName = () => {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `ongeki-viewer-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
};

// 共有シート（ファイル付き）が使えればそれで、使えなければダウンロードで保存する
export async function saveBackupFile() {
  const json = store.backupJson();
  const name = fileName();
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'オンゲキ レートビューアのバックアップ' });
      store.markBackup();
      return 'バックアップを保存しました';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'バックアップの保存をやめました';
    console.warn(e);
  }
  if (inArtifact) throw new Error('このページではファイルを保存できません。「バックアップをコピー」を使ってください');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  store.markBackup();
  return 'バックアップをダウンロードしました';
}

// バックアップをしばらく取っていないか（取り込んだデータがあるときだけ。クラウド同期が7日以内に済んでいれば出さない）
export function backupOverdue(S, days = 7) {
  if (!S.latest) return false;
  const sync = store.getSync();
  if (sync.passphrase && sync.lastSyncAt && Date.now() - Date.parse(sync.lastSyncAt) <= days * 86400000) return false;
  if (!S.lastBackupAt) return true;
  return Date.now() - Date.parse(S.lastBackupAt) > days * 86400000;
}
