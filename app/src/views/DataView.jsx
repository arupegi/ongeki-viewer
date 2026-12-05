import { useEffect, useRef, useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { Banner } from '@astryxdesign/core/Banner';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import * as store from '../store.js';
import { generatePassphrase } from '../cloud.js';
import { syncNow, startSync, stopSync, deleteCloudData, getSyncStatus } from '../sync.js';
import { BOOKMARKLET, LOADER, SITE_URL } from '../bookmarklet.gen.js';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { fmt, Muted } from '../ui.jsx';
import { saveBackupFile, isIOS, isStandalone, inArtifact } from '../backup.js';
import { storageInfo, requestPersist } from '../db.js';
import { fmtDate } from '../store.js';

const NET_URL = 'https://ongeki-net.com/ongeki-mobile/home/';

// React 19 は href に javascript: の URL を渡すと安全のため書き換える。ドラッグで登録できるよう、描画後に属性を直接入れる
const setBookmarkletHref = (code) => (el) => { if (el && el.getAttribute('href') !== code) el.setAttribute('href', code); };

export function DataView({ S, notify, go }) {
  const [paste, setPaste] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const bmRef = useRef(null);
  const loaderRef = useRef(null);
  const [info, setInfo] = useState(null);
  useEffect(() => { storageInfo().then(setInfo); }, [S]);
  const ios = isIOS(), standalone = isStandalone();

  const run = (text) => {
    try { notify(store.importAny(text)); go('rating'); }
    catch (e) { notify(e instanceof SyntaxError ? 'JSONとして読めませんでした。ブックマークレットの出力をそのまま使ってください。' : e.message); }
  };
  const readFile = (f) => { const r = new FileReader(); r.onload = () => run(String(r.result)); r.readAsText(f); };
  const copy = async (text, el) => {
    try { await navigator.clipboard.writeText(text); notify('コピーしました'); }
    catch (e) { if (el) { el.focus(); el.select(); } notify('自動でコピーできませんでした。選択された文字をコピーしてください'); }
  };
  const fromClipboard = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (!t.startsWith('{')) { notify('クリップボードにデータがありません。ブックマークレットの「データをコピー」を押してから戻ってください'); return; }
      run(t);
    } catch (e) { notify('クリップボードを読めませんでした。下の欄に貼り付けてください'); }
  };
  const backup = async () => { try { notify(await saveBackupFile()); } catch (e) { notify(e.message); } };
  const askPersist = async () => { const ok = await requestPersist(); notify(ok ? 'データを消さないよう、ブラウザに認めてもらえました' : 'ブラウザに認めてもらえませんでした（ホーム画面に追加すると認められやすくなります）'); setInfo(await storageInfo()); };
  const openNet = () => {
    const w = window.open(NET_URL, 'ongekiNet');
    if (!w) notify('新しいタブを開けませんでした。ポップアップの許可を確認してください');
  };

  return (
    <div className="og-stack">
      {ios && !standalone && !inArtifact && (
        <Banner status="warning" collapsible={false} title="iPhone・iPad では、ホーム画面に追加して使ってください"
          description="Safari は、7日ほど開かなかったサイトの保存データを自動で消します。ホーム画面に追加したアプリは、開いている限り消されにくくなります。共有ボタン（□に↑）→「ホーム画面に追加」で追加できます。Safari とホーム画面のアプリはデータが別々なので、今のデータは下の「バックアップをファイルに保存」で保存し、アプリ側で読み込んでください。" />
      )}
      <Card padding={5}>
        <Heading level={2}>データを取り込む</Heading>
        <ol className="og-steps">
          <li>
            <div className="og-step-title">このページのボタンからオンゲキNETを開く</div>
            <Muted>このページから開いたタブで実行すると、取得したデータがこのページに自動で届きます。ログインしていなければ、開いたタブでログインしてください。</Muted>
            <div className="og-row og-pad-top"><Button label="オンゲキNETを開く" variant="primary" onClick={openNet} /></div>
          </li>
          <li>
            <div className="og-step-title">開いたタブでブックマークレットを実行する</div>
            <Muted>終わってこのページに戻ると、取り込みが済んでいます。</Muted>
          </li>
          <li>
            <div className="og-step-title">自動で届かなかったとき</div>
            <Muted>ホーム画面のアプリから開いた場合などは、自動で届かないことがあります。そのときはブックマークレットの画面の「データをコピー」を押してから、ここに戻って下のボタンを押してください。</Muted>
            <div className="og-row og-pad-top"><Button label="クリップボードから取り込む" onClick={fromClipboard} /></div>
          </li>
        </ol>
        {inArtifact && (
          <div className="og-pad-top">
            <Banner status="info" collapsible={false} title="自動の取り込みは、Web版かダウンロードしたビューアで使えます"
              description={`Web版: ${SITE_URL}　このページでは、ブックマークレットが保存したJSONファイルを下から読み込んでください。`} />
          </div>
        )}
      </Card>

      <Card padding={5}>
        <Heading level={3}>ブックマークレットを登録する（最初の1回）</Heading>
        <Muted>短い版は、実行のたびに最新の取得プログラムをWeb版から読み込みます。スマホでも登録しやすく、今後プログラムを直しても入れ替えが要りません。</Muted>
        <div className="og-row og-pad-top">
          <a className="og-bm" href="#" ref={setBookmarkletHref(LOADER)} onClick={(e) => { e.preventDefault(); notify('このボタンはブックマークバーへドラッグして使います'); }}>オンゲキデータ取得</a>
          <Button label="短い版のコードをコピー" size="sm" variant="primary" onClick={() => copy(LOADER, loaderRef.current)} />
        </div>
        <textarea ref={loaderRef} className="og-code og-code-short" readOnly value={LOADER} aria-label="短い版のブックマークレット" />
        <div className="og-howto">
          <div><b>PC</b>：上のピンクのボタンをブックマークバーへドラッグ。</div>
          <div><b>iPhone（Safari）</b>：このページをブックマークに追加 → ブックマークを編集して、URL欄をコピーしたコードに置き換え。実行はオンゲキNETを開いた状態でブックマーク一覧から選ぶ。</div>
          <div><b>Android（Chrome）</b>：このページをブックマーク → 編集でURLをコードに置き換え。実行はオンゲキNETを開いた状態でアドレスバーにブックマーク名を入力し、候補に出たブックマークを押す。</div>
        </div>
        <Collapsible trigger={<Text type="label">完全版（Web版を使わずに動く・{fmt(BOOKMARKLET.length)}文字）</Text>} defaultIsOpen={false}>
          <div className="og-row og-pad-top">
            <a className="og-bm og-bm-sub" href="#" ref={setBookmarkletHref(BOOKMARKLET)} onClick={(e) => { e.preventDefault(); notify('このボタンはブックマークバーへドラッグして使います'); }}>オンゲキデータ取得（完全版）</a>
            <Button label="完全版のコードをコピー" size="sm" onClick={() => copy(BOOKMARKLET, bmRef.current)} />
          </div>
          <textarea ref={bmRef} className="og-code" readOnly value={BOOKMARKLET} aria-label="完全版のブックマークレット" />
        </Collapsible>
      </Card>

      <Card padding={5}>
        <Heading level={3}>ファイルから読み込む</Heading>
        <Muted>NETを別の方法で開いた場合は、ブックマークレットが ongeki-data-….json を保存します（クリップボードにもコピーされます）。</Muted>
        <div className={`og-drop ${over ? 'is-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); }}>
          <Text>JSONファイルをここにドロップ</Text>
          <Button label="ファイルを選ぶ" size="sm" onClick={() => fileRef.current && fileRef.current.click()} />
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <TextArea label="JSONを貼り付け" description="貼り付けると自動で読み込みます" value={paste}
          onChange={(v) => { setPaste(v); const t = v.trim(); if (t.startsWith('{') && t.endsWith('}')) { run(t); setPaste(''); } }} />
      </Card>

      <CloudSyncCard notify={notify} copy={copy} />

      <Card padding={5}>
        <Heading level={3}>保存データとバックアップ</Heading>
        <Muted>データはこの端末のブラウザの中だけに保存されます（取り込み {S.ratings.length}回・プレイ {fmt(S.plays.length)}件・自己ベスト更新 {fmt(S.pb.length)}件・手動の定数 {Object.keys(S.overrides).length}件）。消えてしまったときや、別の端末へ移すときのために、ときどきバックアップを保存してください。</Muted>
        <div className="og-storage">
          <div><span className="og-muted">最後のバックアップ</span> {S.lastBackupAt ? fmtDate(Date.parse(S.lastBackupAt)) : 'まだ取っていません'}</div>
          <div><span className="og-muted">データの保護</span> {info && info.persisted === true ? '有効（ブラウザが自動では消さない）' : info && info.persisted === false ? '未許可（ブラウザが消すことがあります）' : '確認できません'}
            {info && info.persisted === false && <> <button type="button" className="og-link" onClick={askPersist}>保護を頼む</button></>}</div>
          {info && info.usage != null && <div><span className="og-muted">使用量</span> {(info.usage / 1048576).toFixed(1)} MB</div>}
        </div>
        <div className="og-row og-pad-top">
          <Button label={ios ? 'バックアップをファイルに保存' : 'バックアップを保存'} size="sm" variant="primary" onClick={backup} />
          <Button label="バックアップをコピー" size="sm" onClick={() => { copy(store.backupJson(), null); store.markBackup(); }} />
        </div>
        <Muted>{ios ? '共有シートから「“ファイル”に保存」を選ぶと、iCloud Drive などに残せます。' : ''}復元は、保存したバックアップのファイルを上の「ファイルを選ぶ」で読み込むだけです。</Muted>
        <div className="og-row og-pad-top">
          {!confirmDel ? <Button label="保存データをすべて消す" size="sm" variant="destructive" onClick={() => setConfirmDel(true)} /> : (
            <>
              <Text>取り込んだデータ・履歴・手動の定数をすべて消します。元に戻せません。</Text>
              <Button label="消す" size="sm" variant="destructive" onClick={() => { store.clearAll(); setConfirmDel(false); notify('削除しました'); }} />
              <Button label="やめる" size="sm" variant="ghost" onClick={() => setConfirmDel(false)} />
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

// クラウド同期カード（アーティファクト内では1行の案内のみ）
function CloudSyncCard({ notify, copy }) {
  const [genPass, setGenPass] = useState(null);
  const [inputPass, setInputPass] = useState('');
  const [busy, setBusy] = useState(null);
  const [showPass, setShowPass] = useState(false);
  const [confirmAct, setConfirmAct] = useState(null);

  if (inArtifact) return <Muted>クラウド同期は Web版で使えます</Muted>;

  const status = getSyncStatus();
  const passphrase = store.getSync().passphrase;

  const startNew = async () => {
    if (!genPass || busy) return;
    setBusy('new');
    try {
      await startSync(genPass, { isNew: true });
      setGenPass(null);
      notify('クラウド同期を始めました');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  const startExisting = async () => {
    if (!inputPass.trim() || busy) return;
    setBusy('join');
    try {
      await startSync(inputPass, { isNew: false });
      setInputPass('');
      notify('クラウド同期を始めました');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  const manualSync = async () => {
    await syncNow();
    const { lastError } = getSyncStatus();
    notify(lastError || '同期しました');
  };

  const doStop = async () => {
    await stopSync();
    setConfirmAct(null);
    setShowPass(false);
    notify('この端末の同期をやめました');
  };

  const doDeleteCloud = async () => {
    if (busy) return;
    setBusy('delete');
    try {
      await deleteCloudData();
      setConfirmAct(null);
      setShowPass(false);
      notify('クラウドのデータを消しました');
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card padding={5}>
      <Heading level={3}>クラウド同期</Heading>
      {!status.enabled ? (
        <>
          <Muted>合言葉だけで端末間のデータを同期できます。データはブラウザで暗号化してから送るため、合言葉を忘れると取り戻せません。</Muted>
          <div className="og-pad-top">
            {!genPass ? (
              <Button label="新しく合言葉を作って始める" size="sm" variant="primary" isDisabled={!!busy}
                onClick={() => setGenPass(generatePassphrase())} />
            ) : (
              <div className="og-storage">
                <div className="og-muted">この合言葉をメモしてください（あとから確認もできます）</div>
                <div className="og-num og-strong" style={{ fontSize: 20, letterSpacing: '0.06em', userSelect: 'all', paddingBlock: 4 }}>{genPass}</div>
                <div className="og-row">
                  <Button label="コピー" size="sm" onClick={() => copy(genPass, null)} />
                  <Button label="メモしました。始める" size="sm" variant="primary" isLoading={busy === 'new'} onClick={startNew} />
                  <Button label="やめる" size="sm" variant="ghost" isDisabled={busy === 'new'} onClick={() => setGenPass(null)} />
                </div>
              </div>
            )}
          </div>
          <div className="og-row og-pad-top" style={{ alignItems: 'flex-end' }}>
            <TextInput label="別の端末で使っている合言葉を入力" placeholder="例: abcd-efgh-jkmn-2345" size="sm" width={260}
              value={inputPass} onChange={setInputPass} onEnter={startExisting} />
            <Button label="この合言葉で始める" size="sm" isLoading={busy === 'join'} isDisabled={!inputPass.trim() || busy === 'new'} onClick={startExisting} />
          </div>
        </>
      ) : (
        <>
          <Muted>取り込み時とアプリ起動時に自動で同期します。</Muted>
          <div className="og-storage">
            <div><span className="og-muted">最後の同期</span> {status.lastSyncAt ? fmtDate(Date.parse(status.lastSyncAt)) : 'まだ同期していません'}</div>
          </div>
          {status.lastError && (
            <div className="og-pad-top">
              <Banner status="warning" collapsible={false} title="前回の同期でエラーが起きました" description={status.lastError} />
            </div>
          )}
          <div className="og-row og-pad-top">
            <Button label="今すぐ同期" size="sm" variant="primary" isLoading={status.running} isDisabled={!!busy} onClick={manualSync} />
            <Button label={showPass ? '合言葉を隠す' : '合言葉を表示'} size="sm" onClick={() => setShowPass((v) => !v)} />
          </div>
          {showPass && (
            <div className="og-storage">
              <div className="og-row og-space">
                <span className="og-num og-strong" style={{ fontSize: 18, letterSpacing: '0.06em', userSelect: 'all' }}>{passphrase}</span>
                <Button label="コピー" size="sm" onClick={() => copy(passphrase, null)} />
              </div>
            </div>
          )}
          <div className="og-row og-pad-top">
            {confirmAct === null && (
              <>
                <Button label="この端末で同期をやめる" size="sm" onClick={() => setConfirmAct('stop')} />
                <Button label="クラウドのデータを消す" size="sm" variant="destructive" onClick={() => setConfirmAct('delete')} />
              </>
            )}
            {confirmAct === 'stop' && (
              <>
                <Text>この端末から合言葉を消します（クラウドのデータは残ります）。</Text>
                <Button label="消す" size="sm" variant="destructive" onClick={doStop} />
                <Button label="やめる" size="sm" variant="ghost" onClick={() => setConfirmAct(null)} />
              </>
            )}
            {confirmAct === 'delete' && (
              <>
                <Text>クラウドのデータを完全に消し、この端末の同期もやめます。元に戻せません。</Text>
                <Button label="消す" size="sm" variant="destructive" isLoading={busy === 'delete'} onClick={doDeleteCloud} />
                <Button label="やめる" size="sm" variant="ghost" isDisabled={busy === 'delete'} onClick={() => setConfirmAct(null)} />
              </>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
