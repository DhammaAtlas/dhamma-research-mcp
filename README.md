# Dhamma Research MCP (`@dhamma-atlas/research-mcp`)

> **Status:** Active v0.1 (Private) · Zero-dependency read-only stdio MCP gateway

A unified, read-only **Model Context Protocol (MCP)** server spanning the public **DhammaAtlas** research corpora in one verified, quote-free snapshot:

- **Dhamma Ontology (v0.1 / Tipiṭaka v151 pin):** 203 canonical concepts + 82 contextual phrases with stable ASCII IDs, Sinhala-script Pāli, Sinhala, English, and Romanized aliases.
- **Tipiṭaka Cosmos:** 198 cross-text hubs across 13 indexed Buddha Jayanthi Tipiṭaka books (98 physical shards), per-collection verified edge/receipt counts, and sample Tipitaka.lk citation IDs.
- **Jātaka Cosmos (v76):** 550-title Sinhala catalogue crosswalk, 30 verified illustrated stories with SHA-256 source pins, commentary-scoped character appearances, and 48 Saṃsāra Thread stops.

## Supported Read-Only Tools

All tools are annotated `readOnlyHint: true`, bounded to 64 KiB per response, and explicitly declare indexed corpus boundaries:

| Tool | Purpose |
| --- | --- |
| `corpus_overview` | Returns verified counts, snapshot SHA-256, live URLs, and explicit scope boundaries. |
| `search_concepts` | Multilingual search across ASCII IDs, English, Sinhala, Pāli, and Romanized Pāli with Tipiṭaka attestation counts. |
| `get_concept_profile` | Full trilingual concept metadata plus per-collection Tipiṭaka edge/receipt counts and sample citation IDs. |
| `search_jatakas` | Search all 550 Sinhala Jātaka catalogue slots and 30 verified stories by number, title, or theme. |
| `get_jataka_story` | Verified story metadata, SHA-256 source receipts, commentary characters, or factual catalogue slot status. |
| `trace_jataka_character` | Traditional commentary appearances and Saṃsāra Thread stops with paragraph-pinned locators. |

## Strict Guardrails

- **Quote-free & copyright-safe:** returns citation IDs, source URLs, SHA-256 pins, and concise editorial metadata — never republished primary prose.
- **Private corpus isolation:** private sermon archives (such as `waharaka-deshana-cosmos`) are strictly excluded and verified absent in tests.
- **Honest scope refusals:** empty searches or queued catalogue slots always state indexed coverage rather than fabricating identities or implying doctrinal absence.

## Connect Locally (Zero Dependencies, Node 22+)

Replace `/absolute/path/to/dhamma-research-mcp` with your checkout path:

```sh
codex mcp add dhamma-research -- node "/absolute/path/to/dhamma-research-mcp/src/server.mjs"
claude mcp add --transport stdio --scope user dhamma-research -- node "/absolute/path/to/dhamma-research-mcp/src/server.mjs"
```

## Rebuild Snapshot & Test

```sh
npm run build   # Regenerate data/snapshot.json + data/manifest.json from sibling checkouts
npm test        # Run SHA-256 integrity, privacy, tool grounding, and live stdio JSON-RPC tests
```
