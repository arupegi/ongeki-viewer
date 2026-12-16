// オンゲキ マイ定数表のロジック・設定・フィルタ・全曲カタログ連携
import R from './rating.js';

export const CONST_LIST = [
  15.9, 15.8, 15.7, 15.6, 15.5, 15.4, 15.3, 15.2, 15.1, 15.0,
  14.9, 14.8, 14.7, 14.6, 14.5, 14.4, 14.3, 14.2, 14.1, 14.0,
  13.9, 13.8, 13.7, 13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13.0,
  12.9, 12.8, 12.7, 12.6, 12.5, 12.4, 12.3, 12.2, 12.1, 12.0,
  11.9, 11.8, 11.7, 11.6, 11.5, 11.4, 11.3, 11.2, 11.1, 11.0,
  10.9, 10.8, 10.7, 10.6, 10.5, 10.4, 10.3, 10.2, 10.1, 10.0,
  9.7, 9.0, 8.7, 8.0, 7.7, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 1.0, 0.0,
];

export const DEFAULT_COLORSET = [
  { score: 0, color: '#888888', stroke: true, rank: 'D' },
  { score: 500000, color: '#b87333', stroke: false, rank: 'C' },
  { score: 600000, color: '#03b1fc', stroke: false, rank: 'B' },
  { score: 700000, color: '#03b1fc', stroke: false, rank: 'BB' },
  { score: 800000, color: '#03b1fc', stroke: false, rank: 'BBB' },
  { score: 850000, color: '#fcc203', stroke: false, rank: 'A' },
  { score: 900000, color: '#fcc203', stroke: false, rank: 'AA' },
  { score: 940000, color: '#fcc203', stroke: false, rank: 'AAA' },
  { score: 970000, color: '#fad148', stroke: false, rank: 'S' },
  { score: 990000, color: '#fad148', stroke: false, rank: 'SS' },
  { score: 1000000, color: '#ffdf75', stroke: true, rank: 'SSS' },
  { score: 1007500, color: '#ffffff', stroke: false, rank: 'SSS+' },
  { score: 1010000, color: '#ff2222', stroke: true, rank: 'MAX' },
];

export const RANK_OPTIONS = [
  { value: '0', label: 'D' },
  { value: '500000', label: 'C' },
  { value: '600000', label: 'B' },
  { value: '700000', label: 'BB' },
  { value: '800000', label: 'BBB' },
  { value: '850000', label: 'A' },
  { value: '900000', label: 'AA' },
  { value: '940000', label: 'AAA' },
  { value: '970000', label: 'S' },
  { value: '990000', label: 'SS' },
  { value: '1000000', label: 'SSS' },
  { value: '1007500', label: 'SSS+' },
  { value: '1010000', label: '理論値' },
];

export const ACHIEVE_OPTIONS = [
  { value: 'AB+', label: 'ALL BREAK+' },
  { value: 'AB', label: 'ALL BREAK' },
  { value: 'FC', label: 'FULL COMBO' },
  { value: 'FB', label: 'FULL BELL' },
];

export const GENRES = [
  'オンゲキ',
  'POPS＆ANIME',
  'niconico',
  '東方Project',
  'VARIETY',
  'チュウマイ',
];

export const VERSIONS = [
  { id: 'ONGEKI', label: 'オンゲキ' },
  { id: 'ONGEKI Plus', label: 'PLUS' },
  { id: 'SUMMER', label: 'SUMMER' },
  { id: 'SUMMER Plus', label: 'SUMMER PLUS' },
  { id: 'RED', label: 'R.E.D.' },
  { id: 'RED Plus', label: 'R.E.D. PLUS' },
  { id: 'bright', label: 'bright' },
  { id: 'bright MEMORY Act.1', label: 'bright MEMORY Act.1' },
  { id: 'bright MEMORY Act.2', label: 'bright MEMORY Act.2' },
  { id: 'bright MEMORY Act.3', label: 'bright MEMORY Act.3' },
  { id: 'Re:Fresh', label: 'Re:Fresh' },
  { id: 'Re:Fresh Act.2', label: 'Re:Fresh Act.2' },
];

export const SETTINGS_KEY = 'ongekiViewer.constTable.v1';

export function defaultSettings() {
  return {
    // マーク条件
    markType: 'rank', // 'rank' | 'achieve' | 'score'
    markRank: '1000000',
    markRankMode: 'done', // 'done' | 'notyet'
    markAchieve: 'AB',
    markAchieveMode: 'done',
    markScore: '1009900',
    markScoreMode: 'done',
    // 表示条件
    dispType: 'all', // 'all' | 'rank' | 'achieve' | 'score'
    dispRank: '1000000',
    dispRankMode: 'done',
    dispAchieve: 'AB',
    dispAchieveMode: 'done',
    dispScore: '1009900',
    dispScoreMode: 'done',
    // 表示内容
    display: 'rank', // 'rank' | 'achieve' | 'score' | 'platinum'
    // ソート
    sort: 'default', // 'default' | 'scoreDesc' | 'scoreAsc'
    // その他
    scoreCut: true,
    hideUnplayed: false,
    markerAB: true,
    markerFC: true,
    markerFB: true,
    titleDisp: true,
    bonusDisp: true,
    copyrightMode: false,
    useCustomColors: false,
    customColors: [],
    // フィルタ
    diffs: ['LUNATIC', 'MASTER'],
    genres: [...GENRES],
    versions: VERSIONS.map((v) => v.id),
    lvLow: '12.0',
    lvHigh: '15.9',
    // 全曲カタログ（未プレイ含む）
    includeCatalog: false,
    // 画像出力用テーマ・列数
    imageTheme: 'classic', // 'classic' | 'dark' | 'light'
    imageCols: '8', // '8' | '10' | '12'
  };
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw);
    return { ...defaultSettings(), ...parsed };
  } catch (e) {
    return defaultSettings();
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch (e) { /* noop */ }
}

