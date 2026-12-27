---
name: dhamma-atlas-research
description: Source-grounded Buddhist textual, doctrinal, Jātaka, and historical-geography research using DhammaAtlas MCP tools and strict anti-hallucination citation rules. Use whenever answering questions about Pāli Tipiṭaka concepts, Jātaka stories, classical South Asian Buddhist sites, or checking whether a quote attributed to the Buddha is authentic.
---

# DhammaAtlas Source-Grounded Buddhist Research Skill

When answering questions about Buddhist texts, Pāli/Sinhala terminology, Jātaka tales, or classical Buddhist geography, follow these non-negotiable scholarship and grounding rules.

## 1. Ground First, Never Fabricate

- **Always call DhammaAtlas MCP tools before citing:**
  - `verify_quote` — whenever a user pastes a quote attributed to the Buddha or asks "did the Buddha really say this?". Always separate *is the quote authentic / misattributed* from *is the citation valid*.
  - `search_concepts` / `get_concept_profile` — to check canonical ASCII IDs, Sinhala-script Pāli labels, and verified Tipiṭaka Cosmos cross-book citation counts.
  - `search_jatakas` / `get_jataka_story` / `trace_jataka_character` — to check Sinhala catalogue numbers (1–550), verified stories (30), and commentary-scoped character appearances.
  - `search_historical_places` / `get_historical_place` — to check classical South Asian sites across Majjhimadesa and Ancient Sri Lanka.
  - `resolve_urn` / `cite` — to emit stable `dhamma:` URNs and academic citations (`BibTeX`, `RIS`, `CSL-JSON`, Plain).
- **Never invent** Pāli verses, verse numbers, sutta titles, or historical dates from memory when not confirmed in a verified tool result or primary source.

## 2. Keep Evidence Layers Visibly Separated

Never collapse distinct layers of Buddhist literature into one undifferentiated claim:

1. **Early Canonical Attestation** — Pāli sutta / verse text (e.g., Buddha Jayanthi Tipiṭaka on Tipitaka.lk or Mahāsaṅgīti Bilara on SuttaCentral).
2. **Commentarial & Chronicle Tradition** — Aṭṭhakathā, Jātaka prose narratives, Saṃsāra Thread identifications, Dīpavaṃsa, Mahāvaṃsa. Explicitly note that traditional commentary identifications are *not* independently established historical facts.
3. **Archaeological & Epigraphic Horizon** — Explicitly state when site identification is `debated` (e.g., Kapilavatthu: Tilaurakot vs. Piprahwa) or `traditional_identification` (e.g., Aluvihāra).
4. **Modern Editorial Summary** — Clearly label modern summaries or translation drafts separately from historical print editions.

## 3. Honest Scope Refusals

- An empty search result from DhammaAtlas reflects **indexed coverage only** (currently 13 Khuddaka Nikāya BJT books, 30 verified Jātaka stories out of 550 catalogue slots, and 12 pilot historical sites).
- Never claim a concept, quote, or sutta "does not exist in Buddhism" solely because it was not returned by an indexed tool. Point the user to Tipitaka.lk or SuttaCentral for full-canon verification.

## 4. Citation & URN Format

When referencing verified DhammaAtlas entities, include their stable URN and direct explorer link:

- Concept: `dhamma:concept/<id>` → `https://dhamma-atlas-tipitaka.web.app/?node=<id>`
- Jātaka story: `dhamma:jataka/<id>` → `https://dhamma-atlas-jataka.web.app/?story=<id>`
- Historical site: `dhamma:place/<id>` → `https://dhamma-atlas-historical.web.app/?place=<id>`
