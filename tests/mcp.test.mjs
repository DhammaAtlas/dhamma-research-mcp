import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createResearchEngine, loadVerifiedSnapshot } from '../src/engine.mjs';
import { createHttpServer } from '../src/http-server.mjs';
import worker from '../src/worker.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('v0.3 snapshot manifest SHA-256 verifies all 4 pillars + quote verifier and strictly excludes private archive data', () => {
  const { manifest, snapshot } = loadVerifiedSnapshot();
  assert.equal(manifest.package_version, '0.5.0');
  assert.match(manifest.snapshot.sha256, /^[0-9a-f]{64}$/);
  assert.equal(snapshot.corpora.ontology.canonical_count, 214);
  assert.equal(snapshot.corpora.ontology.contextual_count, 82);
  assert.equal(snapshot.corpora.jataka.catalogue_titles, 550);
  assert.equal(snapshot.corpora.jataka.verified_stories, 30);
  assert.equal(snapshot.corpora.jataka.samsara_stops, 48);
  assert.equal(snapshot.corpora.historical_atlas.total_places, 30);
  assert.equal(snapshot.corpora.historical_atlas.total_route_stops, 9);
  assert.ok(snapshot.corpora.quote_verifier.misattributions_count >= 40);

  const rawText = fs.readFileSync(path.join(ROOT, 'data/snapshot.json'), 'utf8');
  assert.doesNotMatch(rawText, /raw-sermons|cd_track|Waha\x72aka-study/i);
});

test('all 8 read-only tools return grounded, bounded results with explicit scope notes', () => {
  const engine = createResearchEngine();

  const overview = engine.callTool('corpus_overview');
  assert.equal(overview.corpora.tipitaka.canonical_books, 13);
  assert.equal(overview.corpora.historical_atlas.total_places, 30);
  assert.ok(overview.scope_boundary.includes('strictly excluded'));

  const nirvanaHits = engine.callTool('search_concepts', { query: 'nirvana' });
  assert.equal(nirvanaHits.results[0].id, 'nibbana');

  const tanhaHits = engine.callTool('search_concepts', { query: 'තණ්හා' });
  assert.equal(tanhaHits.results[0].id, 'tanha');
  assert.ok(tanhaHits.results[0].tipitaka_verified_edges > 100);

  const profile = engine.callTool('get_concept_profile', { concept_id: 'nibbana' });
  assert.equal(profile.concept.names.en, 'Nibbāna');
  assert.ok(profile.tipitaka_coverage.collection_count > 10);

  const jatHits = engine.callTool('search_jatakas', { query: 'ja28' });
  assert.equal(jatHits.results[0].verified_story_id, 'ja28');

  const ja1 = engine.callTool('get_jataka_story', { story_id: 'ja1' });
  assert.equal(ja1.status, 'verified_identity');
  assert.ok(ja1.story.sources.length >= 2);

  const queued = engine.callTool('get_jataka_story', { story_id: '500' });
  assert.equal(queued.status, 'queued_catalogue_slot');
  assert.match(queued.scope_note, /not yet one of the 30 verified stories/);

  const trace = engine.callTool('trace_jataka_character', { character: 'Bodhisatta', limit: 5 });
  assert.equal(trace.samsara_threads[0].thread_id, 'bodhisatta');
  assert.equal(trace.samsara_threads[0].stops.length, 5);
  assert.match(trace.scope_note, /never independently established historical identity/);

  const lankaPlaces = engine.callTool('search_historical_places', { region: 'sri_lanka' });
  assert.equal(lankaPlaces.total_matches, 8);
  assert.ok(lankaPlaces.results.every((p) => p.canonical_status === 'not_in_early_canon'));

  const kapila = engine.callTool('get_historical_place', { place_id: 'kapilavatthu' });
  assert.equal(kapila.place.archaeological_horizon.status, 'debated');
  assert.equal(kapila.place.canonical_attestation.status, 'attested_in_canon');

  const patali = engine.callTool('get_historical_place', { place_id: 'pataliputta' });
  assert.equal(patali.transmission_milestone.step, 3);

  const seaPlaces = engine.callTool('search_historical_places', { region: 'southeast_asia' });
  assert.equal(seaPlaces.total_matches, 6);
  const yangon = engine.callTool('get_historical_place', { place_id: 'yangon' });
  assert.equal(yangon.transmission_milestone.step, 9);

  const urnRes = engine.callTool('resolve_urn', { urn: 'dhamma:place/uruvela' });
  assert.equal(urnRes.kind, 'place');
  assert.equal(urnRes.url, 'https://dhamma-atlas-historical.web.app/?place=uruvela');

  const suttaUrn = engine.callTool('resolve_urn', { urn: 'dhamma:tipitaka/an3.65' });
  assert.equal(suttaUrn.kind, 'tipitaka');
  assert.equal(suttaUrn.url, 'https://suttacentral.net/an3.65');

  const cited = engine.callTool('cite', { urn: 'dhamma:jataka/ja28', format: 'all' });
  assert.match(cited.citations.bibtex, /@misc\{dhammaatlas_jataka_ja28/);
  assert.match(cited.citations.ris, /TY  - ELEC/);
  assert.equal(cited.citations.csl_json.id, 'dhammaatlas_jataka_ja28');

  const vq = engine.callTool('verify_quote', {
    text: 'Holding on to anger is like drinking poison and expecting the other person to die.',
    alleged_citation: 'dhamma:concept/kodha',
  });
  assert.equal(vq.quote_verdict, 'fake_unattested');
  assert.equal(vq.citation_check.verified, true);
  assert.ok(vq.detected_canonical_concepts.some((c) => c.id === 'kodha'));

  const multi = engine.callTool('verify_quote', {
    text: 'Holding on to anger is like drinking poison and expecting the other person to die. In AN 3.65 the Buddha teaches testing wholesome conduct. සිදුවන සෑම දෙයක්ම පෙර කර්මය නිසාම සිදු වේ.',
  });
  assert.equal(multi.sentence_audit.length, 3);
  assert.equal(multi.sentence_audit[0].verdict, 'fake_unattested');
  assert.equal(multi.sentence_audit[1].embedded_refs[0].urn, 'dhamma:tipitaka/an3.65');
  assert.equal(multi.sentence_audit[2].verdict, 'fake_unattested');
});

test('empty concept search discloses indexed coverage rather than implying doctrinal absence', () => {
  const engine = createResearchEngine();
  const empty = engine.callTool('search_concepts', { query: 'zzzznonexistentterm' });
  assert.equal(empty.total_matches, 0);
  assert.match(empty.scope_note, /does not imply absence/);
});

test('end-to-end stdio JSON-RPC MCP server handles initialize, tools/list (8 tools), and tools/call', async () => {
  const serverPath = path.join(ROOT, 'src/server.mjs');
  const child = spawn(process.execPath, [serverPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const done = new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) responses.push(JSON.parse(line));
        if (responses.length >= 3) {
          child.stdin.end();
          resolve();
        }
      }
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (responses.length < 3) {
        reject(new Error(`Server exited early (code=${code}): ${stderr}`));
      }
    });
  });

  const reqs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', clientInfo: { name: 'test', version: '1.0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'corpus_overview', arguments: {} } },
  ];
  for (const r of reqs) {
    child.stdin.write(JSON.stringify(r) + '\n');
  }

  await done;

  assert.equal(responses[0].result.serverInfo.version, '0.5.0');
  assert.equal(responses[1].result.tools.length, 11);
  for (const tool of responses[1].result.tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
  }

  const payload = JSON.parse(responses[2].result.content[0].text);
  assert.equal(payload.corpora.historical_atlas.total_places, 30);
});

