#!/usr/bin/env node
/**
 * Zero-dependency stateless Streamable HTTP MCP server (MCP 2024-11-05).
 *
 * Endpoints:
 *   POST /mcp     - JSON-RPC 2.0 request (200 JSON response, or 202 for notifications)
 *   GET  /healthz - Liveness & SHA-256 snapshot identity
 *
 * Binds to 127.0.0.1:8787 by default (override via MCP_HOST / MCP_PORT).
 */
import http from 'node:http';
import { createResearchEngine } from './engine.mjs';
import { createJsonRpcDispatcher, PROTOCOL_VERSION, SERVER_INFO } from './protocol.mjs';

const MAX_BODY_BYTES = 16 * 1024;

function writeJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version',
    ...extraHeaders,
  });
  res.end(body);
}

export function createHttpServer({ dataDir } = {}) {
  const engine = createResearchEngine(dataDir);
  const dispatch = createJsonRpcDispatcher(engine);

  return http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'POST, GET, OPTIONS',
        'access-control-allow-headers': 'content-type, accept, mcp-protocol-version',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && url.pathname === '/healthz') {
      writeJson(res, 200, {
        ok: true,
        server: SERVER_INFO,
        protocolVersion: PROTOCOL_VERSION,
        snapshot_sha256: engine.manifest.snapshot.sha256,
        tool_count: engine.listTools().length,
      });
      return;
    }

    if (url.pathname === '/mcp' || url.pathname === '/api/mcp') {
      if (req.method !== 'POST') {
        writeJson(
          res,
          405,
          { error: 'Stateless Streamable HTTP MCP requires POST with application/json.' },
          { allow: 'POST, OPTIONS' }
        );
        return;
      }

      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        writeJson(res, 415, { error: 'Expected Content-Type: application/json.' });
        return;
      }

      const chunks = [];
      let total = 0;
      let aborted = false;

      req.on('data', (chunk) => {
        if (aborted) return;
        total += chunk.length;
        if (total > MAX_BODY_BYTES) {
          aborted = true;
          writeJson(res, 413, { error: 'Request body exceeds 16 KiB limit.' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        let parsed;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          writeJson(res, 400, {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error' },
          });
          return;
        }

        const response = dispatch(parsed);
        if (response === null) {
          res.writeHead(202, {
            'access-control-allow-origin': '*',
            'cache-control': 'no-store',
          });
          res.end();
          return;
        }
        writeJson(res, 200, response);
      });
      return;
    }

    writeJson(res, 404, { error: 'Not found. Use POST /mcp or GET /healthz.' });
  });
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('http-server.mjs')
) {
  const host = process.env.MCP_HOST || '127.0.0.1';
  const port = Number(process.env.MCP_PORT || 8787);
  const server = createHttpServer();
  server.listen(port, host, () => {
    console.error(`dhamma-research-mcp Streamable HTTP listening on http://${host}:${port}/mcp`);
  });
}
