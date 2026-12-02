// ホーム画面に追加するためのアイコン（PNG）と manifest を作る（build.js から呼ぶ）
// iOS では、ホーム画面に追加したWebアプリは Safari とは別に「開いた日数」で数えるため、
// 使っている限り保存データが7日で消されにくくなる。
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// デザイン: ピンクの地に白いリング（ビューアのロゴの色）と、右上の小さな白い点
function drawIcon(size) {
  const bg = [0xd1, 0x30, 0x7c], fg = [0xff, 0xff, 0xff];
  const SS = 4; // 4x4 のスーパーサンプリングでなめらかにする
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2, cy = size / 2, ro = size * 0.31, ri = size * 0.19;
  const dx = size * 0.7, dy = size * 0.3, dr = size * 0.075;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
        const d = Math.hypot(px - cx, py - cy);
        const inRing = d <= ro && d >= ri;
        const inDot = Math.hypot(px - dx, py - dy) <= dr;
        if (inRing || inDot) hit++;
      }
      const a = hit / (SS * SS);
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) buf[i + c] = Math.round(bg[c] * (1 - a) + fg[c] * a);
      buf[i + 3] = 255;
    }
  }
  return png(size, buf);
}

function writePwaFiles(dir) {
  fs.writeFileSync(path.join(dir, 'icon-180.png'), drawIcon(180));
  fs.writeFileSync(path.join(dir, 'icon-192.png'), drawIcon(192));
  fs.writeFileSync(path.join(dir, 'icon-512.png'), drawIcon(512));
  const manifest = {
    name: 'オンゲキ レートビューア',
    short_name: 'オンゲキ',
    description: 'オンゲキNETのデータからレーティング枠・スコア・プレイ履歴を表示する',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#14121d',
    theme_color: '#d1307c',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
  fs.writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
}

module.exports = { writePwaFiles };
