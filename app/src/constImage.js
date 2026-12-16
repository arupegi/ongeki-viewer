// マイ定数表を1枚のPNG画像に描く（Canvas）
import { fmtDate } from './store.js';
import { ensureFonts } from './frameImage.js';
import { lampFlags } from './constTable.js';
import { calcExportScale } from './twitterImage.js';

const THEMES = {
  classic: {
    bg: '#ceffb7', cardBg: '#ffffff', constBg: '#ffffff', constBorder: '#111111', constText: '#111111',
    tileBg: '#111111', text: '#111111', muted: '#365430', accent: '#1b6e2d',
    bas: '#1f8a4c', adv: '#e68a00', exc: '#dc2626', mas: '#8a43cf', lnt: '#18181b',
  },
  dark: {
    bg: '#14121d', cardBg: '#1c1929', constBg: '#262238', constBorder: '#4c466b', constText: '#f2f0fa',
    tileBg: '#0d0b14', text: '#f2f0fa', muted: '#a7a2c2', accent: '#ff5ea6',
    bas: '#4fcf83', adv: '#f2b23c', exc: '#ff6a80', mas: '#b67cff', lnt: '#e8e5f6',
  },
  light: {
    bg: '#f3f2f9', cardBg: '#ffffff', constBg: '#ffffff', constBorder: '#2b2838', constText: '#1c1930',
    tileBg: '#181622', text: '#1c1930', muted: '#6b6787', accent: '#d1307c',
    bas: '#2f9f5e', adv: '#d08a10', exc: '#d63b55', mas: '#8a43cf', lnt: '#2b2838',
  },
};

const DIFF_KEY = { BASIC: 'bas', ADVANCED: 'adv', EXPERT: 'exc', MASTER: 'mas', LUNATIC: 'lnt' };
const DIFF_SHORT = { BASIC: 'BAS', ADVANCED: 'ADV', EXPERT: 'EXP', MASTER: 'MAS', LUNATIC: 'LUN' };
const JP = '"Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
const NUM = '"Chakra Petch", "Zen Kaku Gothic New", sans-serif';

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

function wrapLines(ctx, text, maxW, maxLines) {
  const lines = [];
  let cur = '';
  for (const ch of String(text || '')) {
    if (ctx.measureText(cur + ch).width > maxW && cur) {
      lines.push(cur);
      cur = ch;
      if (lines.length === maxLines - 1) break;
    } else {
      cur += ch;
    }
  }
  if (cur) lines.push(fitText(ctx, cur, maxW));
  return lines.slice(0, maxLines);
}

/**
 * @param data     derive() 済みのデータ
 * @param result   buildConstGroups() の戻り値 { groups, totalCount, markedCount }
 * @param settings マイ定数表の設定オブジェクト
 * @param opts     { getJacket: (chart) => dataURL|null }
 * @returns Promise<HTMLCanvasElement>
 */
export async function drawConstTableImage(data, result, settings, opts = {}) {
  await ensureFonts();
  const T = THEMES[settings.imageTheme] || THEMES.classic;
  const COLS = Number(settings.imageCols) || 8;
  const TILE = 108;
  const GAP = 4;
  const PAD = 20;
  const HEAD = 84;
  const FOOT = 36;
  const GROUP_GAP = 10;

  const W = PAD * 2 + COLS * TILE + (COLS - 1) * GAP;
  let bodyH = 0;
  const groupLayouts = result.groups.map((g) => {
    const count = g.items.length + 1; // 先頭の定数タイル + 曲タイル
    const rows = Math.ceil(count / COLS);
    const h = rows * TILE + (rows - 1) * GAP;
    const y = bodyH;
    bodyH += h + GROUP_GAP;
    return { g, y, rows, h };
  });
  const H = HEAD + Math.max(TILE, bodyH) + FOOT;

  // ジャケット画像の事前ロード
  const jackets = new Map();
  if (!settings.copyrightMode && opts.getJacket) {
    const allItems = result.groups.flatMap((g) => g.items);
    await Promise.all(allItems.map(async ({ chart }) => {
      if (jackets.has(chart.uid)) return;
      const src = opts.getJacket(chart);
      if (src) jackets.set(chart.uid, await loadImg(src));
    }));
  }

  const scale = calcExportScale(W, H, 2);
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 背景
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);

  // ヘッダー
  const p = data.player || {};
  ctx.fillStyle = T.text;
  ctx.font = `700 28px ${JP}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillText(`${p.name || 'プレイヤー'}のマイ定数表`, W / 2, 42);

  const pct = result.totalCount ? ((result.markedCount / result.totalCount) * 100).toFixed(1) : '0.0';
  ctx.fillStyle = T.muted;
  ctx.font = `600 13px ${JP}`;
  ctx.fillText(
    `達成 ${result.markedCount} / ${result.totalCount} 譜面（${pct}%） ・ 定数 ${Math.min(Number(settings.lvLow), Number(settings.lvHigh)).toFixed(1)}〜${Math.max(Number(settings.lvLow), Number(settings.lvHigh)).toFixed(1)} ・ ${fmtDate(Date.parse(data.fetchedAt || Date.now()))}`,
    W / 2, 68,
  );
  ctx.textAlign = 'left';

  // 各定数ブロック
  for (const { g, y } of groupLayouts) {
    const baseY = HEAD + y;
    // 先頭: 定数タイル
    drawConstBadgeTile(ctx, T, g.label, PAD, baseY, TILE);

    // 曲タイル
    g.items.forEach((item, idx) => {
      const slot = idx + 1;
      const col = slot % COLS;
      const row = Math.floor(slot / COLS);
      const tx = PAD + col * (TILE + GAP);
      const ty = baseY + row * (TILE + GAP);
      drawSongTile(ctx, T, item, tx, ty, TILE, settings, jackets.get(item.chart.uid));
    });
  }

  // フッター
  ctx.fillStyle = T.muted;
  ctx.font = `500 11px ${JP}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText('オンゲキ レートビューア ・ マイ定数表', PAD, H - 14);

  return cv;
}

