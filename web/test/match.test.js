import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkPoints, radiusOf, buildMatchUrl, parseMatchResponse, MAX_POINTS, MIN_CONFIDENCE } from '../js/match.js';

const pts = (n) => Array.from({ length: n }, (_, i) => ({ lat: 43 + i / 1000, lon: 11 + i / 1000, ts: i * 60000, acc: 8 }));

// --- chunkPoints

test('chunkPoints: meno di 2 punti non produce blocchi', () => {
  assert.deepEqual(chunkPoints([]), []);
  assert.deepEqual(chunkPoints(pts(1)), []);
});
test('chunkPoints: fino a 10 punti un solo blocco (limite del server pubblico)', () => {
  assert.equal(MAX_POINTS, 10);
  assert.deepEqual(chunkPoints(pts(2)).map((c) => c.length), [2]);
  assert.deepEqual(chunkPoints(pts(10)).map((c) => c.length), [10]);
});
test('chunkPoints: blocchi successivi ripartono dall\'ultimo punto del precedente', () => {
  const chunks = chunkPoints(pts(11));
  assert.deepEqual(chunks.map((c) => c.length), [10, 2]);
  assert.equal(chunks[1][0], chunks[0][9]);
  assert.deepEqual(chunkPoints(pts(25)).map((c) => c.length), [10, 10, 7]);
});

// --- radiusOf

test('radiusOf: default 30 m, limitato tra 25 e 40 (il server pubblico rifiuta 45) e arrotondato', () => {
  assert.equal(radiusOf(null), 30);
  assert.equal(radiusOf(undefined), 30);
  assert.equal(radiusOf(3), 25);
  assert.equal(radiusOf(32.4), 32);
  assert.equal(radiusOf(200), 40);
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
  assert.ok(url.includes('radiuses=25;30'), url);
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
  assert.equal(MIN_CONFIDENCE, 0.1);
  const json = { code: 'Ok', matchings: [{ confidence: 0.05, geometry: geom([[1, 2]]) }], tracepoints: [0, 0, 0, 0, 0].map(tp) };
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

// --- createMatcher

import { createMatcher, MIN_INTERVAL_MS } from '../js/match.js';

function clock() {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms) => { t += Math.max(0, ms); } };
}
const okBody = (url) => {
  const n = url.split('/driving/')[1].split('?')[0].split(';').length;
  return { code: 'Ok', matchings: [{ confidence: 0.9, geometry: geom([[11, 43], [11.5, 43.5]]) }], tracepoints: Array.from({ length: n }, () => tp(0)) };
};
function fakeFetch(c, respond = (url) => ({ ok: true, status: 200, body: okBody(url) })) {
  const calls = [];
  const fn = async (url) => {
    calls.push({ url, at: c.now() });
    const r = respond(url, calls.length);
    if (r instanceof Error) throw r;
    return { ok: r.ok, status: r.status, json: async () => (r.body === undefined ? JSON.parse('{') : r.body) };
  };
  return { fn, calls };
}
const mapStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), size: () => m.size };
};
const make = (c, f, storage = mapStorage()) => createMatcher({ baseUrl: 'https://x', fetchFn: f.fn, storage, sleep: c.sleep, now: c.now });