// ランプ判定ヘルパー
export function lampFlags(c) {
  const ts = c.techScore || 0;
  const isABP = c.lamp === 'AB+' || (c.lamp === 'AB' && ts >= 1010000);
  const isAB = isABP || c.lamp === 'AB';
  const isFC = isAB || c.lamp === 'FC';
  const isFB = !!c.fullBell;
  return { isABP, isAB, isFC, isFB };
}

// 条件判定（マーク条件・表示条件で共通）
export function matchesCondition(chart, type, params) {
  if (type === 'all') return true;
  const score = chart.played && chart.techScore != null ? chart.techScore : 0;
  const { isABP, isAB, isFC, isFB } = lampFlags(chart);
  if (type === 'rank') {
    const border = Number(params.rank) || 0;
    return params.rankMode === 'done' ? score >= border : score < border;
  }
  if (type === 'achieve') {
    const ok = params.achieve === 'AB+' ? isABP
      : params.achieve === 'AB' ? isAB
      : params.achieve === 'FC' ? isFC
      : isFB;
    return params.achieveMode === 'done' ? ok : !ok;
  }
  if (type === 'score') {
    const border = Number(params.score) || 0;
    return params.scoreMode === 'done' ? score >= border : score < border;
  }
  return true;
}

// ランク色セット構築
export function buildColorSet(useCustom, customColors) {
  if (!useCustom || !Array.isArray(customColors) || !customColors.length) {
    return DEFAULT_COLORSET;
  }
  const valid = customColors
    .filter((x) => x && !isNaN(Number(x.score)))
    .map((x) => ({ score: Number(x.score), color: x.color || '#00eeff', stroke: !!x.stroke, rank: '' }));
  const customScores = new Set(valid.map((x) => x.score));
  const merged = [...valid, ...DEFAULT_COLORSET.filter((d) => !customScores.has(d.score))];
  return merged.sort((a, b) => a.score - b.score);
}

// スコアから色・縁取り・ランク名を取得
export function resolveScoreStyle(score, colorSet) {
  let color = DEFAULT_COLORSET[0].color;
  let stroke = DEFAULT_COLORSET[0].stroke;
  for (const s of colorSet) {
    if (s.score <= score) {
      color = s.color;
      stroke = s.stroke;
    } else {
      break;
    }
  }
  let rank = 'D';
  for (const d of DEFAULT_COLORSET) {
    if (score < d.score) break;
    rank = d.rank;
  }
  return { color, stroke, rank };
}

// オーバーレイ表示テキスト・スタイルの決定
export function getOverlay(chart, settings, colorSet) {
  const score = chart.played && chart.techScore != null ? chart.techScore : 0;
  const { isABP, isAB, isFC } = lampFlags(chart);
  const { color, stroke, rank } = resolveScoreStyle(score, colorSet);

  if (settings.display === 'rank') {
    return { text: rank, color, stroke, size: 'md', dim: true };
  }
  if (settings.display === 'achieve') {
    if (isABP) return { text: 'AB+', color: '#ff2222', stroke: true, size: 'lg', dim: true };
    if (isAB) return { text: 'AB', color: '#ffdf75', stroke: false, size: 'lg', dim: true };
    if (isFC) return { text: 'FC', color: '#fcc203', stroke: false, size: 'lg', dim: true };
    return null;
  }
  if (settings.display === 'score') {
    if (score === 1010000) return { text: 'MAX', color, stroke, size: 'md', dim: true };
    if (score >= 1000000) {
      return settings.scoreCut
        ? { text: `'${String(score).slice(3)}`, color, stroke, size: 'md', dim: true }
        : { text: String(score), color, stroke, size: 'xs', dim: true };
    }
    return { text: String(score), color, stroke, size: 'sm', dim: true };
  }
  if (settings.display === 'platinum') {
    const ps = R.platinumStars(chart.platinum);
    if (!ps.stars) return null;
    return {
      text: `☆${ps.stars}`,
      color: ps.rainbow ? '#ff69ad' : '#ffdf75',
      rainbow: ps.rainbow,
      stroke: true,
      size: 'lg',
      dim: true,
    };
  }
  return null;
}

