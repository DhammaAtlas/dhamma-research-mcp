import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, '../data');
const MAX_RESPONSE_BYTES = 64 * 1024;

const PHONETIC_SYNONYMS = {
  nirvana: 'nibbana',
  karma: 'kamma',
  dharma: 'dhamma',
  trishna: 'tanha',
  tishna: 'tanha',
  prajna: 'panna',
  dhyana: 'jhana',
  anatman: 'anatta',
  anitya: 'anicca',
  shila: 'sila',
  maitri: 'metta',
  smriti: 'sati',
  arhat: 'arahant',
  samskara: 'sankhara',
  skandha: 'five_aggregates',
  shunyata: 'emptiness',
  pratityasamutpada: 'dependent_origination',
  vipashyana: 'insight',
  shamatha: 'calm_meditation',
};

function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function clampLimit(value, fallback = 10, max = 50) {
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) {
    throw new Error(`limit must be an integer between 1 and ${max}.`);
  }
  return n;
}

function requireQuery(value, name = 'query') {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) {
    throw new Error(`${name} must be a non-empty string (max 120 characters).`);
  }
  return value.trim();
}

export function loadVerifiedSnapshot(dataDir = DEFAULT_DATA_DIR) {
  const manifestPath = path.join(dataDir, 'manifest.json');
  const snapshotPath = path.join(dataDir, 'snapshot.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const raw = fs.readFileSync(snapshotPath);
  const actualSha = crypto.createHash('sha256').update(raw).digest('hex');
  if (actualSha !== manifest.snapshot.sha256) {
    throw new Error(
      `Snapshot SHA-256 mismatch: expected ${manifest.snapshot.sha256}, got ${actualSha}`
    );
  }
  return { manifest, snapshot: JSON.parse(raw.toString('utf8')) };
}

export function createResearchEngine(dataDir = DEFAULT_DATA_DIR) {
  const { manifest, snapshot } = loadVerifiedSnapshot(dataDir);
  return createResearchEngineFromData(snapshot, manifest);
}

export function createResearchEngineFromData(snapshot, manifest) {
  function bounded(obj) {
    const text = JSON.stringify(obj);
    if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
      throw new Error('Result exceeds 64 KiB ceiling; narrow your query or reduce limit.');
    }
    return obj;
  }

  function corpus_overview() {
    return bounded({
      scope_boundary: snapshot.scope_boundary,
      snapshot_sha256: manifest.snapshot.sha256,
      corpora: snapshot.corpora,
    });
  }

  function search_concepts(args = {}) {
    const q = requireQuery(args.query, 'query');
    const includeContextual = Boolean(args.include_contextual);
    const limit = clampLimit(args.limit, 10, 50);
    const qLower = q.normalize('NFC').toLowerCase();
    const qFoldRaw = fold(q);
    const qFold = PHONETIC_SYNONYMS[qFoldRaw] ?? qFoldRaw;

    const pool = Object.values(snapshot.ontology.canonical);
    if (includeContextual) {
      pool.push(...Object.values(snapshot.ontology.contextual));
    }

    const hits = [];
    for (const entry of pool) {
      const fields = [
        entry.id,
        entry.names.en,
        entry.names.pi,
        entry.names.si,
        ...(entry.romanized_aliases ?? []),
      ];
      let score = 0;
      for (const f of fields) {
        const fl = String(f).normalize('NFC').toLowerCase();
        const ff = fold(f);
        if (fl === qLower || ff === qFold) score = Math.max(score, 100);
        else if (fl.startsWith(qLower) || ff.startsWith(qFold)) score = Math.max(score, 60);
        else if (fl.includes(qLower) || ff.includes(qFold)) score = Math.max(score, 30);
      }
      if (score > 0) {
        const hub = snapshot.tipitaka_hubs[entry.id];
        hits.push({
          score,
          id: entry.id,
          type: entry.type,
          tier: entry.tier,
          names: entry.names,
          romanized_aliases: entry.romanized_aliases,
          tipitaka_collections: hub?.collection_count ?? 0,
          tipitaka_verified_edges: hub?.total_verified_edges ?? 0,
          explorer_url: `https://dhamma-atlas-tipitaka.web.app/?node=${entry.id}`,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score || b.tipitaka_verified_edges - a.tipitaka_verified_edges || a.id.localeCompare(b.id));
    const results = hits.slice(0, limit).map(({ score, ...rest }) => rest);

    return bounded({
      query: q,
      include_contextual: includeContextual,
      total_matches: hits.length,
      results,
      scope_note:
        results.length === 0
          ? `No match in the ${snapshot.corpora.ontology.canonical_count} canonical concepts${includeContextual ? ` or ${snapshot.corpora.ontology.contextual_count} contextual phrases` : ''}. Absence from this index does not imply absence from Buddhist texts.`
          : 'Counts reflect verified Tipiṭaka Cosmos coverage only (13 indexed BJT books).',
    });
  }

  function get_concept_profile(args = {}) {
    const id = requireQuery(args.concept_id, 'concept_id').toLowerCase();
    const includeContextual = Boolean(args.include_contextual);
    const entry =
      snapshot.ontology.canonical[id] ??
      (includeContextual ? snapshot.ontology.contextual[id] : null);

    if (!entry) {
      throw new Error(
        `Concept "${id}" not found in indexed ontology${includeContextual ? '' : ' (set include_contextual=true to search contextual phrases)'}.`
      );
    }

    const hub = snapshot.tipitaka_hubs[id] ?? null;
    const collections = hub
      ? Object.entries(hub.by_collection)
          .sort((a, b) => b[1].verified_edges - a[1].verified_edges || a[0].localeCompare(b[0]))
          .slice(0, 25)
          .map(([collection, stats]) => ({ collection, ...stats }))
      : [];

    return bounded({
      concept: entry,
      explorer_url: `https://dhamma-atlas-tipitaka.web.app/?node=${entry.id}`,
      tipitaka_coverage: hub
        ? {
            collection_count: hub.collection_count,
            total_verified_edges: hub.total_verified_edges,
            total_distinct_receipts: hub.total_distinct_receipts,
            top_collections: collections,
          }
        : {
            collection_count: 0,
            total_verified_edges: 0,
            total_distinct_receipts: 0,
            top_collections: [],
            note: 'No cross-text hub entry in the current 13-book Tipiṭaka snapshot.',
          },
      scope_note: 'Quote-free citation summary. Open Tipiṭaka Cosmos or Tipitaka.lk receipts for full bilingual passages.',
    });
  }

  function search_jatakas(args = {}) {
    const q = args.query ? requireQuery(args.query, 'query') : '';
    const themeFilter = args.theme ? fold(requireQuery(args.theme, 'theme')) : '';
    const verifiedOnly = Boolean(args.verified_only);
    const limit = clampLimit(args.limit, 10, 50);
    const qFold = fold(q);
    const qLower = q.normalize('NFC').toLowerCase();
    const numericQuery = /^\d+$/.test(q) ? Number(q) : null;

    const results = [];
    for (const slot of snapshot.jataka.catalogue) {
      const story = slot.verified_story_id ? snapshot.jataka.stories[slot.verified_story_id] : null;
      if (verifiedOnly && !story) continue;

      if (themeFilter) {
        if (!story) continue;
        const themeHit = story.themes.some(
          (t) =>
            fold(t.id).includes(themeFilter) ||
            fold(t.en).includes(themeFilter) ||
            t.si.toLowerCase().includes(themeFilter)
        );
        if (!themeHit) continue;
      }

      let score = q ? 0 : 10;
      if (q) {
        if (numericQuery !== null && slot.sinhala_number === numericQuery) score = 100;
        if (story && story.id.toLowerCase() === qLower) score = 100;
        const fields = [
          slot.usj_label,
          slot.sinhala_title,
          story?.id ?? '',
          story?.title?.en ?? '',
          story?.title?.pi ?? '',
          story?.title?.si ?? '',
        ];
        for (const f of fields) {
          if (!f) continue;
          const fl = f.normalize('NFC').toLowerCase();
          const ff = fold(f);
          if (fl === qLower || ff === qFold) score = Math.max(score, 95);
          else if (fl.includes(qLower) || ff.includes(qFold)) score = Math.max(score, 50);
        }
      }

      if (score > 0) {
        results.push({
          score,
          sinhala_number: slot.sinhala_number,
          status: slot.status,
          verified_story_id: slot.verified_story_id,
          usj_label: slot.usj_label,
          sinhala_title: slot.sinhala_title,
          title: story?.title ?? null,
          themes: story?.themes?.map((t) => t.en) ?? [],
          live_url: story?.live_url ?? null,
        });
      }
    }

    results.sort(
      (a, b) =>
        b.score - a.score ||
        Number(Boolean(b.verified_story_id)) - Number(Boolean(a.verified_story_id)) ||
        a.sinhala_number - b.sinhala_number
    );

    const sliced = results.slice(0, limit).map(({ score, ...rest }) => rest);
    return bounded({
      query: q || null,
      theme: args.theme ?? null,
      verified_only: verifiedOnly,
      total_matches: results.length,
      results: sliced,
      scope_note: `Catalogue covers ${snapshot.corpora.jataka.catalogue_titles} Sinhala titles (${snapshot.corpora.jataka.verified_stories} verified stories; remaining slots are unverified catalogue entries).`,
    });
  }

  function get_jataka_story(args = {}) {
    const rawId = requireQuery(args.story_id, 'story_id').toLowerCase();
    let story = snapshot.jataka.stories[rawId] ?? null;

    if (!story && /^\d+$/.test(rawId)) {
      const num = Number(rawId);
      const slot = snapshot.jataka.catalogue.find((c) => c.sinhala_number === num);
      if (slot?.verified_story_id) {
        story = snapshot.jataka.stories[slot.verified_story_id];
      } else if (slot) {
        return bounded({
          status: 'queued_catalogue_slot',
          sinhala_number: slot.sinhala_number,
          usj_label: slot.usj_label,
          sinhala_title: slot.sinhala_title,
          usj_url: slot.usj_url,
          scope_note:
            'This Sinhala catalogue number is indexed as metadata only and is not yet one of the 30 verified stories. No canonical Pāli identity or narrative text is fabricated.',
        });
      }
    }

    if (!story) {
      throw new Error(
        `Jātaka story "${args.story_id}" not found. Pass a verified story ID (e.g. "ja1", "ja28") or Sinhala catalogue number (1–550).`
      );
    }

    return bounded({
      status: 'verified_identity',
      story,
      scope_note:
        'Canonical Pāli verse references, 1895 English commentary pins, Sinhala catalogue numbers, and editorial summaries remain strictly separated.',
    });
  }

  function trace_jataka_character(args = {}) {
    const q = requireQuery(args.character, 'character');
    const limit = clampLimit(args.limit, 25, 50);
    const qFold = fold(q);
    const qLower = q.normalize('NFC').toLowerCase();

    const matchingThreads = snapshot.jataka.samsara_threads
      .filter(
        (t) =>
          fold(t.id).includes(qFold) ||
          fold(t.name.en).includes(qFold) ||
          t.name.si.toLowerCase().includes(qLower)
      )
      .map((t) => ({
        thread_id: t.id,
        name: t.name,
        stop_count: t.stops.length,
        stops: t.stops.slice(0, limit).map((st) => ({
          story_id: st.story_id,
          story_title: snapshot.jataka.stories[st.story_id]?.title ?? null,
          actor_id: st.actor_id,
          paragraph: st.paragraph,
          sha256: st.sha256,
          anchor: st.anchor,
          live_url: `https://dhamma-atlas-jataka.web.app/?story=${st.story_id}`,
        })),
      }));

    const appearances = [];
    for (const story of Object.values(snapshot.jataka.stories)) {
      for (const ch of story.characters) {
        const hit =
          fold(ch.id).includes(qFold) ||
          fold(ch.name?.en ?? '').includes(qFold) ||
          (ch.name?.si ?? '').toLowerCase().includes(qLower) ||
          fold(ch.role_en).includes(qFold);
        if (hit) {
          appearances.push({
            story_id: story.id,
            story_title_en: story.title.en,
            actor_id: ch.id,
            name: ch.name,
            role_en: ch.role_en,
            locator: ch.locator,
            paragraph: ch.paragraph,
            sha256: ch.sha256,
          });
        }
      }
    }

    return bounded({
      character_query: q,
      samsara_threads: matchingThreads,
      story_scoped_appearances_total: appearances.length,
      story_scoped_appearances: appearances.slice(0, limit),
      scope_note:
        'All character appearances and Saṃsāra Thread stops represent traditional commentary identifications across the 30 indexed stories, never independently established historical identity or chronological order.',
    });
  }

  function search_historical_places(args = {}) {
    const q = args.query ? requireQuery(args.query, 'query') : '';
    const regionFilter = args.region ? requireQuery(args.region, 'region').toLowerCase() : '';
    const archFilter = args.archaeological_status
      ? requireQuery(args.archaeological_status, 'archaeological_status').toLowerCase()
      : '';
    const limit = clampLimit(args.limit, 30, 50);
    const qFold = fold(q);
    const qLower = q.normalize('NFC').toLowerCase();

    const places = snapshot.historical_places ?? [];
    const hits = [];
    for (const p of places) {
      if (regionFilter && p.region !== regionFilter) continue;
      if (archFilter && p.archaeological_horizon.status !== archFilter) continue;

      let score = q ? 0 : 10;
      if (q) {
        const fields = [
          p.id,
          p.region,
          p.names.en,
          p.names.pi,
          p.names.pi_latn,
          p.names.si,
          p.modern_locality.en,
          p.modern_locality.si,
        ];
        for (const f of fields) {
          const fl = String(f).normalize('NFC').toLowerCase();
          const ff = fold(f);
          if (fl === qLower || ff === qFold) score = Math.max(score, 100);
          else if (fl.startsWith(qLower) || ff.startsWith(qFold)) score = Math.max(score, 65);
          else if (fl.includes(qLower) || ff.includes(qFold)) score = Math.max(score, 35);
        }
      }

      if (score > 0) {
        hits.push({
          score,
          id: p.id,
          region: p.region,
          names: p.names,
          modern_locality: p.modern_locality,
          coordinates: p.coordinates,
          canonical_status: p.canonical_attestation.status,
          archaeological_status: p.archaeological_horizon.status,
        });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const results = hits.slice(0, limit).map(({ score, ...rest }) => rest);

    return bounded({
      query: q || null,
      region: regionFilter || null,
      archaeological_status: archFilter || null,
      total_matches: hits.length,
      results,
      scope_note:
        `Gazetteer covers ${places.length} classical South & Southeast Asian Theravāda sites across Majjhimadesa, Gandhāra, Ancient Sri Lanka, and Southeast Asia, separating canonical attestations, chronicle traditions, and archaeological status. Coordinates are approximate modern reference points.`,
    });
  }

  function get_historical_place(args = {}) {
    const id = requireQuery(args.place_id, 'place_id').toLowerCase();
    const place = (snapshot.historical_places ?? []).find((p) => p.id === id);
    if (!place) {
      throw new Error(
        `Historical place "${args.place_id}" not found in the ${(snapshot.historical_places ?? []).length}-site gazetteer. Use search_historical_places to list available IDs.`
      );
    }
    const transmissionMilestone =
      (snapshot.historical_routes ?? [])
        .flatMap((r) => r.stops ?? [])
        .find((s) => s.place_id === id) ?? null;
    return bounded({
      place,
      transmission_milestone: transmissionMilestone,
      scope_note:
        'Early canonical attestations, commentarial/chronicle traditions, and archaeological status are kept strictly separated; coordinates are approximate modern reference points.',
    });
  }

  const DHP_VAGGAS = [
    [1, 20], [21, 32], [33, 43], [44, 59], [60, 75], [76, 89], [90, 99],
    [100, 115], [116, 128], [129, 145], [146, 156], [157, 166], [167, 178],
    [179, 196], [197, 208], [209, 220], [221, 234], [235, 255], [256, 272],
    [273, 289], [290, 305], [306, 319], [320, 333], [334, 359], [360, 382], [383, 423],
  ];

  function parseSuttaUid(raw) {
    const m = String(raw ?? '').trim().match(/^(dn|mn|sn|an|ud|snp|iti|kp|dhp|thag|thig)(\d+)(?:\.(\d+))?$/i);
    if (!m) return null;
    const p = m[1].toLowerCase();
    const a = Number(m[2]);
    const b = m[3] ? Number(m[3]) : null;
    if (p === 'dn' && a >= 1 && a <= 34 && !b) return { uid: `dn${a}`, scSlug: `dn${a}`, title: `Dīgha Nikāya ${a}` };
    if (p === 'mn' && a >= 1 && a <= 152 && !b) return { uid: `mn${a}`, scSlug: `mn${a}`, title: `Majjhima Nikāya ${a}` };
    if (p === 'sn' && a >= 1 && a <= 56 && b && b <= 999) return { uid: `sn${a}.${b}`, scSlug: `sn${a}.${b}`, title: `Saṃyutta Nikāya ${a}.${b}` };
    if (p === 'an' && a >= 1 && a <= 11 && b && b <= 999) return { uid: `an${a}.${b}`, scSlug: `an${a}.${b}`, title: `Aṅguttara Nikāya ${a}.${b}` };
    if (p === 'ud' && a >= 1 && a <= 8 && b && b <= 10) return { uid: `ud${a}.${b}`, scSlug: `ud${a}.${b}`, title: `Udāna ${a}.${b}` };
    if (p === 'snp' && a >= 1 && a <= 5 && b && b <= 30) return { uid: `snp${a}.${b}`, scSlug: `snp${a}.${b}`, title: `Sutta Nipāta ${a}.${b}` };
    if (p === 'iti' && a >= 1 && a <= 112 && !b) return { uid: `iti${a}`, scSlug: `iti${a}`, title: `Itivuttaka ${a}` };
    if (p === 'kp' && a >= 1 && a <= 9 && !b) return { uid: `kp${a}`, scSlug: `kp${a}`, title: `Khuddakapāṭha ${a}` };
    if (p === 'thag' && a >= 1 && a <= 21 && b && b <= 120) return { uid: `thag${a}.${b}`, scSlug: `thag${a}.${b}`, title: `Theragāthā ${a}.${b}` };
    if (p === 'thig' && a >= 1 && a <= 16 && b && b <= 50) return { uid: `thig${a}.${b}`, scSlug: `thig${a}.${b}`, title: `Therīgāthā ${a}.${b}` };
    if (p === 'dhp' && a >= 1 && a <= 423 && !b) {
      const v = DHP_VAGGAS.find(([lo, hi]) => a >= lo && a <= hi);
      if (v) return { uid: `dhp${a}`, scSlug: `dhp${v[0]}-${v[1]}`, title: `Dhammapada Verse ${a} (vv. ${v[0]}–${v[1]})` };
    }
    return null;
  }

  function parseUrn(urnRaw) {
    const cleaned = requireQuery(urnRaw, 'urn');
    const m = cleaned.match(/^dhamma:(concept|jataka|place|tipitaka)\/([a-z0-9_.]+)$/i);
    if (!m) {
      throw new Error(
        `Invalid URN "${cleaned}". Expected dhamma:concept/<id>, dhamma:jataka/<id>, dhamma:place/<id>, or dhamma:tipitaka/<sutta_uid>.`
      );
    }
    return { kind: m[1].toLowerCase(), id: m[2].toLowerCase() };
  }

  function resolve_urn(args = {}) {
    const { kind, id } = parseUrn(args.urn);
    if (kind === 'tipitaka') {
      const sutta = parseSuttaUid(id);
      if (!sutta) {
        throw new Error(`Unsupported Tipiṭaka sutta reference "${id}". Try e.g. dhamma:tipitaka/mn10, dn16, sn56.11, an3.65, ud1.1, dhp1.`);
      }
      const scUrl = `https://suttacentral.net/${sutta.scSlug}`;
      return bounded({
        urn: `dhamma:tipitaka/${sutta.uid}`,
        kind: 'tipitaka',
        title: sutta.title,
        url: scUrl,
        primary_sources: {
          suttacentral: scUrl,
          tipitaka_lk: 'https://tipitaka.lk/',
        },
        scope_note: 'Direct canonical UID reference. Inspect the linked primary edition for verbatim Pāli text.',
      });
    }
    if (kind === 'concept') {
      const profile = get_concept_profile({ concept_id: id, include_contextual: true });
      return bounded({
        urn: `dhamma:concept/${id}`,
        kind: 'concept',
        url: profile.explorer_url,
        data: profile,
      });
    }
    if (kind === 'jataka') {
      const story = get_jataka_story({ story_id: id });
      return bounded({
        urn: `dhamma:jataka/${id}`,
        kind: 'jataka',
        url: story.story?.live_url ?? 'https://dhamma-atlas-jataka.web.app/#library',
        data: story,
      });
    }
    const place = get_historical_place({ place_id: id });
    return bounded({
      urn: `dhamma:place/${id}`,
      kind: 'place',
      url: `https://dhamma-atlas-historical.web.app/?place=${id}`,
      data: place,
    });
  }

  function cite(args = {}) {
    const { kind, id } = parseUrn(args.urn);
    const format = args.format ? requireQuery(args.format, 'format').toLowerCase() : 'all';
    if (!['all', 'plain', 'bibtex', 'ris', 'csl_json'].includes(format)) {
      throw new Error('format must be one of: all, plain, bibtex, ris, csl_json.');
    }

    let title;
    let container;
    let url;
    let license;
    let note;

    if (kind === 'tipitaka') {
      const sutta = parseSuttaUid(id);
      if (!sutta) throw new Error(`Unsupported Tipiṭaka sutta reference "${id}".`);
      title = sutta.title;
      container = 'Pāli Tipiṭaka (SuttaCentral / Buddha Jayanthi Tipiṭaka)';
      url = `https://suttacentral.net/${sutta.scSlug}`;
      license = 'Primary Pāli text on SuttaCentral (Bilara CC0-1.0) and Buddha Jayanthi Edition at Tipitaka.lk.';
      note = `URN: dhamma:tipitaka/${sutta.uid}`;
    } else if (kind === 'concept') {
      const c = snapshot.ontology.canonical[id] ?? snapshot.ontology.contextual[id];
      if (!c) throw new Error(`Concept "${id}" not found.`);
      title = `${c.names.en} (${c.names.pi} / ${c.names.si})`;
      container = 'DhammaAtlas Tipiṭaka Cosmos';
      url = `https://dhamma-atlas-tipitaka.web.app/?node=${id}`;
      license = 'Quote-free graph metadata; primary BJT source linked at Tipitaka.lk.';
      note = `URN: dhamma:concept/${id}; Tier: ${c.tier}`;
    } else if (kind === 'jataka') {
      const s = snapshot.jataka.stories[id];
      if (!s) throw new Error(`Verified Jātaka story "${id}" not found.`);
      title = `${s.title.en} (${s.title.pi} / ${s.title.si})`;
      container = 'DhammaAtlas Jātaka Cosmos';
      url = s.live_url;
      license = 'Canonical Pāli (SuttaCentral Bilara CC0-1.0); 1895 Chalmers/Cowell commentary public domain.';
      note = `URN: dhamma:jataka/${id}; Sinhala Catalogue #${String(s.sinhala_number).padStart(3, '0')}`;
    } else {
      const p = (snapshot.historical_places ?? []).find((x) => x.id === id);
      if (!p) throw new Error(`Historical place "${id}" not found.`);
      title = `${p.names.en} (${p.names.pi_latn} / ${p.names.si})`;
      container = 'DhammaAtlas Buddhist Historical Atlas';
      url = `https://dhamma-atlas-historical.web.app/?place=${id}`;
      license = 'Open quote-free gazetteer metadata (DhammaAtlas).';
      note = `URN: dhamma:place/${id}; Archaeological status: ${p.archaeological_horizon.status}`;
    }

    const citeKey = `dhammaatlas_${kind}_${id}`;
    const year = '2026';
    const plain = `DhammaAtlas (${year}). "${title}." ${container}. URN: dhamma:${kind}/${id}. ${url}`;
    const bibtex = `@misc{${citeKey},\n  author = {{DhammaAtlas}},\n  title = {${title}},\n  howpublished = {${container}},\n  year = {${year}},\n  url = {${url}},\n  note = {${note}}\n}`;
    const ris = [
      'TY  - ELEC',
      `AU  - DhammaAtlas`,
      `TI  - ${title}`,
      `T2  - ${container}`,
      `PY  - ${year}`,
      `UR  - ${url}`,
      `N1  - ${note}`,
      'ER  -',
    ].join('\n');
    const csl_json = {
      id: citeKey,
      type: 'webpage',
      title,
      'container-title': container,
      author: [{ literal: 'DhammaAtlas' }],
      issued: { 'date-parts': [[2026]] },
      URL: url,
      note,
    };

    const citations =
      format === 'all'
        ? { plain, bibtex, ris, csl_json }
        : { [format]: { plain, bibtex, ris, csl_json }[format] };

    return bounded({
      urn: `dhamma:${kind}/${id}`,
      url,
      license,
      citations,
    });
  }

  function verify_quote(args = {}) {
    if (typeof args.text !== 'string' || !args.text.trim() || args.text.trim().length > 2000) {
      throw new Error('text must be a non-empty string (max 2000 characters).');
    }
    const raw = args.text.trim();
    const norm = fold(raw).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
    const rawNfc = raw.normalize('NFC').toLowerCase();

    // Question 1: Check curated misattributions / distorted paraphrases
    const misattributionMatches = (snapshot.misattributions ?? [])
      .filter((entry) =>
        entry.patterns.some((pat) => {
          const pf = fold(pat).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
          return norm.includes(pf);
        })
      )
      .map((e) => ({
        id: e.id,
        status: e.status,
        actual_origin_en: e.actual_origin_en,
        actual_origin_si: e.actual_origin_si,
        closest_canonical: e.closest_canonical,
      }));

    // Scan canonical concepts in the text
    const detectedConcepts = [];
    for (const c of Object.values(snapshot.ontology.canonical)) {
      const terms = [c.names.en, c.names.si, c.names.pi, ...(c.romanized_aliases ?? [])].filter(
        (s) => s && s.length >= 3
      );
      let matched = false;
      for (const term of terms) {
        const tf = fold(term).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
        if (tf.length >= 4 && new RegExp(`(^|\\s)${tf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(norm)) {
          matched = true;
          break;
        }
        if (/[\u0d80-\u0dff]/.test(term) && rawNfc.includes(term.normalize('NFC').toLowerCase())) {
          matched = true;
          break;
        }
      }
      if (matched) {
        detectedConcepts.push({
          id: c.id,
          urn: `dhamma:concept/${c.id}`,
          names: c.names,
          explorer_url: `https://dhamma-atlas-tipitaka.web.app/?node=${c.id}`,
        });
      }
    }

    // Question 2: Check alleged citation independently if provided
    let citationCheck = null;
    if (args.alleged_citation && String(args.alleged_citation).trim()) {
      const cit = String(args.alleged_citation).trim();
      try {
        const resolved = resolve_urn({ urn: cit });
        citationCheck = { alleged: cit, verified: true, urn: resolved.urn, url: resolved.url };
      } catch {
        const lower = cit.toLowerCase();
        if (snapshot.jataka.stories[lower]) {
          citationCheck = {
            alleged: cit,
            verified: true,
            urn: `dhamma:jataka/${lower}`,
            url: snapshot.jataka.stories[lower].live_url,
          };
        } else if (snapshot.ontology.canonical[lower]) {
          citationCheck = {
            alleged: cit,
            verified: true,
            urn: `dhamma:concept/${lower}`,
            url: `https://dhamma-atlas-tipitaka.web.app/?node=${lower}`,
          };
        } else {
          citationCheck = {
            alleged: cit,
            verified: false,
            note: 'Citation was not resolved in the indexed DhammaAtlas snapshot. Verify directly on Tipitaka.lk or SuttaCentral.',
          };
        }
      }
    }

    const quoteVerdict = misattributionMatches.length
      ? misattributionMatches[0].status
      : 'unverified_against_quote_free_index';

    // Line-by-line passage audit when multiple lines/sentences are supplied
    const sentences = [];
    for (const line of raw.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean)) {
      for (const part of line.split(/(?<=[.!?।])\s+(?=[A-Z“"'\u0D80-\u0DFF])/)) {
        const clean = part.trim();
        if (clean) sentences.push(clean);
      }
    }

    let sentenceAudit = null;
    if (sentences.length > 1) {
      sentenceAudit = sentences.slice(0, 20).map((sent, idx) => {
        const sNorm = fold(sent).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
        const sNfc = sent.normalize('NFC').toLowerCase();
        const sMis = (snapshot.misattributions ?? [])
          .filter((entry) =>
            entry.patterns.some((pat) => {
              const pf = fold(pat).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
              return sNorm.includes(pf);
            })
          )
          .map((e) => ({ id: e.id, status: e.status, closest_ref: e.closest_canonical.ref }));

        const embeddedRefs = [];
        for (const m of sent.matchAll(/\b(?:dn|mn|sn|an|ud|snp|iti|kp|dhp|thag|thig)\s*\d+(?:\.\d+)?\b/gi)) {
          try {
            const res = resolve_urn({ urn: `dhamma:tipitaka/${m[0].replace(/\s+/g, '').toLowerCase()}` });
            embeddedRefs.push({ urn: res.urn, url: res.url });
          } catch {}
        }
        for (const m of sent.matchAll(/\bdhamma:(?:concept|jataka|place|tipitaka)\/[a-z0-9_#.-]+\b/gi)) {
          try {
            const res = resolve_urn({ urn: m[0] });
            embeddedRefs.push({ urn: res.urn, url: res.url });
          } catch {}
        }

        const sConcepts = [];
        for (const c of Object.values(snapshot.ontology.canonical)) {
          const terms = [c.names.en, c.names.si, c.names.pi, ...(c.romanized_aliases ?? [])].filter(
            (s) => s && s.length >= 3
          );
          const hit = terms.some((term) => {
            const tf = fold(term).replace(/[^a-z0-9\u0d80-\u0dff\s]/gi, ' ').replace(/\s+/g, ' ').trim();
            if (tf.length >= 4 && new RegExp(`(^|\\s)${tf.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(sNorm)) {
              return true;
            }
            return /[\u0d80-\u0dff]/.test(term) && sNfc.includes(term.normalize('NFC').toLowerCase());
          });
          if (hit) sConcepts.push(c.id);
        }

        return {
          line: idx + 1,
          text: sent,
          verdict: sMis.length ? sMis[0].status : embeddedRefs.length || sConcepts.length ? 'references_or_concepts_found' : 'unmatched',
          misattributions: sMis,
          embedded_refs: embeddedRefs,
          concept_ids: sConcepts.slice(0, 6),
        };
      });
    }

    return bounded({
      quote_verdict: quoteVerdict,
      misattribution_matches: misattributionMatches,
      detected_canonical_concepts: detectedConcepts.slice(0, 15),
      sentence_audit: sentenceAudit,
      citation_check: citationCheck,
      scope_note:
        'DhammaAtlas public snapshots are quote-free: misattribution checks catch documented viral fake/paraphrased Buddha quotes, while verbatim verification of other passages requires inspecting the pinned primary source at Tipitaka.lk or SuttaCentral.',
    });
  }

  const TOOLS = [
    {
      name: 'corpus_overview',
      description:
        'Return verified coverage counts, SHA-256 snapshot identity, and explicit corpus scope boundaries across Dhamma Ontology, Tipiṭaka Cosmos, and Jātaka Cosmos.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      handler: corpus_overview,
    },
    {
      name: 'search_concepts',
      description:
        'Search canonical Buddhist concepts (and optional contextual phrases) across ASCII IDs, English, Sinhala, Sinhala-script Pāli, and Romanized Pāli, with Tipiṭaka attestation counts.',
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 120 },
          include_contextual: { type: 'boolean', default: false },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        },
        additionalProperties: false,
      },
      handler: search_concepts,
    },
    {
      name: 'get_concept_profile',
      description:
        'Return full trilingual concept metadata, Romanized aliases, and per-collection Tipiṭaka Cosmos verified citation counts and sample receipt IDs.',
      inputSchema: {
        type: 'object',
        required: ['concept_id'],
        properties: {
          concept_id: { type: 'string', minLength: 1, maxLength: 120 },
          include_contextual: { type: 'boolean', default: false },
        },
        additionalProperties: false,
      },
      handler: get_concept_profile,
    },
    {
      name: 'search_jatakas',
      description:
        'Search across all 550 Sinhala Jātaka catalogue slots and 30 verified illustrated stories by number, title, or theme.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', maxLength: 120 },
          theme: { type: 'string', maxLength: 120 },
          verified_only: { type: 'boolean', default: false },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        },
        additionalProperties: false,
      },
      handler: search_jatakas,
    },
    {
      name: 'get_jataka_story',
      description:
        'Return verified Jātaka story metadata, source receipts with SHA-256 pins, commentary character appearances, and caveats (or factual catalogue slot metadata for queued entries).',
      inputSchema: {
        type: 'object',
        required: ['story_id'],
        properties: {
          story_id: { type: 'string', minLength: 1, maxLength: 120 },
        },
        additionalProperties: false,
      },
      handler: get_jataka_story,
    },
    {
      name: 'trace_jataka_character',
      description:
        'Trace traditional commentary character appearances and Saṃsāra Thread stops across the 30 indexed Jātaka stories with paragraph-pinned locators.',
      inputSchema: {
        type: 'object',
        required: ['character'],
        properties: {
          character: { type: 'string', minLength: 1, maxLength: 120 },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 25 },
        },
        additionalProperties: false,
      },
      handler: trace_jataka_character,
    },
    {
      name: 'search_historical_places',
      description:
        'Search the 30-site evidence-tiered Buddhist Historical Atlas gazetteer across Majjhimadesa, Gandhāra, Ancient Sri Lanka, and Southeast Asia by name, locality, region, or archaeological status.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', maxLength: 120 },
          region: { type: 'string', enum: ['majjhimadesa', 'sri_lanka', 'gandhara_northwest', 'southeast_asia'] },
          archaeological_status: {
            type: 'string',
            enum: ['archaeologically_attested', 'traditional_identification', 'debated'],
          },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 30 },
        },
        additionalProperties: false,
      },
      handler: search_historical_places,
    },
    {
      name: 'get_historical_place',
      description:
        'Return the full 3-layer evidence dossier (canonical attestation, commentarial/chronicle tradition, archaeological status, approximate coordinates, and linked explorers) for a pilot site ID.',
      inputSchema: {
        type: 'object',
        required: ['place_id'],
        properties: {
          place_id: { type: 'string', minLength: 1, maxLength: 120 },
        },
        additionalProperties: false,
      },
      handler: get_historical_place,
    },
    {
      name: 'resolve_urn',
      description:
        'Resolve a stable DhammaAtlas URN (dhamma:concept/<id>, dhamma:jataka/<id>, or dhamma:place/<id>) to its verified record and live explorer URL.',
      inputSchema: {
        type: 'object',
        required: ['urn'],
        properties: {
          urn: { type: 'string', minLength: 1, maxLength: 120 },
        },
        additionalProperties: false,
      },
      handler: resolve_urn,
    },
    {
      name: 'cite',
      description:
        'Generate paste-ready scholarly citations (Plain/APA, BibTeX, RIS, CSL-JSON) with licence and URN metadata for any verified DhammaAtlas URN.',
      inputSchema: {
        type: 'object',
        required: ['urn'],
        properties: {
          urn: { type: 'string', minLength: 1, maxLength: 120 },
          format: { type: 'string', enum: ['all', 'plain', 'bibtex', 'ris', 'csl_json'], default: 'all' },
        },
        additionalProperties: false,
      },
      handler: cite,
    },
    {
      name: 'verify_quote',
      description:
        'Check a pasted quote or passage against the curated misattributed/paraphrased Buddha quotes ledger, scan for attested canonical concepts (Pāli/Sinhala/English), and independently verify an optional alleged citation.',
      inputSchema: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string', minLength: 1, maxLength: 2000 },
          alleged_citation: { type: 'string', maxLength: 120 },
        },
        additionalProperties: false,
      },
      handler: verify_quote,
    },
  ];

  const toolMap = new Map(TOOLS.map((t) => [t.name, t]));

  return {
    manifest,
    snapshot,
    listTools() {
      return TOOLS.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      }));
    },
    callTool(name, args = {}) {
      const tool = toolMap.get(name);
      if (!tool) {
        throw new Error(`Unknown tool: ${name}`);
      }
      return tool.handler(args ?? {});
    },
  };
}
