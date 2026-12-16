# オンゲキ レートビューア 引き継ぎ資料（2026-12-17 時点）

オンゲキNET（ongeki-net.com）から自分のデータをブックマークレットで取り出し、Re:Fresh 方式のレーティング枠・スコア・プレイ履歴・自己ベスト・カードを表示するWebアプリ。

## 1. いまの状態

| 項目 | 場所・状態 |
|---|---|
| Web版（本番） | https://arupegi.github.io/ongeki-viewer/ （GitHub Pages、main ブランチのルートを配信。push から1〜2分で反映） |
| リポジトリ | https://github.com/arupegi/ongeki-viewer （ローカル: `C:\Users\purpl\Downloads\ongeki-viewer`）。最新は `c2ed3c0`、未コミットの変更なし |
| 同期用 Worker | https://ongeki-viewer-sync.cmkt-7f4k9x.workers.dev （Cloudflare、`/v1/health` で `{"ok":true}`）。KV namespace `ongeki-viewer-sync`（id `128edac76fb9493d911610ecc85222cf`） |
| claude.ai アーティファクト | https://claude.ai/artifact/A5n7zhYJ6Vd3FfYMUz4znH （`dist/ongeki-viewer.html` を公開したもの。クラウド同期・自動取り込み・画像は使えない。最後の更新は iOS 対策の版で、クラウド同期の版は未反映） |
| ローカル版 | `index.html` をブラウザで直接開ける（Web版と同じファイル） |

動作確認済み：実データでの取得とレーティング計算（公式表示と一致）、取り込み・表示、画像化、クラウド同期（ローカル／本番の Worker で23項目のテスト、ブラウザで開始〜削除）。
未確認：iPhone 実機での同期・ホーム画面アプリからの自動取り込み、スマホでの短いブックマークレットの実行。

## 2. 構成

```
collector.js        ブックマークレットの本体（オンゲキNET上で動く。ビルドで minify して dist/bookmarklet.txt と app/src/bookmarklet.gen.js に）
build.js            node build.js：ブックマークレット生成 → vite build → index.html / dist/ongeki-viewer.html / PWA アイコン・manifest
pwa.js              ホーム画面用アイコン（PNG を自前で生成）と manifest.webmanifest
app/                ビューア（React 19 + Astryx 0.7.8 + Vite 8、vite-plugin-singlefile で1ファイルに）
  src/rating.js     レーティング計算・定数の逆算（inferConstants）
  src/store.js      保存データ（IndexedDB）・取り込み（ingest）・同期用のスナップショットとマージ
  src/db.js         IndexedDB と navigator.storage.persist
  src/cloud.js      同期の暗号化（PBKDF2→AES-GCM、gzip）と Worker との通信
  src/sync.js       同期の流れ（取る→まとめる→送る）
  src/backup.js     バックアップ保存（共有シート／ダウンロード）と催促の判定
  src/frameImage.js レート枠の画像化（Canvas）
  src/views/*.jsx   各タブの画面
sync-worker/        Cloudflare Worker（src/index.js）と wrangler.toml
docs/cloud-sync-design.md  クラウド同期の設計書
```

### データの流れ
1. ビューアの「オンゲキNETを開く」で開いたタブでブックマークレットを実行。
2. collector.js がNETのページを読み、`window.opener` へ `postMessage` で送る（ping/pong で送り先が `null` か `https://arupegi.github.io` のときだけ）。届かないときは「データをコピー」「ファイルに保存」。
3. ビューアの store.js が ingest（前回との差分から自己ベスト履歴を作る）→ IndexedDB に保存 → 同期が有効ならクラウドへ。

## 3. 作業のしかた

```powershell
cd C:\Users\purpl\Downloads\ongeki-viewer
node build.js            # 初回は cd app; npm install
git add -A; git commit -m "..."; git push   # Web版に反映
```
- 短いブックマークレットは毎回 Web版の `collector.js` を読むので、collector.js を直して push すれば利用者側の入れ替えは不要。
- Worker の更新：`cd sync-worker; npx wrangler@4.165.0 deploy`（このPCは wrangler にログイン済み）。
- アーティファクトの更新：`dist/ongeki-viewer.html` を claude-artifacts の publish で同じ slug に出す。
- `.wrangler/` と `node_modules/` は git に入れない（.gitignore 済み）。
- コード記述の分担：設計・テスト・小さな修正は Claude、まとまった実装は Antigravity（`agy -p`）。クラウド同期は Antigravity が書いた。

