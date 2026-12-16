// X (Twitter) にアップロードしても画質劣化しにくい PNG 画像を生成するヘルパー
// - 長辺 4096px 以内に収めて強制リサイズを防ぐ
// - 1px だけ微小透過 (alpha=254) を入れて PNG のまま保持されやすくする
// - ファイルサイズが 4.8MB を超える場合は自動で解像度を調整して 5MB 上限内に収める

export const TWITTER_MAX_DIM = 4096;
export const TWITTER_MAX_BYTES = Math.floor(4.8 * 1024 * 1024);

export function calcExportScale(w, h, preferred = 2, maxDim = TWITTER_MAX_DIM) {
  const longest = Math.max(w, h);
  if (!longest) return 1;
  const fit = maxDim / longest;
  return Math.max(1, Math.min(preferred, fit));
}

function applyAlphaGuard(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width < 1 || canvas.height < 1) return;
  const x = canvas.width - 1;
  const y = canvas.height - 1;
  const img = ctx.getImageData(x, y, 1, 1);
  if (img.data[3] === 255) {
    img.data[3] = 254;
    ctx.putImageData(img, x, y);
  }
}

function resizeCanvas(src, targetW, targetH) {
  const dst = document.createElement('canvas');
  dst.width = Math.max(1, Math.round(targetW));
  dst.height = Math.max(1, Math.round(targetH));
  const ctx = dst.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
  return dst;
}

function toBlobAsync(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Canvas を X (Twitter) 向けに最適化された Blob に変換する
 * @returns Promise<{ blob: Blob, ext: 'png'|'jpg', width: number, height: number, size: number }>
 */
export async function canvasToTwitterBlob(canvas, opts = {}) {
  const maxDim = opts.maxDim || TWITTER_MAX_DIM;
  const maxBytes = opts.maxBytes || TWITTER_MAX_BYTES;

  let cur = canvas;
  const longest = Math.max(cur.width, cur.height);
  if (longest > maxDim) {
    const ratio = maxDim / longest;
    cur = resizeCanvas(cur, cur.width * ratio, cur.height * ratio);
  }

  applyAlphaGuard(cur);
  let blob = await toBlobAsync(cur, 'image/png');
  if (!blob) throw new Error('画像を生成できませんでした');

  // 4.8MB を超える場合は PNG のまま収まるよう段階的に縮小
  for (let tries = 0; tries < 3 && blob.size > maxBytes; tries++) {
    const ratio = Math.min(0.88, Math.sqrt((maxBytes * 0.92) / blob.size));
    cur = resizeCanvas(cur, cur.width * ratio, cur.height * ratio);
    applyAlphaGuard(cur);
    const next = await toBlobAsync(cur, 'image/png');
    if (!next) break;
    blob = next;
  }

  // それでも上限を超える極端に巨大な画像のみ高品質 JPEG にフォールバック
  if (blob.size > maxBytes) {
    const jpg = await toBlobAsync(cur, 'image/jpeg', 0.94);
    if (jpg) {
      return { blob: jpg, ext: 'jpg', width: cur.width, height: cur.height, size: jpg.size };
    }
  }

  return { blob, ext: 'png', width: cur.width, height: cur.height, size: blob.size };
}

export function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}