// 定数表グループの構築
export function buildConstGroups(charts, settings) {
  const diffSet = new Set(settings.diffs || []);
  const genreSet = new Set(settings.genres || []);
  const verSet = new Set(settings.versions || []);
  const lowNum = Math.min(Number(settings.lvLow), Number(settings.lvHigh));
  const highNum = Math.max(Number(settings.lvLow), Number(settings.lvHigh));
  const colorSet = buildColorSet(settings.useCustomColors, settings.customColors);

  const filtered = charts.filter((c) => {
    if (c.const == null || isNaN(c.const)) return false;
    if (c.bonus && !settings.bonusDisp) return false;
    if (settings.hideUnplayed && !c.played) return false;
    if (!diffSet.has(c.diff)) return false;
    if (c.genre && !genreSet.has(c.genre)) return false;
    if (c.version && !verSet.has(c.version)) return false;
    const cv = Math.round(c.const * 10) / 10;
    if (cv < lowNum - 1e-6 || cv > highNum + 1e-6) return false;
    if (!matchesCondition(c, settings.dispType, {
      rank: settings.dispRank, rankMode: settings.dispRankMode,
      achieve: settings.dispAchieve, achieveMode: settings.dispAchieveMode,
      score: settings.dispScore, scoreMode: settings.dispScoreMode,
    })) return false;
    return true;
  });

  // 定数ごとにグルーピング
  const map = new Map();
  let markedCount = 0;
  for (const c of filtered) {
    const cv = Math.round(c.const * 10) / 10;
    const key = cv.toFixed(1);
    const marked = matchesCondition(c, settings.markType, {
      rank: settings.markRank, rankMode: settings.markRankMode,
      achieve: settings.markAchieve, achieveMode: settings.markAchieveMode,
      score: settings.markScore, scoreMode: settings.markScoreMode,
    });
    if (marked) markedCount++;
    const overlay = marked ? getOverlay(c, settings, colorSet) : null;
    if (!map.has(key)) map.set(key, { constant: cv, label: key, items: [] });
    map.get(key).items.push({ chart: c, marked, overlay });
  }

  const groups = [...map.values()].sort((a, b) => b.constant - a.constant);
  for (const g of groups) {
    if (settings.sort === 'scoreDesc') {
      g.items.sort((a, b) => (b.chart.techScore || 0) - (a.chart.techScore || 0) || a.chart.title.localeCompare(b.chart.title, 'ja'));
    } else if (settings.sort === 'scoreAsc') {
      g.items.sort((a, b) => (a.chart.techScore || 0) - (b.chart.techScore || 0) || a.chart.title.localeCompare(b.chart.title, 'ja'));
    } else {
      g.items.sort((a, b) => String(a.chart.dateAdded || '').localeCompare(String(b.chart.dateAdded || '')) || a.chart.title.localeCompare(b.chart.title, 'ja'));
    }
  }

  return { groups, totalCount: filtered.length, markedCount };
}

// ---------- otoge-db 全曲カタログ連携（未プレイ曲表示用） ----------
const DB_URL = 'https://otoge-db.net/ongeki/data/music-ex.json';
const DIFF_KEYS = [
  ['BASIC', 'bas'],
  ['ADVANCED', 'adv'],
  ['EXPERT', 'exc'],
  ['MASTER', 'mas'],
  ['LUNATIC', 'lnt'],
];
let catalogCache = null;

export async function fetchCatalog() {
  if (catalogCache) return catalogCache;
  const res = await fetch(DB_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const db = await res.json();
  const out = [];
  for (const m of db) {
    for (const [diff, k] of DIFF_KEYS) {
      const lv = m['lev_' + k];
      if (!lv) continue;
      if ((diff === 'LUNATIC') !== (m.lunatic === '1')) continue;
      const ci = parseFloat(m['lev_' + k + '_i']);
      const base = parseFloat(lv);
      const constant = !isNaN(ci) ? ci : (isNaN(base) ? null : base + (lv.includes('+') ? 0.7 : 0));
      if (constant == null) continue;
      out.push({
        uid: `cat:${diff}:${m.id || m.title}`,
        title: m.title,
        diff,
        level: lv,
        genre: m.category || '',
        version: m.version || '',
        dateAdded: m.date_added || '',
        bonus: m.bonus === '1',
        const: constant,
        constEstimated: isNaN(ci),
        jacketUrl: m.image_url ? `https://ongeki-net.com/ongeki-mobile/img/music/${m.image_url}` : null,
        played: false,
        techScore: null,
        lamp: null,
        fullBell: false,
        platinum: null,
      });
    }
  }
  catalogCache = out;
  return out;
}

const norm = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

// プレイヤーのスコア一覧と全曲カタログを統合する
export function mergeWithCatalog(scores, catalog) {
  if (!catalog || !catalog.length) return scores;
  const playedKeys = new Set(scores.map((s) => `${s.diff}:${norm(s.title)}:${s.level || ''}`));
  const playedTitleDiff = new Set(scores.map((s) => `${s.diff}:${norm(s.title)}`));
  const extras = catalog.filter((c) => {
    if (playedKeys.has(`${c.diff}:${norm(c.title)}:${c.level || ''}`)) return false;
    if (playedTitleDiff.has(`${c.diff}:${norm(c.title)}`)) return false;
    return true;
  });
  return [...scores, ...extras];
}