test('end-to-end Streamable HTTP MCP server handles healthz, POST /mcp, notifications (202), and rejects GET /mcp (405)', async () => {
  const server = createHttpServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.tool_count, 11);

    const getMcp = await fetch(`${base}/mcp`);
    assert.equal(getMcp.status, 405);

    const notif = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    assert.equal(notif.status, 202);

    const callRes = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: { name: 'get_historical_place', arguments: { place_id: 'uruvela' } },
      }),
    });
    assert.equal(callRes.status, 200);
    const rpc = await callRes.json();
    assert.equal(rpc.id, 7);
    const placeData = JSON.parse(rpc.result.content[0].text);
    assert.equal(placeData.place.id, 'uruvela');
    assert.equal(placeData.place.canonical_attestation.references[0].ref, 'ud1.1#s02');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Cloudflare Worker Web Fetch adapter serves /healthz and POST /api/mcp cleanly', async () => {
  const hRes = await worker.fetch(new Request('https://mcp.example.com/healthz'));
  assert.equal(hRes.status, 200);
  const hJson = await hRes.json();
  assert.equal(hJson.ok, true);
  assert.equal(hJson.runtime, 'cloudflare-worker');
  assert.equal(hJson.tool_count, 11);

  const callRes = await worker.fetch(
    new Request('https://mcp.example.com/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'cite', arguments: { urn: 'dhamma:concept/nibbana', format: 'bibtex' } },
      }),
    })
  );
  assert.equal(callRes.status, 200);
  const rpc = await callRes.json();
  assert.equal(rpc.id, 99);
  const cited = JSON.parse(rpc.result.content[0].text);
  assert.match(cited.citations.bibtex, /@misc\{dhammaatlas_concept_nibbana/);
});
