// クラウド同期の暗号化・通信（ブラウザと Node 24 の両方で動く）
export const SYNC_URL = 'https://ongeki-viewer-sync.cmkt-7f4k9x.workers.dev';

const MAGIC = new Uint8Array([0x4f, 0x56, 0x31]); // "OV1"
const IV_LEN = 12;
const PBKDF2_ITER = 150000;
const ALPHABET = 'abcdefghijkmnopqrstuvwxyz23456789'; // 紛らわしい文字（0O1lI）を除外
const enc = new TextEncoder();
const dec = new TextDecoder();
const keyCache = new Map();

export function normalizePassphrase(p) {
  return String(p ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function generatePassphrase() {
  const limit = 256 - (256 % ALPHABET.length);
  const chars = [];
  const buf = new Uint8Array(32);
  while (chars.length < 16) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < 16; i++) {
      if (buf[i] < limit) chars.push(ALPHABET[buf[i] % ALPHABET.length]);
    }
  }
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveKeys(passphrase) {
  const p = normalizePassphrase(passphrase);
  if (!p) throw new Error('合言葉を入力してください');
  if (keyCache.has(p)) return keyCache.get(p);

  const [id, token, baseKey] = await Promise.all([
    sha256Hex('ongeki-viewer:id:' + p),
    sha256Hex('ongeki-viewer:write:' + p),
    crypto.subtle.importKey('raw', enc.encode(p), 'PBKDF2', false, ['deriveKey']),
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('ongeki-viewer:enc:v1'), iterations: PBKDF2_ITER, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const result = { id, token, key };
  keyCache.set(p, result);
  return result;
}

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encryptJson(obj, key) {
  const compressed = await gzip(enc.encode(JSON.stringify(obj)));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed));
  const out = new Uint8Array(MAGIC.length + IV_LEN + encrypted.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(encrypted, MAGIC.length + IV_LEN);
  return out;
}

export async function decryptJson(bytes, key) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (
    u8.byteLength < MAGIC.length + IV_LEN + 16
    || u8[0] !== MAGIC[0] || u8[1] !== MAGIC[1] || u8[2] !== MAGIC[2]
  ) {
    throw new Error('合言葉が違うか、データが壊れています');
  }
  const iv = u8.subarray(MAGIC.length, MAGIC.length + IV_LEN);
  const body = u8.subarray(MAGIC.length + IV_LEN);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body);
    const raw = await gunzip(new Uint8Array(plain));
    return JSON.parse(dec.decode(raw));
  } catch (e) {
    throw new Error('合言葉が違うか、データが壊れています');
  }
}

function blobUrl(id) {
  return `${SYNC_URL.replace(/\/+$/, '')}/v1/blob/${id}`;
}

async function safeFetch(url, options) {
  try {
    return await fetch(url, options);
  } catch (e) {
    throw new Error('クラウドにつながりませんでした');
  }
}

export async function pullRemote(keys) {
  const res = await safeFetch(blobUrl(keys.id), { method: 'GET' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`クラウドからデータを読み込めませんでした（${res.status}）`);
  const data = await decryptJson(await res.arrayBuffer(), keys.key);
  const rev = Number(res.headers.get('X-Rev')) || 0;
  const updatedAt = res.headers.get('X-Updated-At') || null;
  return { data, rev, updatedAt };
}

export async function pushRemote(keys, data, baseRev) {
  const body = await encryptJson(data, keys.key);
  const headers = { 'Content-Type': 'application/octet-stream', 'X-Write-Token': keys.token };
  if (baseRev != null) headers['X-Base-Rev'] = String(baseRev);
  const res = await safeFetch(blobUrl(keys.id), { method: 'PUT', headers, body });
  if (res.status === 409) {
    const err = new Error('別の端末と更新がぶつかりました');
    err.code = 'conflict';
    throw err;
  }
  if (res.status === 413) throw new Error('データが大きすぎてクラウドに保存できませんでした');
  if (res.status === 403) throw new Error('合言葉が一致しないため保存できませんでした');
  if (!res.ok) throw new Error(`クラウドに保存できませんでした（${res.status}）`);
  const json = await res.json();
  return { rev: json.rev, updatedAt: json.updatedAt };
}

export async function deleteRemote(keys) {
  const res = await safeFetch(blobUrl(keys.id), {
    method: 'DELETE',
    headers: { 'X-Write-Token': keys.token },
  });
  if (res.status === 404) return;
  if (res.status === 403) throw new Error('合言葉が一致しないため削除できませんでした');
  if (!res.ok) throw new Error(`クラウドのデータを消せませんでした（${res.status}）`);
}
