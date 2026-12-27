#!/usr/bin/env node
/**
 * Zero-dependency read-only MCP stdio server (JSON-RPC 2.0, MCP 2024-11-05).
 */
import readline from 'node:readline';
import { createResearchEngine } from './engine.mjs';
import { createJsonRpcDispatcher } from './protocol.mjs';

export function startStdioServer({ input = process.stdin, output = process.stdout, dataDir } = {}) {
  const engine = createResearchEngine(dataDir);
  const dispatch = createJsonRpcDispatcher(engine);

  function send(msg) {
    output.write(JSON.stringify(msg) + '\n');
  }

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const response = dispatch(parsed);
    if (response !== null) {
      send(response);
    }
  });
  return rl;
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('server.mjs')
) {
  try {
    startStdioServer();
  } catch (err) {
    console.error('dhamma-research-mcp:', err.message);
    process.exitCode = 1;
  }
}
