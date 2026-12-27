/**
 * Zero-dependency Cloudflare Worker (Web Fetch API) adapter for dhamma-research-mcp.
 * Runs completely in-memory with zero node:fs calls at request time.
 */
import manifest from '../data/manifest.json' with { type: 'json' };
import snapshot from '../data/snapshot.json' with { type: 'json' };
import { createResearchEngineFromData } from './engine.mjs';
import { createJsonRpcDispatcher, PROTOCOL_VERSION, SERVER_INFO } from './protocol.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version',
  'cache-control': 'no-store',
};

const engine = createResearchEngineFromData(snapshot, manifest);
const dispatch = createJsonRpcDispatcher(engine);

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'GET' && url.pathname === '/healthz') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-worker',
        server: SERVER_INFO,
        protocolVersion: PROTOCOL_VERSION,
        snapshot_sha256: manifest.snapshot.sha256,
        tool_count: engine.listTools().length,
      });
    }

    if (url.pathname === '/mcp' || url.pathname === '/api/mcp') {
      if (request.method !== 'POST') {
        return jsonResponse(
          { error: 'Stateless Streamable HTTP MCP requires POST with application/json.' },
          405,
          { allow: 'POST, OPTIONS' }
        );
      }

      const contentType = (request.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        return jsonResponse({ error: 'Expected Content-Type: application/json.' }, 415);
      }

      const rawText = await request.text();
      if (new TextEncoder().encode(rawText).byteLength > MAX_BODY_BYTES) {
        return jsonResponse({ error: 'Request body exceeds 16 KiB limit.' }, 413);
      }

      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return jsonResponse(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
          400
        );
      }

      const reply = dispatch(parsed);
      if (reply === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(reply, 200);
    }

    return jsonResponse({ error: 'Not found. Use POST /mcp or GET /healthz.' }, 404);
  },
};
