// オンゲキ レートビューア クラウド同期 Worker（Cloudflare Workers + KV）
const MAX_BODY = 20 * 1024 * 1024; // 20 MiB
const HEX64 = /^[0-9a-f]{64}$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

function isAllowedOrigin(origin) {
  return origin === 'https://arupegi.github.io' || origin === 'null' || LOCAL_ORIGIN.test(origin);
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Write-Token, X-Base-Rev',
    'Access-Control-Expose-Headers': 'X-Rev, X-Updated-At',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonRes(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
  });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    try {
      const method = request.method.toUpperCase();
      if (method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: cors });
      }

      const { pathname } = new URL(request.url);
      if (method === 'GET' && pathname === '/v1/health') {
        return jsonRes({ ok: true }, 200, cors);
      }

      const match = pathname.match(/^\/v1\/blob\/([^/]+)$/);
      if (!match) return jsonRes({ error: 'not found' }, 404, cors);

      const id = match[1];
      if (!HEX64.test(id)) return jsonRes({ error: 'invalid id' }, 400, cors);

      if (method === 'GET') {
        const { value, metadata } = await env.DATA.getWithMetadata(id, { type: 'arrayBuffer' });
        if (value === null) return jsonRes({ error: 'not found' }, 404, cors);
        return new Response(value, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Cache-Control': 'no-store',
            'X-Rev': String(metadata && metadata.rev != null ? metadata.rev : 1),
            'X-Updated-At': String(metadata && metadata.updatedAt ? metadata.updatedAt : ''),
            ...cors,
          },
        });
      }

      if (method === 'PUT') {
        const token = request.headers.get('X-Write-Token') || '';
        if (!HEX64.test(token)) return jsonRes({ error: 'invalid write token' }, 400, cors);

        const contentLen = Number(request.headers.get('Content-Length'));
        if (Number.isFinite(contentLen) && contentLen > MAX_BODY) {
          return jsonRes({ error: 'payload too large' }, 413, cors);
        }

        const body = await request.arrayBuffer();
        if (body.byteLength > MAX_BODY) return jsonRes({ error: 'payload too large' }, 413, cors);

        const existing = await env.DATA.getWithMetadata(id, { type: 'arrayBuffer' });
        const hasExisting = existing.value !== null;
        const currentRev = hasExisting && existing.metadata && existing.metadata.rev != null ? existing.metadata.rev : 0;
        const tokenHash = await sha256Hex(token);

        if (hasExisting && (!existing.metadata || existing.metadata.tokenHash !== tokenHash)) {
          return jsonRes({ error: 'forbidden' }, 403, cors);
        }

        const baseRevHeader = request.headers.get('X-Base-Rev');
        if (baseRevHeader !== null && baseRevHeader !== '') {
          const baseRev = Number(baseRevHeader);
          if (!Number.isInteger(baseRev) || baseRev < 0) return jsonRes({ error: 'invalid base rev' }, 400, cors);
          if (baseRev !== currentRev) return jsonRes({ error: 'conflict', rev: currentRev }, 409, cors);
        }

        const rev = currentRev + 1;
        const updatedAt = new Date().toISOString();
        await env.DATA.put(id, body, {
          metadata: { rev, updatedAt, tokenHash, size: body.byteLength },
        });
        return jsonRes({ rev, updatedAt }, 200, cors);
      }

      if (method === 'DELETE') {
        const token = request.headers.get('X-Write-Token') || '';
        if (!HEX64.test(token)) return jsonRes({ error: 'invalid write token' }, 400, cors);

        const existing = await env.DATA.getWithMetadata(id, { type: 'arrayBuffer' });
        if (existing.value === null) return jsonRes({ error: 'not found' }, 404, cors);

        const tokenHash = await sha256Hex(token);
        if (!existing.metadata || existing.metadata.tokenHash !== tokenHash) {
          return jsonRes({ error: 'forbidden' }, 403, cors);
        }

        await env.DATA.delete(id);
        return jsonRes({ ok: true }, 200, cors);
      }

      return jsonRes({ error: 'method not allowed' }, 405, cors);
    } catch (e) {
      return jsonRes({ error: 'internal error' }, 500, cors);
    }
  },
};
