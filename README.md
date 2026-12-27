# Dhamma Research MCP

> **Status:** Planned / Incubation (Private)

A planned unified, read-only **Model Context Protocol (MCP)** gateway spanning multiple DhammaAtlas knowledge graphs and research indexes.

## Current state across DhammaAtlas

Dedicated read-only MCP servers already run inside individual repositories:

- **[	ipitaka-knowledge-graph](https://github.com/DhammaAtlas/tipitaka-knowledge-graph):** local stdio MCP (bilingual receipts) + public stateless Streamable HTTP MCP (`https://dhammapada-cosmos.laceypigeon64.chatgpt.site/api/mcp`, citation IDs and Tipitaka.lk links only).
- **[waharaka-deshana-cosmos](https://github.com/DhammaAtlas/waharaka-deshana-cosmos):** private local stdio MCP (archive statistics, lexical signals, comparative evidence ledger; never serves raw sermon text).
- **[jataka-knowledge-graph](https://github.com/DhammaAtlas/jataka-knowledge-graph):** MCP server planned for a future stage.

## Planned scope & guardrails

- **Unified read-only toolset:** cross-corpus concept lookup, source-pinned passage receipts, directed semantic paths, and explicit corpus-coverage reporting.
- **Strict privacy & copyright boundaries:** public HTTP endpoints return only citation IDs, provenance metadata, and primary-source links; private corpora remain strictly local-only.
- **Honest scope refusals:** empty results always declare indexed corpus boundaries rather than implying doctrinal or textual absence.
- **Automated grounding evals:** every release verified through official MCP client test suites before deployment.

## Activation checklist

- [ ] Finalize shared tool contract across Tipiṭaka, Jātaka, and future public atlases.
- [ ] Add Streamable HTTP + stdio transport adapters with strict corpus visibility isolation.
- [ ] Port and unify cross-repo MCP grounding evaluation suites.