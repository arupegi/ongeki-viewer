// 保存データ・取り込み・計算済みデータ
import R from './rating.js';
import { idbGet, idbSet, idbDelete } from './db.js';
import { scheduleSync } from './sync.js';

export const STORE_KEY = 'ongekiViewer.v1';
const JACKET_KEY = 'ongekiViewer.jackets.v1';
const CARD_KEY = 'ongekiViewer.cardDetails.v1';
export const DIFFS = ['BASIC', 'ADVANCED', 'EXPERT', 'MASTER', 'LUNATIC'];
export const keyOf = (c) => c.diff + ':' + c.title;
export const playKey = (p) => [p.date, p.diff, p.title, p.techScore, p.battleScore].join('|');

const empty = () => ({ latest: null, ratings: [], pb: [], plays: [], overrides: {}, scoreHistory: {} });
const emptySync = () => ({ passphrase: null, rev: 0, lastSyncAt: null, lastError: null });
let S = empty();
let J = {}; // ジャケット画像 { ファイル名: dataURL }
let CD = {}; // カードの性能 { カード画像のファイル名: 詳細 }
let SYNC = emptySync(); // クラウド同期の設定（バックアップ・スナップショットには入れない）
let memoryOnly = false;
let saveError = null;
let version = 0;
const listeners = new Set();
export const notify = () => { version++; listeners.forEach((f) => f()); };

// 保存は IndexedDB（キー: state / jackets / cardDetails）。以前の版の localStorage のデータは初回に移す
const lsGet = (k) => { try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } };
export async function load() {
  try {
    const [st, jk, cd] = await Promise.all([idbGet('state'), idbGet('jackets'), idbGet('cardDetails')]);
    if (st) {
      S = Object.assign(empty(), st); J = jk || {}; CD = cd || {};
    } else {
      // 移行: localStorage → IndexedDB
      const old = lsGet(STORE_KEY);
      if (old) {
        S = Object.assign(empty(), old); J = lsGet(JACKET_KEY) || {}; CD = lsGet(CARD_KEY) || {};
        await Promise.all([idbSet('state', S), idbSet('jackets', J), idbSet('cardDetails', CD)]);
        try { [STORE_KEY, JACKET_KEY, CARD_KEY].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* 消せなくても問題なし */ }
      }
    }
  } catch (e) {
    // IndexedDB が使えない環境では localStorage を読むだけ読む
    console.warn(e);
    memoryOnly = true;
    const old = lsGet(STORE_KEY);
    if (old) { S = Object.assign(empty(), old); J = lsGet(JACKET_KEY) || {}; CD = lsGet(CARD_KEY) || {}; }
  }
  await loadSync();
  notify();
}
// 同期設定の読み書き（IndexedDB のキー 'sync' に保存）
export async function loadSync() {
  try {
    const s = await idbGet('sync');
    SYNC = s ? Object.assign(emptySync(), s) : emptySync();
  } catch (e) {
    SYNC = emptySync();
  }
  return SYNC;
}
export const getSync = () => SYNC;
export function setSync(patch) {
  SYNC = patch ? Object.assign({}, SYNC, patch) : emptySync();
  const p = SYNC.passphrase
    ? idbSet('sync', SYNC).catch((e) => console.warn(e))
    : idbDelete('sync').catch((e) => console.warn(e));
  notify();
  return p;
}
function persist(key, value) {
  idbSet(key, value).then(() => { if (memoryOnly || saveError) { memoryOnly = false; saveError = null; notify(); } })
    .catch((e) => { console.warn(e); memoryOnly = true; saveError = String(e && e.message || e); notify(); });
}
function saveCardDetails() { persist('cardDetails', CD); }
export const getCardDetails = () => CD;
// カードの識別子（カード画像のファイル名）。古い取り込みのカードには id が無いので画像URLから作る
export const cardId = (c) => c.id || (c.imageUrl ? String(c.imageUrl).split('/').pop() : null);
function saveJackets() { persist('jackets', J); }
export const getJackets = () => J;
export const jacketName = (s) => (s && s.jacketUrl ? String(s.jacketUrl).split('/').pop() : null);
export const jacketOf = (s) => { const n = jacketName(s); return n ? J[n] || null : null; };
function save() {
  persist('state', S);
  notify();
}
export const getState = () => S;
export const getVersion = () => version;
export const isMemoryOnly = () => memoryOnly;
export const getSaveError = () => saveError;
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
// バックアップを取った日時を記録する（しばらく取っていなければ知らせるため）
export function markBackup() { S.lastBackupAt = new Date().toISOString(); save(); }

