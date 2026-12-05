# クラウド同期（Cloudflare Workers + KV）設計

目的: ビューアの保存データ（store.js の S・J・CD）をクラウドに預け、iPhone の Safari に消されても取り戻せるようにし、端末間（iPhone・PC）で同じデータを使えるようにする。

## 方針
- 利用者が決める「合言葉」だけで使う（アカウント登録なし）。
- データは**ブラウザ側で暗号化してから**送る。サーバーは中身を読めない。
- 合言葉そのものはサーバーに送らない。合言葉から作った「保存場所ID」と「書きこみ用トークン」だけ送る。
- 同期は「取ってきて → 手元とまとめて → 送る」。二つの端末の書きこみがぶつかっても、どちらの記録も失わない。

## 1. Worker（新規フォルダ `C:\Users\purpl\Downloads\ongeki-viewer\sync-worker\`）

### ファイル
- `sync-worker/wrangler.toml`
  ```toml
  name = "ongeki-viewer-sync"
  main = "src/index.js"
  compatibility_date = "2026-11-01"
  [[kv_namespaces]]
  binding = "DATA"
  id = "KV_NAMESPACE_ID"   # デプロイ前に Claude が実際の ID に置き換える
  ```
- `sync-worker/src/index.js`（ES Modules 形式の Worker。`export default { async fetch(request, env) {...} }`）
- `sync-worker/package.json` は作らない（wrangler は npx で動かす）。

### API
すべて JSON 以外は `application/octet-stream`。`:id` は `/^[0-9a-f]{64}$/` に合わなければ 400。

| メソッド | パス | 内容 |
|---|---|---|
| OPTIONS | 任意 | CORS のプリフライト。204 |
| GET | `/v1/blob/:id` | 保存された暗号文をそのまま返す。ヘッダ `X-Rev`（数値）、`X-Updated-At`（ISO文字列）。無ければ 404 |
| PUT | `/v1/blob/:id` | 本文（暗号文、20 MiB まで。超えたら 413）を保存。ヘッダ `X-Write-Token`（64桁の16進）必須。任意で `X-Base-Rev` |
| DELETE | `/v1/blob/:id` | 削除。`X-Write-Token` 必須 |
| GET | `/v1/health` | `{"ok":true}` |

- 保存は KV の `env.DATA.put(id, body, { metadata })`、読みは `env.DATA.getWithMetadata(id, { type: 'arrayBuffer' })`。
- metadata は `{ rev, updatedAt, tokenHash, size }`。`tokenHash` は `X-Write-Token` の SHA-256（16進）。
- PUT の規則:
  - 既存データがあり、`tokenHash` が今回のトークンのハッシュと違う → 403 `{"error":"forbidden"}`。
  - `X-Base-Rev` があり、既存の `rev` と違う → 409 `{"error":"conflict","rev":<今のrev>}`。
  - 成功したら `rev` を既存+1（新規は1）にし、200 `{"rev":..,"updatedAt":..}` を返す。
- DELETE はトークンが一致したときだけ消す（無ければ 404、違えば 403）。成功は 200 `{"ok":true}`。
- CORS: リクエストの `Origin` が次のどれかなら、その値を `Access-Control-Allow-Origin` に返す（`Vary: Origin` も付ける）。それ以外は CORS ヘッダを付けない。
  - `https://arupegi.github.io`
  - `null`（ローカルの index.html）
  - `http://localhost:<任意のポート>`、`http://127.0.0.1:<任意のポート>`
  - `Access-Control-Allow-Methods: GET, PUT, DELETE, OPTIONS`、`Access-Control-Allow-Headers: Content-Type, X-Write-Token, X-Base-Rev`、`Access-Control-Expose-Headers: X-Rev, X-Updated-At`、`Access-Control-Max-Age: 86400`。
- エラー応答は `{"error":"..."}` の JSON。想定外の例外は 500。

