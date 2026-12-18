import { useEffect, useMemo, useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { Switch } from '@astryxdesign/core/Switch';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Text } from '@astryxdesign/core/Text';
import { Banner } from '@astryxdesign/core/Banner';
import * as store from '../store.js';
import { DIFF_SHORT, fmt, Muted, RANK_LABEL, techRankOf } from '../ui.jsx';
import {
  CONST_LIST, RANK_OPTIONS, ACHIEVE_OPTIONS, GENRES, VERSIONS,
  loadSettings, saveSettings, defaultSettings, buildConstGroups,
  lampFlags, fetchCatalog, mergeWithCatalog,
} from '../constTable.js';
import { drawConstTableImage } from '../constImage.js';
import { canvasToTwitterBlob, formatBytes } from '../twitterImage.js';

const canDownload = window.self === window.top;
const DIFF_ORDER = ['LUNATIC', 'MASTER', 'EXPERT', 'ADVANCED', 'BASIC'];
const DONE_OPTIONS = [
  { value: 'done', label: '達成している' },
  { value: 'notyet', label: '達成していない' },
];
const CONST_OPTIONS = CONST_LIST.map((c) => ({ value: c.toFixed(1), label: c.toFixed(1) }));

export function ConstTableView({ data, openChart, notify }) {
  const [settings, setSettings] = useState(loadSettings);
  const [catalog, setCatalog] = useState(null);
  const [catState, setCatState] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [imgBusy, setImgBusy] = useState(false);

  const patch = (next) => {
    setSettings((prev) => {
      const merged = typeof next === 'function' ? next(prev) : { ...prev, ...next };
      saveSettings(merged);
      return merged;
    });
  };

  // 全曲カタログ（未プレイ含む）読み込み
  useEffect(() => {
    if (!settings.includeCatalog || catalog) return;
    let alive = true;
    setCatState('loading');
    fetchCatalog()
      .then((list) => { if (alive) { setCatalog(list); setCatState('ready'); } })
      .catch((e) => { if (alive) { setCatState('error'); notify('全曲カタログを読み込めませんでした: ' + e.message); } });
    return () => { alive = false; };
  }, [settings.includeCatalog, catalog, notify]);

  // プレイヤーデータと全曲カタログの結合（手動オーバーライド反映済みの data.scores を優先）
  const allCharts = useMemo(() => {
    const base = data.scores.map((s) => data.byUid.get(s.uid) || s);
    return settings.includeCatalog && catalog ? mergeWithCatalog(base, catalog) : base;
  }, [data, settings.includeCatalog, catalog]);

  const result = useMemo(() => buildConstGroups(allCharts, settings), [allCharts, settings]);
  const pct = result.totalCount ? ((result.markedCount / result.totalCount) * 100).toFixed(1) : '0.0';
  const missingJackets = useMemo(() => {
    if (settings.copyrightMode || data.sample) return 0;
    let n = 0;
    for (const g of result.groups) for (const it of g.items) if (!store.jacketOf(it.chart)) n++;
    return n;
  }, [result, settings.copyrightMode, data]);

  const toggleIn = (key, value) => {
    patch((prev) => {
      const cur = new Set(prev[key] || []);
      if (cur.has(value)) cur.delete(value); else cur.add(value);
      return { ...prev, [key]: [...cur] };
    });
  };

  const addCustomColor = () => {
    patch((prev) => ({
      ...prev,
      customColors: [...(prev.customColors || []), { id: Date.now() + Math.random(), score: 1009900, color: '#00eeff', stroke: false }],
    }));
  };
  const updateCustomColor = (idx, field, val) => {
    patch((prev) => {
      const next = [...(prev.customColors || [])];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, customColors: next };
    });
  };
  const removeCustomColor = (idx) => {
    patch((prev) => ({
      ...prev,
      customColors: (prev.customColors || []).filter((_, i) => i !== idx),
    }));
  };

  const exportImage = async (mode) => {
    if (!result.totalCount) { notify('表示中の譜面がありません'); return; }
    setImgBusy(true);
    try {
      const cv = await drawConstTableImage(data, result, settings, { getJacket: (c) => store.jacketOf(c) });
      const res = await canvasToTwitterBlob(cv);
      const info = `${res.width}×${res.height}px / ${formatBytes(res.size)}`;
      if (mode === 'copy') {
        await navigator.clipboard.write([new ClipboardItem({ [res.blob.type || 'image/png']: res.blob })]);
        notify(`マイ定数表の画像をコピーしました（${info}）`);
      } else {
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        const d = new Date(data.fetchedAt || Date.now());
        const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
        a.href = url;
        a.download = `ongeki-myconst-${ymd}.${res.ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        notify(`マイ定数表を保存しました（${info}・${res.ext.toUpperCase()}）`);
      }
    } catch (e) {
      notify(mode === 'copy'
        ? 'このブラウザでは画像をコピーできませんでした。PNGで保存してください'
        : '画像の生成に失敗しました: ' + e.message);
    } finally {
      setImgBusy(false);
    }
  };

  const resetAll = () => {
    const def = defaultSettings();
    saveSettings(def);
    setSettings(def);
    notify('マイ定数表の設定を初期状態に戻しました');
  };

  const diffSet = new Set(settings.diffs || []);
  const genreSet = new Set(settings.genres || []);
  const verSet = new Set(settings.versions || []);

  return (
    <div className="og-stack">
      <Card padding={4}>
        <div className="og-row og-space">
          <div className="og-stack" style={{ gap: 2 }}>
            <Heading level={2}>マイ定数表</Heading>
            <Muted>
              定数ごとに譜面を並べ、ランク・アチーブメント・スコアを重ねて表示します。
            </Muted>
          </div>
          <div className="og-row">
            <SegmentedControl value={settings.imageTheme} onChange={(v) => patch({ imageTheme: v })} label="画像テーマ" size="sm">
              <SegmentedControlItem value="classic" label="クラシック" />
              <SegmentedControlItem value="dark" label="ダーク" />
              <SegmentedControlItem value="light" label="ライト" />
            </SegmentedControl>
            <SegmentedControl value={String(settings.imageCols || '8')} onChange={(v) => patch({ imageCols: v })} label="画像列数" size="sm">
              <SegmentedControlItem value="8" label="8列" />
              <SegmentedControlItem value="10" label="10列" />
              <SegmentedControlItem value="12" label="12列" />
            </SegmentedControl>
            {canDownload && (
              <Button label={imgBusy ? '生成中…' : 'PNGで保存'} variant="primary" size="sm" onClick={() => exportImage('download')} isDisabled={imgBusy || !result.totalCount} />
            )}
            <Button label="画像をコピー" size="sm" onClick={() => exportImage('copy')} isDisabled={imgBusy || !result.totalCount} />
          </div>
        </div>

        {/* 基本設定（表示内容・ソート・難易度・定数範囲） */}
        <div className="og-ct-controls">
          <div className="og-ct-section">
            <div className="og-ct-label">表示内容</div>
            <SegmentedControl value={settings.display} onChange={(v) => patch({ display: v })} label="表示内容" size="sm">
              <SegmentedControlItem value="rank" label="ランク" />
              <SegmentedControlItem value="achieve" label="AB / FC" />
              <SegmentedControlItem value="score" label="スコア" />
              <SegmentedControlItem value="platinum" label="プラチナ☆" />
            </SegmentedControl>
          </div>

          <div className="og-ct-section">
            <div className="og-ct-label">ソート</div>
            <SegmentedControl value={settings.sort} onChange={(v) => patch({ sort: v })} label="ソート" size="sm">
              <SegmentedControlItem value="default" label="デフォルト" />
              <SegmentedControlItem value="scoreDesc" label="スコア降順" />
              <SegmentedControlItem value="scoreAsc" label="スコア昇順" />
            </SegmentedControl>
          </div>

          <div className="og-ct-section">
            <div className="og-ct-label">表示レベル（定数）範囲</div>
            <div className="og-row og-gap-sm">
              <Selector label="下限" isLabelHidden size="sm" value={settings.lvLow} onChange={(v) => patch({ lvLow: v })} options={CONST_OPTIONS} />
              <span className="og-muted">〜</span>
              <Selector label="上限" isLabelHidden size="sm" value={settings.lvHigh} onChange={(v) => patch({ lvHigh: v })} options={CONST_OPTIONS} />
            </div>
          </div>

          <div className="og-ct-section">
            <div className="og-ct-label">難易度</div>
            <div className="og-row og-gap-sm">
              {DIFF_ORDER.map((d) => (
                <ToggleButton key={d} size="sm" label={DIFF_SHORT[d]} isPressed={diffSet.has(d)} onPressedChange={() => toggleIn('diffs', d)} />
              ))}
            </div>
          </div>
        </div>

        {/* マーク条件 & 表示条件 */}
        <div className="og-ct-condgrid">
          <div className="og-ct-condbox">
            <div className="og-ct-label">マーク条件（オーバーレイを表示する条件）</div>
            <div className="og-row og-gap-sm">
              <SegmentedControl value={settings.markType} onChange={(v) => patch({ markType: v })} label="マーク条件種別" size="sm">
                <SegmentedControlItem value="rank" label="ランク" />
                <SegmentedControlItem value="achieve" label="アチーブメント" />
                <SegmentedControlItem value="score" label="スコア" />
              </SegmentedControl>
              {settings.markType === 'rank' && (
                <>
                  <Selector label="マークランク" isLabelHidden size="sm" value={settings.markRank} onChange={(v) => patch({ markRank: v })} options={RANK_OPTIONS} />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.markRankMode} onChange={(v) => patch({ markRankMode: v })} options={DONE_OPTIONS} />
                </>
              )}
              {settings.markType === 'achieve' && (
                <>
                  <Selector label="マークアチーブメント" isLabelHidden size="sm" value={settings.markAchieve} onChange={(v) => patch({ markAchieve: v })} options={ACHIEVE_OPTIONS} />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.markAchieveMode} onChange={(v) => patch({ markAchieveMode: v })} options={DONE_OPTIONS} />
                </>
              )}
              {settings.markType === 'score' && (
                <>
                  <input type="number" className="og-ct-numinput" min={0} max={1010000} step={100} value={settings.markScore}
                    onChange={(e) => patch({ markScore: e.target.value })} aria-label="マークスコア" />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.markScoreMode} onChange={(v) => patch({ markScoreMode: v })} options={DONE_OPTIONS} />
                </>
              )}
            </div>
          </div>

          <div className="og-ct-condbox">
            <div className="og-ct-label">表示条件（一覧に絞り込む条件）</div>
            <div className="og-row og-gap-sm">
              <SegmentedControl value={settings.dispType} onChange={(v) => patch({ dispType: v })} label="表示条件種別" size="sm">
                <SegmentedControlItem value="all" label="すべて" />
                <SegmentedControlItem value="rank" label="ランク" />
                <SegmentedControlItem value="achieve" label="アチーブメント" />
                <SegmentedControlItem value="score" label="スコア" />
              </SegmentedControl>
              {settings.dispType === 'rank' && (
                <>
                  <Selector label="表示ランク" isLabelHidden size="sm" value={settings.dispRank} onChange={(v) => patch({ dispRank: v })} options={RANK_OPTIONS} />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.dispRankMode} onChange={(v) => patch({ dispRankMode: v })} options={DONE_OPTIONS} />
                </>
              )}
              {settings.dispType === 'achieve' && (
                <>
                  <Selector label="表示アチーブメント" isLabelHidden size="sm" value={settings.dispAchieve} onChange={(v) => patch({ dispAchieve: v })} options={ACHIEVE_OPTIONS} />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.dispAchieveMode} onChange={(v) => patch({ dispAchieveMode: v })} options={DONE_OPTIONS} />
                </>
              )}
              {settings.dispType === 'score' && (
                <>
                  <input type="number" className="og-ct-numinput" min={0} max={1010000} step={100} value={settings.dispScore}
                    onChange={(e) => patch({ dispScore: e.target.value })} aria-label="表示スコア" />
                  <Selector label="達成条件" isLabelHidden size="sm" value={settings.dispScoreMode} onChange={(v) => patch({ dispScoreMode: v })} options={DONE_OPTIONS} />
                </>
              )}
            </div>
          </div>
        </div>

        {/* 詳細設定（折りたたみ） */}
        <div className="og-pad-top">
          <Collapsible trigger={<Text type="label">詳細設定（マーカー・ジャンル・バージョン・カスタム色区分）</Text>} defaultIsOpen={false}>
            <div className="og-ct-details">
              <div className="og-ct-switches">
                <Switch label="SSS以上のスコアを省略（'7500）" size="sm" value={settings.scoreCut} onChange={(v) => patch({ scoreCut: v })} />
                <Switch label="未プレイは表示しない" size="sm" value={settings.hideUnplayed} onChange={(v) => patch({ hideUnplayed: v })} />
                <Switch label="全曲カタログを読み込む（未プレイ曲も表示）" size="sm" value={settings.includeCatalog} onChange={(v) => patch({ includeCatalog: v })} />
                <Switch label="ABマーカー（金）を表示" size="sm" value={settings.markerAB} onChange={(v) => patch({ markerAB: v })} />
                <Switch label="FCマーカー（銀）を表示" size="sm" value={settings.markerFC} onChange={(v) => patch({ markerFC: v })} />
                <Switch label="FBマーカー（黄）を表示" size="sm" value={settings.markerFB} onChange={(v) => patch({ markerFB: v })} />
                <Switch label="タイル下部に曲名を表示" size="sm" value={settings.titleDisp} onChange={(v) => patch({ titleDisp: v })} />
                <Switch label="ボーナストラックを表示" size="sm" value={settings.bonusDisp} onChange={(v) => patch({ bonusDisp: v })} />
                <Switch label="著作権モード（ジャケット非表示）" size="sm" value={settings.copyrightMode} onChange={(v) => patch({ copyrightMode: v })} />
                <Switch label="自分で色区分を追加する" size="sm" value={settings.useCustomColors} onChange={(v) => patch({ useCustomColors: v })} />
              </div>

              {settings.useCustomColors && (
                <div className="og-ct-custombox">
                  <div className="og-row og-space">
                    <Text type="label">カスタム色区分</Text>
                    <Button label="区分を追加" size="sm" onClick={addCustomColor} />
                  </div>
                  {(settings.customColors || []).length === 0 && (
                    <Muted>「区分を追加」でスコア閾値ごとの文字色・縁取りを設定できます（例: 1009900点以上でシアン）。</Muted>
                  )}
                  {(settings.customColors || []).map((c, idx) => (
                    <div key={c.id || idx} className="og-row og-gap-sm">
                      <span className="og-hint">スコア</span>
                      <input type="number" className="og-ct-numinput" min={0} max={1010000} step={50} value={c.score}
                        onChange={(e) => updateCustomColor(idx, 'score', Number(e.target.value))} />
                      <span className="og-hint">色</span>
                      <input type="color" className="og-ct-color" value={c.color || '#00eeff'}
                        onChange={(e) => updateCustomColor(idx, 'color', e.target.value)} />
                      <Switch label="縁取り" size="sm" value={!!c.stroke} onChange={(v) => updateCustomColor(idx, 'stroke', v)} />
                      <Button label="削除" size="sm" variant="ghost" onClick={() => removeCustomColor(idx)} />
                    </div>
                  ))}
                </div>
              )}

              <div className="og-ct-filtergroup">
                <div className="og-row og-space">
                  <div className="og-ct-label">表示ジャンル</div>
                  <div className="og-row og-gap-sm">
                    <Button label="すべて選択" size="sm" variant="ghost" onClick={() => patch({ genres: [...GENRES] })} />
                    <Button label="すべて解除" size="sm" variant="ghost" onClick={() => patch({ genres: [] })} />
                  </div>
                </div>
                <div className="og-row og-gap-sm">
                  {GENRES.map((g) => (
                    <ToggleButton key={g} size="sm" label={g} isPressed={genreSet.has(g)} onPressedChange={() => toggleIn('genres', g)} />
                  ))}
                </div>
              </div>

              <div className="og-ct-filtergroup">
                <div className="og-row og-space">
                  <div className="og-ct-label">表示バージョン</div>
                  <div className="og-row og-gap-sm">
                    <Button label="すべて選択" size="sm" variant="ghost" onClick={() => patch({ versions: VERSIONS.map((v) => v.id) })} />
                    <Button label="すべて解除" size="sm" variant="ghost" onClick={() => patch({ versions: [] })} />
                  </div>
                </div>
                <div className="og-row og-gap-sm">
                  {VERSIONS.map((v) => (
                    <ToggleButton key={v.id} size="sm" label={v.label} isPressed={verSet.has(v.id)} onPressedChange={() => toggleIn('versions', v.id)} />
                  ))}
                </div>
              </div>

              <div className="og-row og-space">
                <Muted>設定はブラウザに自動保存されます。</Muted>
                <Button label="設定を初期値に戻す" size="sm" variant="ghost" onClick={resetAll} />
              </div>
            </div>
          </Collapsible>
        </div>
      </Card>

      {settings.includeCatalog && catState === 'loading' && (
        <Banner status="info" collapsible={false} title="全曲カタログを読み込んでいます…" description="otoge-db.net から全譜面の定数データを取得しています。" />
      )}
      {missingJackets > 0 && (
        <Banner status="info" collapsible={false} title={`PNG画像化用の保存済みジャケットが未取得の譜面が ${fmt(missingJackets)} 件あります`}
          description="画面上の表示はオンゲキNETから直接ジャケットを読み込みます。PNGで保存・コピーするときにもジャケットを含める場合は、「データ取り込み」からブックマークレットを再実行してください。" />
      )}

      {/* 達成サマリー */}
      <Card padding={3}>
        <div className="og-row og-space">
          <div className="og-row og-gap-sm">
            <span className="og-strong">{data.player?.name || 'プレイヤー'}のマイ定数表</span>
            <span className="og-muted og-num">
              マーク達成 <b style={{ color: 'var(--color-text-primary)' }}>{fmt(result.markedCount)}</b> / {fmt(result.totalCount)} 譜面（{pct}%）
            </span>
          </div>
          <div className="og-ct-progress" aria-hidden="true">
            <div className="og-ct-progress-bar" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Card>

      {/* 定数表本体 */}
      <div className={`og-ct-board og-ct-theme-${settings.imageTheme}`}>
        {result.groups.length === 0 ? (
          <div className="og-empty">条件に合う譜面がありません。定数範囲や難易度・表示条件を見直してください。</div>
        ) : (
          result.groups.map((g) => (
            <div key={g.label} className="og-ct-group">
              <div className="og-ct-tile og-ct-const-tile">
                <span className="og-num">{g.label}</span>
              </div>
              {g.items.map(({ chart, overlay }) => (
                <SongTile
                  key={chart.uid}
                  chart={chart}
                  overlay={overlay}
                  settings={settings}
                  jacket={settings.copyrightMode ? null : (store.jacketOf(chart) || chart.jacketUrl || null)}
                  onOpen={chart.played ? () => openChart(chart.uid) : null}
                />
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function SongTile({ chart, overlay, settings, jacket, onOpen }) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => { setImgFailed(false); }, [jacket]);
  const { isAB, isFC, isFB } = lampFlags(chart);
  const showAB = settings.markerAB && isAB;
  const showFC = settings.markerFC && isFC && !showAB;
  const showFB = settings.markerFB && isFB;
  const rank = chart.played && chart.techScore != null ? RANK_LABEL[techRankOf(chart.techScore)] : '未プレイ';
  const tip = `${chart.title} [${chart.diff} ${chart.const != null ? chart.const.toFixed(1) : ''}] ${chart.played ? `${fmt(chart.techScore)} (${rank})` : '未プレイ'}`;

  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag
      type={onOpen ? 'button' : undefined}
      className={`og-ct-tile og-ct-song og-ct-diff-${chart.diff}${overlay && overlay.dim ? ' is-marked' : ''}${!chart.played ? ' is-unplayed' : ''}`}
      title={tip}
      onClick={onOpen || undefined}
    >
      <div className="og-ct-inner">
        {jacket && !imgFailed ? (
          <img src={jacket} alt={chart.title} className="og-ct-img" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} />
        ) : (
          <div className="og-ct-ph">
            <span className="og-ct-ph-diff">{DIFF_SHORT[chart.diff]}</span>
            <span className="og-ct-ph-title">{chart.title}</span>
          </div>
        )}
      </div>

      {/* 左上: 未確定定数マーカー */}
      {chart.constEstimated && chart.const >= 10 && (
        <span className="og-ct-mk og-ct-mk-unknown" title="定数未確定"><span>?</span></span>
      )}

      {/* 右上: AB / FC / FB マーカー */}
      {showAB && <span className="og-ct-mk og-ct-mk-ab" title="ALL BREAK" />}
      {showFC && <span className="og-ct-mk og-ct-mk-fc" title="FULL COMBO" />}
      {showFB && <span className={`og-ct-mk og-ct-mk-fb${(showAB || showFC) ? ' is-shifted' : ''}`} title="FULL BELL" />}

      {/* 中央: オーバーレイ文字 */}
      {overlay && overlay.text && (
        <span
          className={`og-ct-overlay og-ct-ov-${overlay.size}${overlay.stroke ? ' is-stroke' : ''}${overlay.rainbow ? ' is-rainbow' : ''}`}
          style={!overlay.rainbow ? { color: overlay.color } : undefined}
        >
          {overlay.text}
        </span>
      )}

      {/* 下部: 曲名帯 */}
      {settings.titleDisp && (
        <span className="og-ct-titlebar">{chart.title}</span>
      )}
    </Tag>
  );
}