// ---------- プレイヤーレベル ----------
// NETの表示は「転生回数」と「その周のレベル」。転生1回 = 100レベルなので、通算レベルは 転生回数×100 + 表示レベル
export const totalLevel = (p) => (p && p.level != null ? (p.reincarnation || 0) * 100 + p.level : null);

// ---------- 日付 ----------
export const parseDate = (s) => {
  if (!s) return 0;
  if (String(s).includes('T')) return Date.parse(s);
  const m = String(s).match(/(\d{4})\D(\d{1,2})\D(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : 0;
};
export const fmtDate = (s) => {
  const t = typeof s === 'number' ? s : parseDate(s);
  if (!t) return '—';
  const d = new Date(t); const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const dayKey = (s) => {
  const t = typeof s === 'number' ? s : parseDate(s);
  if (!t) return null;
  const d = new Date(t); const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
function upsertDaily(hist, uid, day, score) {
  if (!uid || !day || score == null) return;
  const list = hist[uid] || (hist[uid] = []);
  const ex = list.find((e) => e.d === day);
  if (ex) { if (score > ex.s) ex.s = score; }
  else { list.push({ d: day, s: score }); list.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)); }
}
// 譜面の日別自己ベスト推移（保存済み scoreHistory + 過去のプレイ履歴・更新履歴・現在の自己ベストを統合）
export function scoreHistoryOf(state, data, uid) {
  const s = (data && data.scores || []).find((x) => x.uid === uid);
  const byDay = new Map();
  const put = (day, score) => {
    if (!day || score == null) return;
    const prev = byDay.get(day);
    if (prev == null || score > prev) byDay.set(day, score);
  };
  const saved = (state && state.scoreHistory && state.scoreHistory[uid]) || [];
  for (const e of saved) put(e.d, e.s);
  if (s && state) {
    for (const p of (state.plays || [])) {
      if (p.techScore == null || keyOf(p) !== keyOf(s)) continue;
      if (uid.includes('#') && (chartForPlay(data.scores, p) || {}).uid !== uid) continue;
      put(dayKey(p.date), p.techScore);
    }
    for (const e of (state.pb || [])) {
      if (e.type !== 'tech' || e.to == null) continue;
      if (e.uid ? e.uid !== uid : keyOf(e) !== keyOf(s)) continue;
      put(dayKey(e.at), e.to);
    }
  }
  if (s && s.played && s.techScore != null) {
    const today = dayKey(data && data.fetchedAt) || dayKey(Date.now());
    if (byDay.size === 0 || (byDay.has(today) && s.techScore > byDay.get(today))) {
      put(today, s.techScore);
    } else if (today) {
      // 最新の取り込み時点で自己ベストが履歴の最大値より高ければ、その日の自己ベストとして補完
      const maxRecorded = Math.max(...byDay.values());
      if (s.techScore > maxRecorded) put(today, s.techScore);
    }
  }
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([day, score]) => {
      const [y, m, d] = day.split('-').map(Number);
      const x = new Date(y, m - 1, d, 12, 0, 0).getTime();
      return { day, x, y: score, label: `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}  ${score.toLocaleString('ja-JP')}` };
    });
}

// ---------- 計算 ----------
export function derive(base, overrides) {
  let scores = R.assignUids(base.scores || []);
  const inferred = R.inferConstants(scores, base.ratingTarget, base.player && base.player.rating, overrides);
  scores = R.applyInferred(scores, inferred);
  const comp = R.compute(scores, overrides);
  const rt = base.ratingTarget || {};
  const netSet = (k) => new Set((rt[k] || []).map((e) => (R.matchEntry(scores, e) || {}).uid).filter(Boolean));
  comp.net = { new: netSet('new'), best: netSet('best'), platinum: netSet('platinum') };
  const byUid = new Map(comp.charts.map((c) => [c.uid, c]));
  return { ...base, scores, comp, inferred, byUid };
}
// プレイ（曲名＋難易度）から譜面を探す。同名曲は自己ベストが一致するものを優先
export function chartForPlay(scores, p) {
  const c = scores.filter((s) => keyOf(s) === keyOf(p));
  return c.find((s) => s.techScore === p.techScore) || c[0] || null;
}

// ---------- 取り込み ----------
function bestMap(scores) {
  const m = {};
  R.assignUids(scores || []).forEach((s) => {
    if (s.played) m[s.uid] = { ts: s.techScore, lamp: s.lamp, fb: !!s.fullBell, p: s.platinum ? s.platinum.score : null, title: s.title, diff: s.diff, key: keyOf(s) };
  });
  return m;
}
const LAMP_RANK = { null: 0, undefined: 0, FC: 1, AB: 2, 'AB+': 3 };
function playEvent(p, uid, from, src) {
  return {
    at: p.date, type: 'tech', uid, title: p.title, diff: p.diff, from, to: p.techScore, src,
    playKey: playKey(p), detail: p.detail || null,
    play: { battleScore: p.battleScore, overDamage: p.overDamage, lamp: p.lamp, fullBell: p.fullBell, battleRank: p.battleRank },
  };
}

export function ingest(input) {
  if (!input || !input.scores || !input.player) throw new Error('オンゲキデータの形式ではありません。');
  const prev = S.latest;
  // スコアを一部の難易度しか読まなかった回は、残りの難易度を前回の値から引き継ぐ
  let data = input;
  if (Array.isArray(input.scoreDiffs) && prev && prev.scores) {
    const kept = prev.scores.filter((s) => !input.scoreDiffs.includes(s.diff));
    data = { ...input, scores: [...input.scores, ...kept], chartCount: prev.chartCount };
  }
  const at = data.fetchedAt || new Date().toISOString();
  const prevBest = prev ? bestMap(prev.scores) : null;
  const curBest = bestMap(data.scores);
  const uidsFor = (p) => Object.keys(curBest).filter((u) => curBest[u].key === keyOf(p));
  const incoming = new Map((data.playlog || []).map((p) => [playKey(p), p]));
  S.plays.forEach((p) => { const n = incoming.get(playKey(p)); if (n && n.detail && !p.detail) p.detail = n.detail; });
  S.pb.forEach((e) => { const n = e.playKey && incoming.get(e.playKey); if (n && n.detail && !e.detail) e.detail = n.detail; });
  const known = new Set(S.plays.map(playKey));
  const newPlays = (data.playlog || []).filter((p) => !known.has(playKey(p)));
  const chrono = newPlays.map((p, i) => ({ p, i })).sort((a, b) => parseDate(a.p.date) - parseDate(b.p.date) || b.i - a.i).map((x) => x.p);
  const events = [];
  if (prevBest) {
    const running = JSON.parse(JSON.stringify(prevBest));
    chrono.forEach((p) => {
      if (p.techScore == null) return;
      const cands = uidsFor(p);
      const uid = cands.length === 1 ? cands[0] : cands.find((u) => curBest[u].ts === p.techScore) || cands.find((u) => running[u] && running[u].ts < p.techScore && curBest[u].ts >= p.techScore);
      if (!uid) return;
      const r = running[uid];
      if (!r || p.techScore > r.ts) {
        events.push(playEvent(p, uid, r ? r.ts : null, 'play'));
        running[uid] = Object.assign(r || {}, { ts: p.techScore });
      }
    });
    Object.entries(curBest).forEach(([u, c]) => {
      const b = prevBest[u];
      const covered = events.some((e) => e.type === 'tech' && e.uid === u && e.to === c.ts);
      const base = { at, uid: u, title: c.title, diff: c.diff, src: 'snapshot' };
      if ((!b || c.ts > b.ts) && !covered) events.push({ ...base, type: 'tech', from: b ? b.ts : null, to: c.ts });
      if (b && LAMP_RANK[c.lamp] > LAMP_RANK[b.lamp]) events.push({ ...base, type: 'lamp', from: b.lamp || null, to: c.lamp });
      if (b && c.fb && !b.fb) events.push({ ...base, type: 'fb', from: null, to: 'FULL BELL' });
      if (b && c.p != null && (b.p == null || c.p > b.p)) events.push({ ...base, type: 'plat', from: b.p, to: c.p });
    });
  } else {
    const seen = new Set();
    chrono.forEach((p) => {
      const uid = uidsFor(p).find((u) => curBest[u].ts === p.techScore);
      if (uid && !seen.has(uid)) { seen.add(uid); events.push(playEvent(p, uid, null, 'first')); }
    });
  }
  const comp = derive(data, S.overrides).comp;
  // 日別の自己ベストをスコア推移に記録する
  if (!S.scoreHistory) S.scoreHistory = {};
  const today = dayKey(at) || dayKey(Date.now());
  for (const p of (data.playlog || [])) {
    if (p.techScore == null) continue;
    const cands = uidsFor(p);
    const uid = cands.length === 1 ? cands[0] : cands.find((u) => curBest[u].ts === p.techScore) || cands[0];
    if (uid) upsertDaily(S.scoreHistory, uid, dayKey(p.date) || today, p.techScore);
  }
  for (const [u, c] of Object.entries(curBest)) {
    if (c.ts == null) continue;
    const list = S.scoreHistory[u];
    const b = prevBest && prevBest[u];
    const hasToday = list && list.some((e) => e.d === today);
    if (!list || !list.length || !b || c.ts > b.ts || hasToday) {
      upsertDaily(S.scoreHistory, u, today, c.ts);
    }
  }
  S.plays = S.plays.concat(newPlays).sort((a, b) => parseDate(b.date) - parseDate(a.date));
  S.pb = S.pb.concat(events.map((e) => ({ ...e, importedAt: at })));
  S.ratings = S.ratings.filter((r) => r.at !== at)
    .concat([{ at, official: data.player.rating, max: data.player.ratingMax, computed: comp.total, part: comp.part }])
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // ジャケット: 今回の分を足して保持する（レート枠画像・マイ定数表で使う）
  if (data.jackets && Object.keys(data.jackets).length) {
    J = { ...J, ...data.jackets };
    saveJackets();
  }
  const { jackets, jacketNames, cardDetails, ...rest } = data; // eslint-disable-line no-unused-vars
  // カードを読まなかった回（前回の取得から日が浅いとき）は、前回のカードを引き継ぐ
  const cards = data.cards || (prev && prev.cards) || [];
  const cardsFetchedAt = data.cards ? at : (prev && (prev.cardsFetchedAt || prev.fetchedAt)) || null;
  if (data.cards) S.forceCards = false;
  if (data.cardDetails && Object.keys(data.cardDetails).length) { CD = { ...CD, ...data.cardDetails }; saveCardDetails(); }
  S.latest = Object.assign({}, rest, { scores: data.scores.filter((s) => s.played), chartCount: data.chartCount || data.scores.length, cards, cardsFetchedAt });
  save();
  return { newPlays: newPlays.length, events: events.length };
}

// JSON文字列・オブジェクトのどちらでも受け付ける
export function importAny(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (data && data.format === 'ongeki-viewer-backup/1') {
    S = Object.assign(empty(), data.state);
    if (data.jackets) { J = data.jackets; saveJackets(); }
    if (data.cardDetails) { CD = data.cardDetails; saveCardDetails(); }
    save();
    if (SYNC.passphrase) scheduleSync();
    return '保存データをバックアップから復元しました';
  }
  const r = ingest(data);
  if (SYNC.passphrase) scheduleSync();
  return `取り込みました（新しいプレイ ${r.newPlays}件・更新 ${r.events}件）`;
}
// クラウド同期用のスナップショット読み書き・マージ
export function exportSnapshot() {
  return structuredClone({ state: S, jackets: J, cardDetails: CD });
}
export function applySnapshot(snap) {
  if (!snap) return;
  const copy = structuredClone(snap);
  S = Object.assign(empty(), copy.state || {});
  J = copy.jackets || {};
  CD = copy.cardDetails || {};
  persist('state', S);
  persist('jackets', J);
  persist('cardDetails', CD);
  notify();
}
export function mergeSnapshots(local, remote) {
  const ls = (local && local.state) || empty();
  const rs = (remote && remote.state) || empty();

  const latest = !ls.latest ? (rs.latest || null)
    : !rs.latest ? ls.latest
    : (Date.parse(rs.latest.fetchedAt) || 0) > (Date.parse(ls.latest.fetchedAt) || 0) ? rs.latest : ls.latest;

  const playMap = new Map();
  for (const p of (rs.plays || [])) playMap.set(playKey(p), p);
  for (const p of (ls.plays || [])) {
    const k = playKey(p);
    const prev = playMap.get(k);
    if (!prev || p.detail || !prev.detail) playMap.set(k, p);
  }
  const plays = [...playMap.values()].sort((a, b) => parseDate(b.date) - parseDate(a.date));

  const pbKey = (e) => [e.type, e.uid || keyOf(e), e.at, e.to].join('|');
  const pbMap = new Map();
  for (const e of (rs.pb || [])) pbMap.set(pbKey(e), e);
  for (const e of (ls.pb || [])) {
    const k = pbKey(e);
    const prev = pbMap.get(k);
    if (!prev || e.detail || !prev.detail) pbMap.set(k, e);
  }
  const pb = [...pbMap.values()];

  const ratingMap = new Map();
  for (const r of (rs.ratings || [])) ratingMap.set(r.at, r);
  for (const r of (ls.ratings || [])) ratingMap.set(r.at, r);
  const ratings = [...ratingMap.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  const overrides = { ...(rs.overrides || {}), ...(ls.overrides || {}) };
  const scoreHistory = {};
  for (const src of [rs.scoreHistory, ls.scoreHistory]) {
    if (!src) continue;
    for (const [uid, list] of Object.entries(src)) {
      for (const e of (list || [])) upsertDaily(scoreHistory, uid, e.d, e.s);
    }
  }
  const lastBackupAt = !ls.lastBackupAt ? rs.lastBackupAt
    : !rs.lastBackupAt ? ls.lastBackupAt
    : (Date.parse(rs.lastBackupAt) || 0) > (Date.parse(ls.lastBackupAt) || 0) ? rs.lastBackupAt : ls.lastBackupAt;

  const state = { latest, ratings, pb, plays, overrides, scoreHistory };
  if (lastBackupAt) state.lastBackupAt = lastBackupAt;
  if (ls.forceCards !== undefined) state.forceCards = ls.forceCards;

  const jackets = { ...((remote && remote.jackets) || {}), ...((local && local.jackets) || {}) };

  const cardDetails = {};
  const rcd = (remote && remote.cardDetails) || {};
  const lcd = (local && local.cardDetails) || {};
  for (const [id, d] of Object.entries(rcd)) cardDetails[id] = d;
  for (const [id, d] of Object.entries(lcd)) {
    const prev = cardDetails[id];
    if (!prev || (Date.parse(d && d.at) || 0) >= (Date.parse(prev && prev.at) || 0)) cardDetails[id] = d;
  }

  return structuredClone({ state, jackets, cardDetails });
}
export const backupJson = () => JSON.stringify({ format: 'ongeki-viewer-backup/1', savedAt: new Date().toISOString(), state: S, jackets: J, cardDetails: CD });
export function clearAll() {
  S = empty(); J = {}; CD = {};
  Promise.all(['state', 'jackets', 'cardDetails'].map((k) => idbDelete(k))).catch((e) => console.warn(e));
  try { [STORE_KEY, JACKET_KEY, CARD_KEY].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* noop */ }
  notify();
}
export function setForceCards(v) { S.forceCards = !!v; save(); }
export function setOverride(uid, v) { if (v == null) delete S.overrides[uid]; else S.overrides[uid] = v; save(); }

// ---------- サンプル ----------
export function sampleData() {
  const songs = [
    ['Singularity', 'MASTER', '14+', 14.9, 'bright MEMORY Act.1', 1006210, 'FC', true, 0.981],
    ['Apollo', 'MASTER', '14+', 14.8, 'bright MEMORY Act.2', 1004880, 'FC', true, 0.97],
    ['GODLINESS', 'LUNATIC', '14+', 14.8, 'bright MEMORY Act.3', 999120, null, true, 0.955],
    ["Viyella's Tears", 'MASTER', '14+', 14.8, 'bright MEMORY Act.2', 1003750, 'FC', false, 0.962],
    ['MEGALOVANIA', 'MASTER', '14', 14.6, 'RED Plus', 1007890, 'AB', true, 0.985],
    ['Odysseus', 'MASTER', '14+', 14.9, 'Re:Fresh', 1002300, 'FC', true, 0.958],
    ['Hypernaid', 'MASTER', '14', 14.4, 'Re:Fresh', 1008620, 'AB', true, 0.988],
    ['Calamity Fortune', 'LUNATIC', '14', 14.1, 'SUMMER Plus', 1007200, 'AB', true, 0.979],
    ['ナイト・オブ・ナイツ', 'MASTER', '12+', 12.8, 'ONGEKI', 1009820, 'AB', true, 0.993],
    ['Dolphika', 'MASTER', '13', 13.0, 'RED', 1008900, 'AB', true, 0.986],
    ['MORAL', 'MASTER', '14+', 14.6, 'Re:Fresh', 1005100, 'FC', true, 0.967],
    ['零號車輛', 'MASTER', '15', 15.1, 'Re:Fresh Act.2', 1004200, 'FC', true, 0.958, true],
    ['熱異常', 'MASTER', '14+', 14.6, 'Re:Fresh Act.2', 1008100, 'AB', true, 0.984, true],
    ['Demonia', 'MASTER', '15', 15.3, 'Re:Fresh Act.2', 996300, null, true, 0.935, true],
    ["What's up? Pop!", 'MASTER', '14+', 14.9, 'Re:Fresh Act.2', 1006400, 'FC', true, 0.972, true],
  ];
  const scores = songs.map(([title, diff, level, c, ver, ts, lamp, fb, pr, isNew]) => {
    const max = Math.round(c * 130) * 2;
    return { title, diff, level, genre: '', const: c, constEstimated: false, version: ver, isNew: !!isNew, played: true, techScore: ts, battleScore: 9800000 + (ts % 300000), overDamage: 300 + (ts % 500), lamp, fullBell: fb, platinum: { score: Math.floor(max * pr), max } };
  });
  const now = Date.parse('2026-11-19T21:00:00+09:00');
  const playlog = scores.slice(0, 10).map((s, i) => ({
    date: fmtDate(now - i * 9 * 60000), diff: s.diff, title: s.title, techScore: s.techScore - (i % 3) * 1200,
    battleScore: s.battleScore, overDamage: s.overDamage, lamp: i % 3 ? null : s.lamp, fullBell: s.fullBell,
    detail: { maxCombo: 1180 - i * 20, criticalBreak: 1190 - i * 3, break: 8 + i * 3, hit: i % 3, miss: i % 2, bell: 75 - (i % 2), bellTotal: 75, damage: i % 2, rates: { TAP: 99, HOLD: 100, FLICK: 99, 'SIDE TAP': 100, 'SIDE HOLD': 100 } },
  }));
  const comp = R.compute(R.assignUids(scores), {});
  return {
    sample: true, fetchedAt: new Date(now).toISOString(),
    player: { name: 'サンプルプレイヤー', level: 42, reincarnation: 3, trophy: 'サンプル称号', rating: comp.total, ratingMax: comp.total, battlePoint: 15230, totalTracks: 3120, money: '52,400（累計 1,204,880）', comment: 'これは表示例です。', activity: [] },
    ratingTarget: {}, scores, playlog,
    cards: [
      { name: '【SSR】星咲 あかり[サンプル]', rarity: 'SSR', attribute: 'fire', kaika: true, chokaika: true, stars: 5, sampleDetail: { level: 70, maxLevel: 70, attack: 338, maxAttack: 338, printable: 6, version: 'Re:Fresh Act.1', skillType: 'attack', skillName: 'ボスアタック +16（追撃 +3）', skillDesc: 'バトル後半で、自身の攻撃力16％アップ\n対戦相手ライフ0％時、さらに攻撃力3％アップ', obtain: 'サンプルの入手方法' } },
      { name: '【SSR】藤沢 柚子[サンプル]', rarity: 'SSR', attribute: 'leaf', kaika: false, stars: 3 },
      { name: '【SR】三角 葵[サンプル]', rarity: 'SR', attribute: 'aqua', kaika: true, stars: 2 },
      { name: '【R】高瀬 梨緒[サンプル]', rarity: 'R', attribute: 'aqua', kaika: false, stars: 1 },
    ],
  };
}