## 2. クライアント暗号・通信（新規 `C:\Users\purpl\Downloads\ongeki-viewer\app\src\cloud.js`）
ブラウザの Web Crypto と CompressionStream だけを使う（ライブラリを足さない）。Node 24 でも同じコードが動くこと（テストで使う）。

```js
export const SYNC_URL = 'https://ongeki-viewer-sync.SUBDOMAIN.workers.dev'; // デプロイ後に Claude が書き換える
export function normalizePassphrase(p)   // NFKC、前後の空白を除く、空白の連続を1つに
export function generatePassphrase()     // 紛らわしい文字（0O1lI）を除いた英小文字＋数字から16文字、4文字ずつ「-」でつなぐ。crypto.getRandomValues を使う
export async function deriveKeys(passphrase) // → { id, token, key }
   //  id    = SHA-256("ongeki-viewer:id:" + p) の16進
   //  token = SHA-256("ongeki-viewer:write:" + p) の16進
   //  key   = PBKDF2(SHA-256, salt="ongeki-viewer:enc:v1", 150000回) → AES-GCM 256bit（encrypt/decrypt）
export async function encryptJson(obj, key)  // JSON.stringify → gzip（CompressionStream）→ AES-GCM（12バイトの乱数IV）
   //  結果のバイト列 = "OV1"（3バイト）+ IV(12) + 暗号文
export async function decryptJson(bytes, key) // 逆。先頭が "OV1" でない・復号に失敗 → Error('合言葉が違うか、データが壊れています')
export async function pullRemote(keys)       // GET。404 なら null。成功なら { data, rev, updatedAt }
export async function pushRemote(keys, data, baseRev) // PUT。409 なら err.code = 'conflict' の Error を投げる。成功なら { rev, updatedAt }
export async function deleteRemote(keys)
```
- 通信エラーは、日本語の分かりやすいメッセージの Error にする（例「クラウドにつながりませんでした」）。
- 合言葉から作る鍵は重い（PBKDF2）ので、同じ合言葉なら結果を変数にキャッシュしてよい。

## 3. 保存データとのつなぎ（`app/src/store.js` に追加。既存の関数の動きは変えない）
既存: `load()`, `save()`, `persist(key, value)`, `notify()`, `S`/`J`/`CD`, `importAny()`, `ingest()`, `backupJson()`, `clearAll()`, `playKey`, `keyOf`, `parseDate`。IndexedDB は `db.js` の `idbGet`/`idbSet`/`idbDelete`。

追加するもの:
- `export function exportSnapshot()` → `{ state: S, jackets: J, cardDetails: CD }`（参照ではなく構造化コピーでよい）。
- `export function applySnapshot(snap)` → S・J・CD を置き換え、3つとも persist し、notify。
- `export function mergeSnapshots(local, remote)` → まとめた snapshot を返す純粋関数（どちらも書き換えない）。規則:
  - `state.latest`: `latest.fetchedAt` が新しい方。片方が null ならもう片方。
  - `state.plays`: `playKey` で和集合。同じプレイが両方にあれば `detail` を持つ方。`parseDate(date)` の新しい順に並べる。
  - `state.pb`: キー `[type, uid || keyOf(e), at, to].join('|')` で和集合。`detail` を持つ方を優先。
  - `state.ratings`: `at` で和集合、`Date.parse(at)` の古い順。
  - `state.overrides`: `{ ...remote, ...local }`。
  - `state.lastBackupAt`: 新しい方。
  - `state.forceCards`: local の値。
  - `jackets`: `{ ...remote, ...local }`。
  - `cardDetails`: id ごとに `at` が新しい方。
- 同期設定は IndexedDB のキー `sync` に保存（**バックアップ（backupJson）や exportSnapshot には入れない**）:
  `{ passphrase, rev, lastSyncAt, lastError }`。読み書き用に `loadSync()`（load() の中から呼んで変数に入れる）、`getSync()`、`setSync(patch)` を作る。

