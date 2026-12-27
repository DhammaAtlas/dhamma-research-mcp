# Dhamma Research MCP (`@dhamma-atlas/research-mcp`)

> **Status:** Active v0.3 (Public · MIT) · Zero-dependency read-only stdio & Streamable HTTP MCP gateway (11 tools + reusable AI Skill)

A unified, read-only **Model Context Protocol (MCP)** server spanning all four public/shared **DhammaAtlas** research pillars in one verified, quote-free snapshot:

- **Dhamma Ontology (v0.1 / Tipiṭaka v151 pin):** 203 canonical concepts + 82 contextual phrases with stable ASCII IDs, Sinhala-script Pāli, Sinhala, English, and Romanized aliases.
- **Tipiṭaka Cosmos:** 198 cross-text hubs across 13 indexed Buddha Jayanthi Tipiṭaka books (98 physical shards), per-collection verified edge/receipt counts, and sample Tipitaka.lk citation IDs.
- **Jātaka Cosmos (v76):** 550-title Sinhala catalogue crosswalk, 30 verified illustrated stories with SHA-256 source pins, commentary-scoped character appearances, and 48 Saṃsāra Thread stops.
- **Buddhist Historical Atlas (v0.1):** 12 evidence-tiered classical South Asian sites (9 Majjhimadesa + 3 Ancient Sri Lanka) keeping canonical attestations, chronicle traditions, and archaeological status visibly separated.

## Supported Read-Only Tools (11)

All tools are annotated `readOnlyHint: true`, bounded to 64 KiB per response, and explicitly declare indexed corpus boundaries:

| Tool | Purpose |
| --- | --- |
| `corpus_overview` | Verified counts, snapshot SHA-256, live URLs, and explicit scope boundaries across all 4 pillars. |
| `search_concepts` | Multilingual search across ASCII IDs, English, Sinhala, Pāli, and Romanized Pāli with Tipiṭaka attestation counts. |
| `get_concept_profile` | Full trilingual concept metadata plus per-collection Tipiṭaka edge/receipt counts and sample citation IDs. |
| `search_jatakas` | Search all 550 Sinhala Jātaka catalogue slots and 30 verified stories by number, title, or theme. |
| `get_jataka_story` | Verified story metadata, SHA-256 source receipts, commentary characters, or factual catalogue slot status. |
| `trace_jataka_character` | Traditional commentary appearances and Saṃsāra Thread stops with paragraph-pinned locators. |
| `search_historical_places` | Search the 12-site Historical Atlas pilot gazetteer by name, locality, region, or archaeological status. |
| `get_historical_place` | Full 3-layer evidence dossier (canon, chronicle, archaeology, approximate coordinates, explorer links) for a site ID. |
| `resolve_urn` | Resolve any stable `dhamma:` URN (`dhamma:concept/<id>`, `dhamma:jataka/<id>`, `dhamma:place/<id>`) to verified metadata and live URL. |
| `cite` | Generate paste-ready scholarly citations (**Plain**, **BibTeX**, **RIS**, **CSL-JSON**) with licence and URN metadata. |
| `verify_quote` | Check pasted text against the curated misattributed/paraphrased Buddha quotes ledger, scan for canonical concepts, and verify an optional alleged citation. |

## Reusable Grounded AI Skill

Drop [`skills/dhamma-atlas-research/SKILL.md`](skills/dhamma-atlas-research/SKILL.md) into Claude Code, Codex, Antigravity, or Cursor to enforce anti-hallucination citation rules and 3-layer evidence separation across every Buddhist query.

## Strict Guardrails

- **Quote-free & copyright-safe:** returns citation IDs, source URLs, SHA-256 pins, and concise editorial metadata — never republished primary prose.
- **Private corpus isolation:** private sermon archives (such as `waharaka-deshana-cosmos`) are strictly excluded and verified absent in automated tests.
- **Honest scope refusals:** empty searches, queued Jātaka slots, post-canonical sites, and debated localizations always disclose boundaries transparently.

## Connect Locally (Zero Dependencies, Node 22+)

### 1. Local stdio transport

```sh
codex mcp add dhamma-research -- node "/absolute/path/to/dhamma-research-mcp/src/server.mjs"
claude mcp add --transport stdio --scope user dhamma-research -- node "/absolute/path/to/dhamma-research-mcp/src/server.mjs"
```

### 2. Stateless Streamable HTTP transport

```sh
npm run start:http
# Binds to http://127.0.0.1:8787/mcp (override via MCP_HOST / MCP_PORT)
# Health check: GET http://127.0.0.1:8787/healthz
```

## Rebuild Snapshot & Test

```sh
npm run build   # Regenerate data/snapshot.json + data/manifest.json from sibling checkouts
npm test        # Run SHA-256 integrity, privacy, 8-tool grounding, stdio, and Streamable HTTP tests
```
