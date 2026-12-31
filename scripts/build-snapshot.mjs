#!/usr/bin/env node
/**
 * Builds a deterministic, quote-free, SHA-256-verified snapshot combining all 4 public/shared pillars:
 * - dhamma-ontology (214 canonical concepts + 82 contextual phrases)
 * - tipitaka-knowledge-graph (199 verified cross-text hubs + release counts, quote-free)
 * - jataka-knowledge-graph (550-title catalogue + 30 verified stories + 48 Saṃsāra Thread stops)
 * - buddhist-historical-atlas (30 evidence-tiered South & Southeast Asian sites + 9 transmission milestones)
 *
 * Strictly excludes private sermon archives.
 */
import {publicEntry} from '../src/fingerprints.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

function readLocalJson(relPath) {
  const full = path.resolve(ROOT, relPath);
  const raw = fs.readFileSync(full);
  return {
    sha256: crypto.createHash('sha256').update(raw).digest('hex'),
    data: JSON.parse(raw.toString('utf8')),
  };
}

function highestNumberField(obj, key) {
  let max = null;
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && Number.isInteger(val[key])) {
      if (max === null || val[key] > max) max = val[key];
    }
  }
  return max;
}

function main() {
  const ontManifest = readLocalJson('../dhamma-ontology/ontology/manifest.json');
  const ontCanonical = readLocalJson('../dhamma-ontology/ontology/canonical-concepts.json');
  const ontContextual = readLocalJson('../dhamma-ontology/ontology/contextual-phrases.json');

  const tipQueue = readLocalJson('../tipitaka-knowledge-graph/docs/INGESTION_QUEUE.json');
  const tipReport = readLocalJson('../tipitaka-knowledge-graph/graph/verification_report.json');

  const jatStories = readLocalJson('../jataka-knowledge-graph/web/stories.json');
  const jatThreads = readLocalJson('../jataka-knowledge-graph/web/samsara-threads.json');
  const jatCatalogue = readLocalJson('../jataka-knowledge-graph/packs/catalogue/catalogue.json');
  const jatMetrics = readLocalJson('../jataka-knowledge-graph/docs/QUALITY_METRICS.json');
  const jatReport = readLocalJson('../jataka-knowledge-graph/graph/verification_report.json');

  const histPlaces = readLocalJson('../buddhist-historical-atlas/data/places.json');
  const histRoutes = readLocalJson('../buddhist-historical-atlas/data/routes.json');
  const histManifest = readLocalJson('../buddhist-historical-atlas/data/manifest.json');
  const misattributions = readLocalJson('../dhamma-atlas/verify/misattributions.json');

  // Compact quote-free Tipiṭaka cross-text hub index
  const rawHubs = tipReport.data.research_context?.cross_text_hubs ?? {};
  const tipitakaHubs = {};
  for (const id of Object.keys(rawHubs).sort()) {
    const h = rawHubs[id];
    const byCol = {};
    let totalEdges = 0;
    let totalReceipts = 0;
    for (const col of Object.keys(h.by_collection ?? {}).sort()) {
      const c = h.by_collection[col];
      totalEdges += c.verified_edges ?? 0;
      totalReceipts += c.distinct_receipts ?? 0;
      byCol[col] = {
        verified_edges: c.verified_edges ?? 0,
        distinct_receipts: c.distinct_receipts ?? 0,
        sample_receipts: (c.sample_receipts ?? []).slice(0, 4),
      };
    }
    tipitakaHubs[id] = {
      node_tier: h.node_tier ?? 'canonical',
      collection_count: Object.keys(byCol).length,
      total_verified_edges: totalEdges,
      total_distinct_receipts: totalReceipts,
      by_collection: byCol,
    };
  }

  // Compact Jātaka 550-title catalogue crosswalk
  const verifiedBySinhalaNo = new Map(
    jatStories.data.stories.map((s) => [s.sinhalaNumber, s.id])
  );
  const catalogue = jatCatalogue.data.sinhala_catalogue.map((row) => ({
    sinhala_number: row.sinhala_number,
    usj_label: row.usj?.row?.label ?? '',
    usj_url: row.usj?.url ?? '',
    sinhala_title: row.sinhala_script_index?.title ?? '',
    verified_story_id: verifiedBySinhalaNo.get(row.sinhala_number) ?? null,
    status: verifiedBySinhalaNo.has(row.sinhala_number) ? 'verified_identity' : 'queued_catalogue_slot',
  }));

  // Compact Jātaka 30 verified stories
  const stories = {};
  for (const s of jatStories.data.stories) {
    stories[s.id] = {
      id: s.id,
      sinhala_number: s.sinhalaNumber,
      title: s.title,
      themes: (s.themes ?? []).map((t) => ({ id: t.id, en: t.en, si: t.si })),
      summary_en: s.summaries?.en ?? '',
      summary_si: s.summaries?.si ?? '',
      caveat_en: s.caveats?.en ?? '',
      sources: (s.sources ?? []).map((src) => ({
        kind: src.kind,
        title: src.title,
        url: src.url,
        locator: src.locator ?? '',
        sha256: src.sha256 ?? null,
      })),
      characters: (s.characters ?? []).map((ch) => ({
        id: ch.id,
        name: ch.name,
        role_en: ch.role?.en ?? '',
        source: ch.source ?? 'commentary',
        locator: ch.locator ?? '',
        paragraph: ch.evidence?.paragraph ?? null,
        sha256: ch.evidence?.sha256 ?? null,
      })),
      live_url: `https://dhamma-atlas-jataka.web.app/?story=${s.id}`,
    };
  }

  const tipRel = tipQueue.data.latest_release ?? {};
  const jatSiteNum = highestNumberField(jatMetrics.data, 'site_version');

  const snapshot = {
    schema_version: 2,
    scope_boundary:
      'Quote-free research metadata covering Dhamma Ontology (v0.2 / Tipiṭaka v153, 214 canonical concepts), Tipiṭaka Cosmos (13 indexed BJT Khuddaka Nikāya books), Jātaka Cosmos (550-title catalogue, 30 verified stories), and Buddhist Historical Atlas (30 evidence-tiered South & Southeast Asian sites + 9 transmission milestones). Empty results reflect indexed coverage only, never doctrinal or historical absence. Private sermon archives are strictly excluded.',
    corpora: {
      ontology: {
        package_version: ontManifest.data.package_version,
        source_release: ontManifest.data.pinned_source.release,
        canonical_count: ontCanonical.data.count,
        contextual_count: ontContextual.data.count,
      },
      tipitaka: {
        live_url: 'https://dhamma-atlas-tipitaka.web.app/',
        public_http_mcp: 'https://dhammapada-cosmos.laceypigeon64.chatgpt.site/api/mcp',
        canonical_books: tipRel.canonical_books ?? 13,
        physical_shards: tipRel.physical_shards ?? 98,
        verified_edges: tipRel.verified_edges ?? tipReport.data.verified_edges,
        semantic_claims: tipRel.semantic_claims ?? 1189,
        exact_receipts: tipRel.exact_receipts ?? tipReport.data.total_exact_receipts,
        cross_text_hubs: Object.keys(tipitakaHubs).length,
      },
      jataka: {
        live_url: 'https://dhamma-atlas-jataka.web.app/',
        site_version: jatSiteNum ? `v${jatSiteNum}` : 'verified',
        catalogue_titles: catalogue.length,
        verified_stories: jatReport.data.verified_stories,
        exact_pali_segments: jatReport.data.exact_pali_segments,
        commentary_appearances: jatReport.data.commentary_appearances,
        paragraph_pinned_appearances: jatReport.data.paragraph_pinned_appearances,
        samsara_threads: jatThreads.data.threads.length,
        samsara_stops: jatThreads.data.threads.reduce((n, t) => n + t.stops.length, 0),
        full_english_readers: jatMetrics.data.full_book_audit?.full_english_edition ?? 16,
        modern_sinhala_drafts: jatMetrics.data.full_book_audit?.modern_sinhala_draft_complete ?? 15,
      },
      historical_atlas: {
        package_version: histManifest.data.package_version,
        total_places: histManifest.data.counts.total_places,
        total_route_stops: histManifest.data.counts.total_route_stops ?? 0,
        by_region: histManifest.data.counts.by_region,
        by_canonical_status: histManifest.data.counts.by_canonical_status,
        by_archaeological_status: histManifest.data.counts.by_archaeological_status,
      },
      quote_verifier: {
        misattributions_count: misattributions.data.entries.length,
      },
    },
    ontology: {
      canonical: ontCanonical.data.concepts,
      contextual: ontContextual.data.concepts,
    },
    tipitaka_hubs: tipitakaHubs,
    jataka: {
      catalogue,
      stories,
      samsara_threads: jatThreads.data.threads,
    },
    historical_places: histPlaces.data.places,
    historical_routes: histRoutes.data.routes ?? [],
    misattributions: misattributions.data.entries.map(publicEntry),
  };

  const snapshotText = JSON.stringify(snapshot) + '\n';
  const snapshotSha = crypto.createHash('sha256').update(snapshotText, 'utf8').digest('hex');

  const manifest = {
    schema_version: 3,
    package_version: '0.5.0',
    inputs: {
      ontology_manifest_sha256: ontManifest.sha256,
      tipitaka_queue_sha256: tipQueue.sha256,
      tipitaka_report_sha256: tipReport.sha256,
      jataka_stories_sha256: jatStories.sha256,
      jataka_threads_sha256: jatThreads.sha256,
      jataka_catalogue_sha256: jatCatalogue.sha256,
      jataka_metrics_sha256: jatMetrics.sha256,
      jataka_report_sha256: jatReport.sha256,
      historical_places_sha256: histPlaces.sha256,
      historical_routes_sha256: histRoutes.sha256,
      historical_manifest_sha256: histManifest.sha256,
      misattributions_sha256: misattributions.sha256,
    },
    snapshot: {
      file: 'snapshot.json',
      bytes: Buffer.byteLength(snapshotText, 'utf8'),
      sha256: snapshotSha,
    },
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, 'snapshot.json'), snapshotText, 'utf8');
  fs.writeFileSync(path.join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(
    `Built v0.5.0 data/snapshot.json (${manifest.snapshot.bytes} bytes, sha256=${snapshotSha.slice(0, 12)}...): ` +
      `${snapshot.corpora.ontology.canonical_count} canonical concepts, ` +
      `${snapshot.corpora.tipitaka.cross_text_hubs} Tipiṭaka hubs, ` +
      `${snapshot.corpora.jataka.catalogue_titles} Jātaka slots (${snapshot.corpora.jataka.verified_stories} verified), ` +
      `${snapshot.corpora.historical_atlas.total_places} historical sites.`
  );
}

main();