## 4. 同期の流れ（新規 `app/src/sync.js`）
```js
export async function syncNow()          // 手動・自動の両方から呼ぶ。同時に2つ走らないよう、実行中は同じ Promise を返す
export function scheduleSync(delayMs=2000) // 連続した取り込みのあとに1回だけ syncNow
export async function startSync(passphrase, { isNew }) // 合言葉を保存して最初の同期。isNew=false（別端末で入力）のとき、クラウドに無ければ Error('この合言葉のデータはクラウドにありません')
export async function stopSync()          // この端末から合言葉を消す（クラウドのデータは残す）
export async function deleteCloudData()   // クラウドのデータを消してから stopSync
export function getSyncStatus()           // { enabled, lastSyncAt, lastError, running }
```
syncNow の中身:
1. 合言葉が無ければ何もしない。
2. `pullRemote` → あれば `mergeSnapshots(exportSnapshot(), remote.data)` を `applySnapshot`。
3. `pushRemote(keys, exportSnapshot(), remote ? remote.rev : undefined)`。
4. conflict なら 1 回だけ 2. からやり直す。
5. 成功で `setSync({ rev, lastSyncAt: new Date().toISOString(), lastError: null })`、失敗で `lastError` にメッセージ。状態が変わったら store の notify で画面を更新する（store から notify を使えるよう export してよい）。

自動同期:
- `store.importAny()` が成功したあと、同期が有効なら `scheduleSync()`。
- アプリ起動時（`main.jsx` で load が済んだあと）、同期が有効なら `syncNow()`。
- `setOverride` など保存のたびにまでは同期しない（取り込み時・起動時・手動だけ）。

## 5. 画面（`app/src/views/DataView.jsx` に「クラウド同期」カードを追加。既存のカードは残す）
「保存データとバックアップ」のカードの**上**に置く。Astryx の Card / Heading / Button / TextInput / Banner を使い、既存の見た目に合わせる。
- アーティファクト内（`inArtifact`、backup.js にある）では、カードの代わりに「クラウド同期は Web版で使えます」と1行だけ出す（CSP で外部に通信できないため）。
- 未設定のとき:
  - 説明（1〜2文）: 合言葉だけで使える。データは暗号化して送る。合言葉を忘れると取り戻せない。
  - 「新しく合言葉を作って始める」ボタン → `generatePassphrase()` で作った合言葉を大きく表示し、「コピー」ボタンと「メモしました。始める」ボタン。後者で `startSync(p, { isNew: true })`。
  - 「別の端末で使っている合言葉を入力」TextInput ＋「この合言葉で始める」ボタン → `startSync(p, { isNew: false })`。
- 設定済みのとき:
  - 状態: 最後の同期日時（`fmtDate`）、エラーがあればその文言（Banner warning）。
  - 「今すぐ同期」ボタン（実行中は isLoading）。
  - 「合言葉を表示」→ 押すと合言葉と「コピー」ボタンを出す。
  - 「この端末で同期をやめる」→ 画面内で確認（「消す／やめる」の2ボタン、confirm() は使わない）→ `stopSync()`。
  - 「クラウドのデータを消す」→ 同じく画面内で確認 → `deleteCloudData()`。
- 結果は既存の `notify()`（トースト）で知らせる。

## 6. その他
- `app/src/backup.js` の `backupOverdue(S)`: 同期が有効で、`lastSyncAt` が7日以内なら false を返す（同期していればバックアップの催促をしない）。
- `App.jsx` のバックアップ催促バナーはそのまま（backupOverdue の結果に従う）。

## 守ること
- 既存の取り込み・計算・表示の動きを変えない。
- `collector.js`、`build.js`、`pwa.js`、`app/src/rating.js`、`index.html`（ルート）、`dist/` は触らない。
- 新しい npm パッケージを足さない。
- コメントは既存と同じく日本語で、短く。
