#!/usr/bin/env node
/**
 * Zero-dependency read-only MCP stdio server (JSON-RPC 2.0, MCP 2024-11-05).
 */
import readline from 'node:readline';
import { createResearchEngine } from './engine.mjs';

const SERVER_INFO = {
  name: 'dhamma-research-mcp',
  version: '0.1.0',
};
const PROTOCOL_VERSION = '2024-11-05';

export function startStdioServer({ input = process.stdin, output = process.stdout, dataDir } = {}) {
  const engine = createResearchEngine(dataDir);

  function send(msg) {
    output.write(JSON.stringify(msg) + '\n');
  }

  function sendError(id, code, message) {
    send({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  }

  function handleMessage(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      if (msg && Object.hasOwn(msg, 'id')) {
        sendError(msg.id, -32600, 'Invalid Request');
      }
      return;
    }

    const { id, method, params } = msg;

    // Notifications have no id and require no response.
    if (id === undefined) {
      return;
    }

    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      send({
        jsonrpc: '2.0',
        id,
        result: { tools: engine.listTools() },
      });
      return;
    }

    if (method === 'tools/call') {
      const name = params?.name;
      const args = params?.arguments ?? {};
      try {
        const result = engine.callTool(name, args);
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result) }],
          },
        });
      } catch (err) {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: err.message }],
          },
        });
      }
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  }

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      handleMessage(JSON.parse(trimmed));
    } catch {
      sendError(null, -32700, 'Parse error');
    }
  });
  return rl;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('server.mjs')) {
  try {
    startStdioServer();
  } catch (err) {
    console.error('dhamma-research-mcp:', err.message);
    process.exitCode = 1;
  }
}
