// Divide la traccia di un dispositivo in segmenti su pause lunghe o cambio di viaggio.

/**
 * @param {Array<{ts:number, tripId:string}>} points punti di un solo dispositivo, ordinati per ts
 * @param {number} gapMs pausa oltre la quale si apre un nuovo segmento
 * @returns {Array<Array>} segmenti
 */
export function segmentTrack(points, gapMs) {
  const segments = [];
  let current = null;
  let prev = null;
  for (const p of points) {
    if (!current || p.ts - prev.ts > gapMs || p.tripId !== prev.tripId) {
      current = [];
      segments.push(current);
    }
    current.push(p);
    prev = p;
  }
  return segments;
}
