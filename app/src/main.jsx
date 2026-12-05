import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { load, getSync } from './store.js';
import { requestPersist } from './db.js';
import { syncNow } from './sync.js';
import { inArtifact } from './backup.js';
import { App } from './App.jsx';

// 保存データを読み終えてから表示する（読み込み前に取り込みが届いて上書きされないように）
load().finally(() => {
  createRoot(document.getElementById('root')).render(
    <Theme theme={neutralTheme} mode="system">
      <App />
    </Theme>,
  );
  // クラウド同期が有効なら起動時に同期する
  if (!inArtifact && getSync().passphrase) syncNow();
});
// データを消さないよう、ブラウザに永続化を頼む（起動のたびに頼む。iOS では一度認められても戻ることがあるため）
requestPersist();

// 開発時の動作確認用（本番ビルドには含まれない）
if (import.meta.env.DEV) {
  import('./store.js').then((s) => { window.__ongekiImport = s.importAny; });
}
