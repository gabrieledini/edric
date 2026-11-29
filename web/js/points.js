// Appiattisce i batch Firestore in punti singoli, deduplicati per (deviceId, ts).

/**
 * @param {Array<{id:string, deviceId:string, tripId:string, sentAt:number, receivedAt:number, points:Array}>} batches
 * @returns {Array} punti ordinati per deviceId e ts
 */
export function flattenBatches(batches) {
  const byKey = new Map();
  for (const b of batches) {
    for (const raw of b.points || []) {
      const point = {
        ...raw,
        deviceId: b.deviceId,
        tripId: b.tripId,
        sentAt: b.sentAt,
        receivedAt: b.receivedAt,
      };
      const key = `${b.deviceId}|${raw.ts}`;
      const prev = byKey.get(key);
      if (!prev || point.receivedAt < prev.receivedAt) byKey.set(key, point);
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.deviceId === b.deviceId ? a.ts - b.ts : a.deviceId < b.deviceId ? -1 : 1,
  );
}