test('matcher: risposta Ok produce tratti agganciati e la seconda volta usa la cache', async () => {
  const c = clock(); const f = fakeFetch(c);
  const m = make(c, f);
  const r1 = await m.matchSegment(pts(5));
  assert.deepEqual(r1, { pieces: [{ kind: 'matched', latlngs: [[43, 11], [43.5, 11.5]] }], failed: false, cancelled: false });
  const r2 = await m.matchSegment(pts(5));
  assert.deepEqual(r2, r1);
  assert.equal(f.calls.length, 1);
});
test('matcher: 25 punti → 3 richieste distanziate di almeno MIN_INTERVAL_MS', async () => {
  const c = clock(); const f = fakeFetch(c);
  const r = await make(c, f).matchSegment(pts(25));
  assert.equal(f.calls.length, 3);
  assert.equal(r.pieces.length, 3);
  for (let i = 1; i < f.calls.length; i++) assert.ok(f.calls[i].at - f.calls[i - 1].at >= MIN_INTERVAL_MS);
});
test('matcher: errore di rete → tratto grezzo, failed, niente cache', async () => {
  const c = clock(); const f = fakeFetch(c, () => new TypeError('Failed to fetch'));
  const storage = mapStorage();
  const m = make(c, f, storage);
  const r = await m.matchSegment(pts(5));
  assert.deepEqual(r, { pieces: [{ kind: 'raw', latlngs: pts(5).map(ll) }], failed: true, cancelled: false });
  assert.equal(storage.size(), 0);
  m.cancelPending(); // nuovo ridisegno: si riprova
  await m.matchSegment(pts(5));
  assert.equal(f.calls.length, 2);
});
test('matcher: HTTP 429 e 503 → failed, niente cache', async () => {
  for (const status of [429, 503]) {
    const c = clock(); const f = fakeFetch(c, () => ({ ok: false, status, body: { message: 'x' } }));
    const storage = mapStorage();
    const r = await make(c, f, storage).matchSegment(pts(3));
    assert.equal(r.failed, true, String(status));
    assert.equal(r.pieces[0].kind, 'raw');
    assert.equal(storage.size(), 0);
  }
});
test('matcher: JSON non leggibile → failed', async () => {
  const c = clock(); const f = fakeFetch(c, () => ({ ok: true, status: 200, body: undefined }));
  const r = await make(c, f).matchSegment(pts(3));
  assert.equal(r.failed, true);
});
test('matcher: HTTP 400 NoMatch → grezzo, non failed, in cache', async () => {
  const c = clock(); const f = fakeFetch(c, () => ({ ok: false, status: 400, body: { code: 'NoMatch' } }));
  const storage = mapStorage();
  const m = make(c, f, storage);
  const r = await m.matchSegment(pts(3));
  assert.deepEqual(r, { pieces: [{ kind: 'raw', latlngs: pts(3).map(ll) }], failed: false, cancelled: false });
  assert.equal(storage.size(), 1);
  await m.matchSegment(pts(3));
  assert.equal(f.calls.length, 1);
});
test('matcher: storage che lancia eccezioni equivale a nessuna cache', async () => {
  const c = clock(); const f = fakeFetch(c);
  const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); } };
  const r = await make(c, f, bad).matchSegment(pts(4));
  assert.equal(r.failed, false);
  assert.equal(r.pieces[0].kind, 'matched');
});
test('matcher: storage null funziona', async () => {
  const c = clock(); const f = fakeFetch(c);
  const r = await make(c, f, null).matchSegment(pts(4));
  assert.equal(r.pieces[0].kind, 'matched');
});
test('matcher: un solo punto non fa richieste', async () => {
  const c = clock(); const f = fakeFetch(c);
  assert.deepEqual(await make(c, f).matchSegment(pts(1)), { pieces: [], failed: false, cancelled: false });
  assert.equal(f.calls.length, 0);
});
test('matcher: cancelPending annulla le richieste in attesa, poi si riparte', async () => {
  const c = clock(); const f = fakeFetch(c);
  const m = make(c, f);
  const a = m.matchSegment(pts(5));
  const b = m.matchSegment(pts(6));
  m.cancelPending();
  assert.deepEqual(await a, { pieces: [], failed: false, cancelled: true });
  assert.deepEqual(await b, { pieces: [], failed: false, cancelled: true });
  const r = await m.matchSegment(pts(7));
  assert.equal(r.cancelled, false);
  assert.equal(r.pieces[0].kind, 'matched');
});

// --- correzioni dalla revisione finale

test('parseMatchResponse: punti scartati (null) dentro lo stesso matching non creano tratti grezzi', () => {
  const P6 = pts(6);
  const json = { code: 'Ok', matchings: [{ confidence: 0.5, geometry: geom([[1, 2], [3, 4]]) }], tracepoints: [0, 0, null, null, 0, 0].map(tp) };
  assert.deepEqual(parseMatchResponse(P6, json), [{ kind: 'matched', latlngs: [[2, 1], [4, 3]] }]);
});

test('matcher: dopo un errore di rete i blocchi successivi falliscono subito senza richieste', async () => {
  const c = clock(); const f = fakeFetch(c, () => new TypeError('Failed to fetch'));
  const m = make(c, f);
  const r1 = await m.matchSegment(pts(25));
  const r2 = await m.matchSegment(pts(5));
  assert.equal(f.calls.length, 1);
  assert.equal(r1.failed, true);
  assert.deepEqual(r1.pieces.map((p) => p.kind), ['raw', 'raw', 'raw']);
  assert.deepEqual(r2, { pieces: [{ kind: 'raw', latlngs: pts(5).map(ll) }], failed: true, cancelled: false });
  m.cancelPending();
  await m.matchSegment(pts(5));
  assert.equal(f.calls.length, 2, 'dopo cancelPending si riprova');
});

test('matcher: dopo un HTTP 503 i blocchi successivi falliscono subito', async () => {
  const c = clock(); const f = fakeFetch(c, () => ({ ok: false, status: 503, body: {} }));
  const r = await make(c, f).matchSegment(pts(25));
  assert.equal(f.calls.length, 1);
  assert.equal(r.failed, true);
});

const hangingFetch = () => {
  const calls = [];
  const fn = (url, opts) => new Promise((_, reject) => {
    calls.push({ url, opts });
    opts?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
  return { fn, calls };
};

test('matcher: richiesta senza risposta scade dopo requestTimeoutMs', async () => {
  const f = hangingFetch();
  const m = createMatcher({ baseUrl: 'https://x', fetchFn: f.fn, requestTimeoutMs: 20 });
  const r = await m.matchSegment(pts(3));
  assert.equal(r.failed, true);
  assert.equal(r.pieces[0].kind, 'raw');
});

test('matcher: cancelPending interrompe la richiesta in corso e la coda riparte subito', async () => {
  const f = hangingFetch();
  let hang = true;
  const fetchFn = (url, opts) => (hang ? f.fn(url, opts) : Promise.resolve({ ok: true, status: 200, json: async () => okBody(url) }));
  const c = clock();
  const m = createMatcher({ baseUrl: 'https://x', fetchFn, sleep: c.sleep, now: c.now, requestTimeoutMs: 60_000 });
  const a = m.matchSegment(pts(3));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(f.calls.length, 1);
  m.cancelPending();
  hang = false;
  assert.equal((await a).cancelled, true);
  assert.equal(f.calls[0].opts.signal.aborted, true);
  const b = await m.matchSegment(pts(4));
  assert.equal(b.pieces[0].kind, 'matched');
});