function drawConstBadgeTile(ctx, T, label, x, y, size) {
  ctx.fillStyle = T.constBg;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = T.constBorder;
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
  ctx.fillStyle = T.constText;
  ctx.font = `700 40px ${NUM}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + size / 2, y + size / 2 + 2);
  ctx.textAlign = 'left';
}

function drawSongTile(ctx, T, item, x, y, size, settings, img) {
  const { chart, overlay } = item;
  const dc = T[DIFF_KEY[chart.diff]] || T.mas;
  const isMas = chart.diff === 'MASTER';
  const isLun = chart.diff === 'LUNATIC';
  const borderW = isMas ? 0 : 4;

  // 背景
  ctx.fillStyle = T.tileBg;
  ctx.fillRect(x, y, size, size);

  // LUNATIC枠（白黒斜め感のダブルボーダー）または難易度枠
  if (isLun) {
    const grad = ctx.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#ff4d6d');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, size, size);
  } else if (borderW > 0) {
    ctx.fillStyle = dc;
    ctx.fillRect(x, y, size, size);
  }

  const ix = x + borderW;
  const iy = y + borderW;
  const isz = size - borderW * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, iy, isz, isz);
  ctx.clip();

  if (img && !settings.copyrightMode) {
    if (overlay && overlay.dim) ctx.globalAlpha = 0.48;
    ctx.drawImage(img, ix, iy, isz, isz);
    ctx.globalAlpha = 1;
  } else {
    // 代替タイル（著作権モード or ジャケット未取得）
    ctx.fillStyle = '#1f1c2e';
    ctx.fillRect(ix, iy, isz, isz);
    ctx.fillStyle = dc;
    ctx.globalAlpha = overlay && overlay.dim ? 0.18 : 0.3;
    ctx.fillRect(ix, iy, isz, isz);
    ctx.globalAlpha = overlay && overlay.dim ? 0.45 : 0.92;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 11px ${JP}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapLines(ctx, chart.title, isz - 12, 3);
    const lineH = 14;
    const startY = iy + isz / 2 - ((lines.length - 1) * lineH) / 2 - (settings.titleDisp ? 8 : 0);
    lines.forEach((ln, i) => ctx.fillText(ln, ix + isz / 2, startY + i * lineH));
    // 難易度バッジ（左下）
    ctx.globalAlpha = 0.85;
    ctx.font = `700 9px ${NUM}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(ix + 4, iy + 4, 28, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(DIFF_SHORT[chart.diff] || '', ix + 7, iy + 11.5);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // 左上: 定数未確定マーカー (?)
  if (chart.constEstimated && chart.const >= 10) {
    ctx.save();
    ctx.globalAlpha = overlay && overlay.dim ? 0.5 : 1;
    ctx.translate(x + 14, y + 14);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 10px ${NUM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 0.5);
    ctx.restore();
  }

  // 右上: AB / FC / FB マーカー
  const { isAB, isFC, isFB } = lampFlags(chart);
  const showAB = settings.markerAB && isAB;
  const showFC = settings.markerFC && isFC && !showAB;
  if (showAB || showFC) {
    ctx.save();
    ctx.translate(x + size - 14, y + 14);
    ctx.rotate(Math.PI / 4);
    const g = ctx.createLinearGradient(-7, -7, 7, 7);
    if (showAB) {
      g.addColorStop(0, '#96781e'); g.addColorStop(0.5, '#f0f0aa'); g.addColorStop(1, '#96781e');
    } else {
      g.addColorStop(0, '#b0b0b0'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#b0b0b0');
    }
    ctx.fillStyle = g;
    ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }
  if (settings.markerFB && isFB) {
    const cx = (showAB || showFC) ? x + size - 36 : x + size - 15;
    const cy = y + 15;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(cx - 9, cy - 9, cx + 9, cy + 9);
    g.addColorStop(0, '#ffff99'); g.addColorStop(1, '#d1d100');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // タイトル帯（下部）
  if (settings.titleDisp) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(x, y + size - 19, size, 19);
    ctx.fillStyle = '#ffffff';
    ctx.font = `500 11px ${JP}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, chart.title, size - 6), x + size / 2, y + size - 9.5);
  }

  // オーバーレイ文字（ランク / アチーブメント / スコア / プラチナ☆）
  if (overlay && overlay.text) {
    const fs = overlay.size === 'lg' ? 34 : overlay.size === 'md' ? 28 : overlay.size === 'sm' ? 22 : 17;
    ctx.save();
    ctx.font = `700 ${fs}px ${NUM}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cy = y + (settings.titleDisp ? (size - 16) / 2 : size / 2);
    if (overlay.stroke) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.lineJoin = 'round';
      ctx.strokeText(overlay.text, x + size / 2, cy);
    }
    if (overlay.rainbow) {
      const rg = ctx.createLinearGradient(x + 16, cy, x + size - 16, cy);
      rg.addColorStop(0, '#ff5f8f');
      rg.addColorStop(0.25, '#ffb84d');
      rg.addColorStop(0.5, '#5fd38a');
      rg.addColorStop(0.75, '#4fb3ff');
      rg.addColorStop(1, '#a77bff');
      ctx.fillStyle = rg;
    } else {
      ctx.fillStyle = overlay.color;
    }
    ctx.fillText(overlay.text, x + size / 2, cy);
    ctx.restore();
  }
}