## 4. 仕様の要点（ハマりどころ）

### レーティング（Re:Fresh 以降）
- 全体 = （新曲枠10 + ベスト枠50 + P枠50 の単曲レート合計）÷ 50、**3枠を合計してから**小数第3位切り捨て（枠ごとに切り捨てると 0.001 ずれる）。
- 単曲レート = 定数 + スコア補正（80万 −6.0 / 90万 −4.0 / 97万 0 / 99万 +0.75 / 100万 +1.25 / 100.75万 +1.75 / 101万 +2.0、間は線形・0.001未満切り捨て）+ ランク（SS/SSS/SSS+ = 0.1/0.2/0.3）+ ランプ（FC/AB/AB+ = 0.1/0.3/0.35）+ FB 0.05。
- P枠 = ☆数 × 定数² ÷ 1000（94/95/96/97/98% で ☆1〜5、虹☆5 も ☆5）。
- 新曲枠は **Re:Fresh Act.2 の曲だけ**（Re:Fresh Act.1 はベスト枠）。collector が NET の新曲枠の曲から現バージョンを判定する。
- 定数は otoge-db.net。未登録は NET のレート対象曲の並び順と公式レート一致から逆算（「計」印）。
- 同名曲（Singularity など）は diff:title では区別できないので uid（ジャンル＋連番）で扱う。

### オンゲキNET
- **短時間の連続アクセスで制限（エラー200001）がかかる。** 同時4本・80ms間隔で実際に制限された。今はページの読み込み開始を 350ms 間隔で直列。速くするときは「読むページを減らす」方で。
  - スコアは前回からのプレイに出た難易度だけ、プレイ詳細は未取得分だけ、カード一覧は7日ごと、カード性能は未取得分だけ、ジャケットは未取得分だけ。
- 詳細ページ・カード詳細の idx はセッションごとに変わる。カードの識別はカード画像のファイル名。
- 超開花は一覧の `card_icon_chokaika.png`（開花の印は付かない）。
- 判定色は本家（CB 黄 / B 橙 / HIT 水色 / MISS 灰）。

### ブラウザまわり
- React 19 は `href` の `javascript:` URL を書き換えるので、ブックマークレットのリンクは ref で属性を直接入れている（DataView.jsx の `setBookmarkletHref`）。
- iOS Safari は7日ほど開かないサイトの保存データを消す（ITP）。対策：IndexedDB、`storage.persist()`、ホーム画面に追加（PWA）、バックアップ催促、クラウド同期。Safari とホーム画面アプリは保存領域が別。
- ビルド結果に U+FFFD が入るとアーティファクト公開で弾かれるので、build.js でエスケープしている。

### クラウド同期
- 合言葉 → SHA-256 で保存場所ID・書きこみトークン、PBKDF2(15万回) で AES-GCM 鍵。合言葉自体は送らない。合言葉を忘れると復元不可。
- Worker は KV に暗号文を保存（20 MiB まで）。`X-Base-Rev` で楽観ロック、競合時は1回取り直してマージ。
- CORS 許可：`https://arupegi.github.io`、`null`（ローカル）、`localhost`/`127.0.0.1`。

## 5. 次にやるとよいこと
1. iPhone 実機で、ホーム画面アプリ＋クラウド同期＋自動取り込み（無理なら「データをコピー」）を通しで確認する。
2. claude.ai アーティファクトを最新の `dist/ongeki-viewer.html` で更新する（同期は使えない旨はページ内に表示される）。
3. 取得済みカードの性能は読み直さない仕様なので、レベル上げ・開花後の性能が古くなる。必要なら「このカードの性能を読み直す」操作を足す。
4. ビューアの1ファイルが約1.3MB（React + Astryx）。重いと感じたら Astryx の使用部品を減らすか、コード分割をやめた形のまま tree-shaking を見直す。
5. otoge-db に新曲の定数が入ると逆算値（計）が実値に置き換わる。逆算と実値がずれていたら inferConstants の見直し材料になる。
