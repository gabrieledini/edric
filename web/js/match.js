// Aggancio delle tracce alla rete stradale con il servizio `match` di OSRM.
// Nessun accesso a fetch, localStorage o DOM al caricamento: tutto è iniettato.
// Alle richieste vanno solo coordinate, timestamp e raggi: mai identificativi.

export const MAX_POINTS = 100;
export const MIN_CONFIDENCE = 0.2;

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
  return Math.round(Math.min(50, Math.max(10, acc ?? 25)));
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
