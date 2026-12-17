import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkPoints, radiusOf, buildMatchUrl, parseMatchResponse } from '../js/match.js';

const pts = (n) => Array.from({ length: n }, (_, i) => ({ lat: 43 + i / 1000, lon: 11 + i / 1000, ts: i * 60000, acc: 8 }));

// --- chunkPoints

test('chunkPoints: meno di 2 punti non produce blocchi', () => {
  assert.deepEqual(chunkPoints([]), []);
  assert.deepEqual(chunkPoints(pts(1)), []);
});
test('chunkPoints: fino a 100 punti un solo blocco', () => {
  assert.deepEqual(chunkPoints(pts(2)).map((c) => c.length), [2]);
  assert.deepEqual(chunkPoints(pts(100)).map((c) => c.length), [100]);
});
test('chunkPoints: blocchi successivi ripartono dall\'ultimo punto del precedente', () => {
  const chunks = chunkPoints(pts(101));
  assert.deepEqual(chunks.map((c) => c.length), [100, 2]);
  assert.equal(chunks[1][0], chunks[0][99]);
  assert.deepEqual(chunkPoints(pts(250)).map((c) => c.length), [100, 100, 52]);
});

// --- radiusOf

test('radiusOf: default 25 m, limitato tra 10 e 50 e arrotondato', () => {
  assert.equal(radiusOf(null), 25);
  assert.equal(radiusOf(undefined), 25);
  assert.equal(radiusOf(3), 10);
  assert.equal(radiusOf(17.4), 17);
  assert.equal(radiusOf(200), 50);
});

// --- buildMatchUrl

const identifying = {
  lat: 43.77, lon: 11.25, ts: 1_700_000_000_000, acc: 8,
  deviceId: 'dev-SEGRETO', tripId: 'trip-SEGRETO', label: 'Auto Gabriele', model: 'Pixel',
};
const second = { ...identifying, lat: 43.78, lon: 11.26, ts: 1_700_000_060_000, acc: 30 };

test('buildMatchUrl: coordinate lon,lat, timestamp in secondi, raggi e parametri fissi', () => {
  const url = buildMatchUrl('https://x', [identifying, second]);
  assert.ok(url.startsWith('https://x/match/v1/driving/11.250000,43.770000;11.260000,43.780000?'), url);
  assert.ok(url.includes('timestamps=1700000000;1700000060'), url);
  assert.ok(url.includes('radiuses=10;30'), url);
  for (const p of ['geometries=geojson', 'overview=full', 'gaps=split', 'tidy=true']) assert.ok(url.includes(p), p);
});
test('buildMatchUrl: nessun dato identificativo nella richiesta', () => {
  const url = buildMatchUrl('https://x', [identifying, second]);
  for (const s of ['SEGRETO', 'Gabriele', 'Pixel', 'dev', 'trip']) assert.ok(!url.includes(s), s);
});
test('buildMatchUrl: la barra finale dell\'indirizzo base è ignorata', () => {
  assert.equal(buildMatchUrl('https://x/', [identifying, second]), buildMatchUrl('https://x', [identifying, second]));
});

// --- parseMatchResponse

const P = pts(5);
const ll = (p) => [p.lat, p.lon];
const geom = (coords) => ({ type: 'LineString', coordinates: coords });
const tp = (m) => (m == null ? null : { matchings_index: m, waypoint_index: 0, location: [0, 0] });

test('parseMatchResponse: tutto agganciato a un solo matching', () => {
  const json = { code: 'Ok', matchings: [{ confidence: 0.9, geometry: geom([[11, 43], [11.1, 43.1]]) }], tracepoints: [0, 0, 0, 0, 0].map(tp) };
  assert.deepEqual(parseMatchResponse(P, json), [{ kind: 'matched', latlngs: [[43, 11], [43.1, 11.1]] }]);
});
test('parseMatchResponse: punto non agganciato tra due matching diventa tratto grezzo', () => {
  const json = {
    code: 'Ok',
    matchings: [{ confidence: 0.9, geometry: geom([[1, 2]]) }, { confidence: 0.8, geometry: geom([[3, 4]]) }],
    tracepoints: [0, 0, null, 1, 1].map(tp),
  };
  assert.deepEqual(parseMatchResponse(P, json), [
    { kind: 'matched', latlngs: [[2, 1]] },
    { kind: 'raw', latlngs: [ll(P[1]), ll(P[2]), ll(P[3])] },
    { kind: 'matched', latlngs: [[4, 3]] },
  ]);
});
test('parseMatchResponse: matching poco affidabile diventa grezzo', () => {
  const json = { code: 'Ok', matchings: [{ confidence: 0.1, geometry: geom([[1, 2]]) }], tracepoints: [0, 0, 0, 0, 0].map(tp) };
  assert.deepEqual(parseMatchResponse(P, json), [{ kind: 'raw', latlngs: P.map(ll) }]);
});
test('parseMatchResponse: errore o risposta non valida diventa un solo tratto grezzo', () => {
  for (const json of [{ code: 'NoMatch' }, null, {}]) {
    assert.deepEqual(parseMatchResponse(P, json), [{ kind: 'raw', latlngs: P.map(ll) }]);
  }
});
test('parseMatchResponse: primo punto non agganciato', () => {
  const json = { code: 'Ok', matchings: [{ confidence: 0.9, geometry: geom([[1, 2]]) }], tracepoints: [null, 0, 0, 0, 0].map(tp) };
  assert.deepEqual(parseMatchResponse(P, json), [
    { kind: 'raw', latlngs: [ll(P[0]), ll(P[1])] },
    { kind: 'matched', latlngs: [[2, 1]] },
  ]);
});
