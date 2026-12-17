// Aggancio delle tracce alla rete stradale con il servizio `match` di OSRM.
// Nessun accesso a fetch, localStorage o DOM al caricamento: tutto è iniettato.
// Alle richieste vanno solo coordinate, timestamp e raggi: mai identificativi.

// Il server pubblico router.project-osrm.org accetta al massimo 10 punti per richiesta e raggi sotto i 45 m
// (verificato il 2026-12-17). Con un server proprio si possono alzare.
export const MAX_POINTS = 10;
// Con un punto al minuto la confidence di OSRM è bassa anche su aggancio corretto (0,2–0,6 in città).
export const MIN_CONFIDENCE = 0.1;

/** Blocchi di ≤ MAX_POINTS punti; ogni blocco dopo il primo riparte dall'ultimo punto del precedente. */
export function chunkPoints(points) {
  if (points.length < 2) return [];
  const chunks = [];
  for (let start = 0; start < points.length - 1; start += MAX_POINTS - 1) {
    chunks.push(points.slice(start, start + MAX_POINTS));
  }
  return chunks;
}

/** Raggio di ricerca (m) attorno al fix, dall'accuratezza dichiarata. */
export function radiusOf(acc) {
  return Math.round(Math.min(40, Math.max(25, acc ?? 30)));
}

export function buildMatchUrl(baseUrl, chunk) {
  const base = baseUrl.replace(/\/+$/, '');
  const coords = chunk.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const timestamps = chunk.map((p) => Math.round(p.ts / 1000)).join(';');
  const radiuses = chunk.map((p) => radiusOf(p.acc)).join(';');
  return `${base}/match/v1/driving/${coords}?timestamps=${timestamps}&radiuses=${radiuses}`
    + '&geometries=geojson&overview=full&gaps=split&tidy=true';
}

/**
 * @typedef {{ kind: 'matched'|'raw', latlngs: Array<[number, number]> }} Piece
 * @returns {Piece[]} pezzi nell'ordine del primo punto che toccano
 */
export function parseMatchResponse(chunk, json) {
  const ll = (p) => [p.lat, p.lon];
  const matchings = json?.matchings;
  const tracepoints = json?.tracepoints;
  if (json?.code !== 'Ok' || !Array.isArray(matchings) || !Array.isArray(tracepoints)) {
    return [{ kind: 'raw', latlngs: chunk.map(ll) }];
  }
  const label = chunk.map((_, i) => {
    const t = tracepoints[i];
    const m = t ? matchings[t.matchings_index] : null;
    return m && m.confidence >= MIN_CONFIDENCE ? t.matchings_index : null;
  });
  // Con tidy=true OSRM scarta i punti ravvicinati (soste, semafori) dentro un matching:
  // se prima e dopo c'è lo stesso matching, quel tratto è già nella sua geometria.
  for (let i = 0; i < label.length; i++) {
    if (label[i] != null) continue;
    let j = i;
    while (j < label.length && label[j] == null) j++;
    if (i > 0 && j < label.length && label[i - 1] === label[j]) label.fill(label[j], i, j);
    i = j;
  }

  const pieces = [];
  const emitted = new Set();
  let raw = null;
  for (let i = 0; i < chunk.length; i++) {
    if (label[i] != null && !emitted.has(label[i])) {
      if (raw) { pieces.push(raw); raw = null; }
      emitted.add(label[i]);
      const coords = matchings[label[i]].geometry?.coordinates || [];
      pieces.push({ kind: 'matched', latlngs: coords.map(([lon, lat]) => [lat, lon]) });
    }
    if (i === chunk.length - 1) break;
    const covered = label[i] != null && label[i] === label[i + 1];
    if (covered) {
      if (raw) { pieces.push(raw); raw = null; }
    } else {
      if (!raw) raw = { kind: 'raw', latlngs: [ll(chunk[i])] };
      raw.latlngs.push(ll(chunk[i + 1]));
    }
  }
  if (raw) pieces.push(raw);
  return pieces;
}

export const MIN_INTERVAL_MS = 1100;
export const REQUEST_TIMEOUT_MS = 10000;

// Hash a 53 bit (cyrb53) per le chiavi di cache.
function hash53(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Coda sequenziale verso OSRM, con cache e annullamento.
 * Dopo un errore di rete/server, il resto della generazione fallisce subito senza richieste
 * (si riprova alla prossima cancelPending, cioè al prossimo ridisegno).
 * @returns {{ matchSegment(points: Array): Promise<{pieces: Piece[], failed: boolean, cancelled: boolean}>, cancelPending(): void }}
 */
export function createMatcher({ baseUrl, fetchFn, storage = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, requestTimeoutMs = REQUEST_TIMEOUT_MS }) {
  let generation = 0;
  let downGeneration = -1;
  let inFlight = null;
  let tail = Promise.resolve();
  let lastFetchAt = -Infinity;
  const pending = new Set();
  const CANCELLED = { pieces: [], failed: false, cancelled: true };

  const cacheGet = (key) => {
    try {
      const v = storage?.getItem(key);
      return v ? JSON.parse(v) : null;
    } catch { return null; }
  };
  const cacheSet = (key, pieces) => {
    try { storage?.setItem(key, JSON.stringify(pieces)); } catch { /* cache facoltativa */ }
  };

  // Restituisce { pieces, failed } oppure null se annullato durante l'attesa.
  async function matchChunk(chunk, gen) {
    const url = buildMatchUrl(baseUrl, chunk);
    const key = `edric-match:v2:${hash53(url)}`;
    const cached = cacheGet(key);
    if (cached) return { pieces: cached, failed: false };
    const raw = () => ({ pieces: parseMatchResponse(chunk, null), failed: true });
    if (downGeneration === gen) return raw();
    const wait = lastFetchAt + MIN_INTERVAL_MS - now();
    if (wait > 0) await sleep(wait);
    if (gen !== generation) return null;
    lastFetchAt = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
    inFlight = controller;
    try {
      const res = await fetchFn(url, { signal: controller.signal });
      if (!res.ok && res.status !== 400) throw new Error(`HTTP ${res.status}`);
      const pieces = parseMatchResponse(chunk, await res.json());
      cacheSet(key, pieces);
      return { pieces, failed: false };
    } catch {
      if (gen === generation) downGeneration = gen;
      return raw();
    } finally {
      clearTimeout(timer);
      if (inFlight === controller) inFlight = null;
    }
  }

  function matchSegment(points) {
    const chunks = chunkPoints(points);
    if (!chunks.length) return Promise.resolve({ pieces: [], failed: false, cancelled: false });
    const gen = generation;
    return new Promise((resolve) => {
      pending.add(resolve);
      tail = tail.then(async () => {
        const pieces = [];
        let failed = false;
        for (const chunk of chunks) {
          if (gen !== generation) return;
          const r = await matchChunk(chunk, gen);
          if (!r || gen !== generation) return;
          pieces.push(...r.pieces);
          failed ||= r.failed;
        }
        pending.delete(resolve);
        resolve({ pieces, failed, cancelled: false });
      });
    });
  }

  function cancelPending() {
    generation++;
    inFlight?.abort();
    inFlight = null;
    for (const resolve of pending) resolve(CANCELLED);
    pending.clear();
  }

  return { matchSegment, cancelPending };
}
