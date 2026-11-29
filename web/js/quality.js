// Metriche di qualità della raccolta per dispositivo × giorno.
// Regole: buco > 3 min, movimento > 2 m/s, viaggi non chiusi chiusi all'ultimo punto + 5 min (max 20:00).
import { romeDayKey, romeTimeAt } from './time.js';

export const GAP_MS = 180000;
export const MOVING_MPS = 2;
export const GRACE_MS = 300000;

const MIN = 60000;

const round1 = (x) => Math.round(x * 10) / 10;
const pct = (num, den) => (den > 0 ? round1(Math.min(100, (num / den) * 100)) : null);
const avg = (xs) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const max = (xs) => (xs.length ? Math.round(Math.max(...xs)) : null);

/** Distanza in metri tra due {lat, lon}. */
export function haversineM(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Fine effettiva di un viaggio, anche se non è mai stato chiuso. */
export function tripEnd(trip, tripPoints, nowMs) {
  if (trip.stoppedAt != null) return trip.stoppedAt;
  const day = romeDayKey(trip.startedAt);
  const close = romeTimeAt(day, '20:00');
  if (day === romeDayKey(nowMs)) return Math.min(nowMs, close);
  if (!tripPoints.length) return Math.min(trip.startedAt + GRACE_MS, close);
  const last = Math.max(...tripPoints.map((p) => p.ts));
  return Math.min(last + GRACE_MS, close);
}

function groupBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const k = keyFn(it);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(it);
  }
  return m;
}

/** Metriche di un singolo viaggio. */
function tripMetrics(trip, allTripPoints, nowMs) {
  const end = tripEnd(trip, allTripPoints, nowMs);
  const pts = allTripPoints.filter((p) => p.ts >= trip.startedAt && p.ts <= end).sort((a, b) => a.ts - b.ts);

  const expected = Math.max(0, Math.floor((end - trip.startedAt) / MIN));

  let gapCount = 0;
  let gapMs = 0;
  const marks = [trip.startedAt, ...pts.map((p) => p.ts), end];
  for (let i = 1; i < marks.length; i++) {
    const d = marks[i] - marks[i - 1];
    if (d > GAP_MS) {
      gapCount++;
      gapMs += d;
    }
  }

  let movingExpected = 0;
  let movingReceived = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dt = b.ts - a.ts;
    if (dt <= 0) continue;
    const implied = haversineM(a, b) / (dt / 1000);
    const reported = Math.max(a.speed ?? 0, b.speed ?? 0);
    if (implied > MOVING_MPS || reported > MOVING_MPS) {
      movingExpected += Math.round(dt / MIN);
      movingReceived += 1;
    }
  }

  return { end, expected, received: pts.length, gapCount, gapMs, movingExpected, movingReceived, points: pts };
}

/**
 * @returns {Array<object>} una riga per (dispositivo, giorno) con almeno un viaggio,
 *   ordinate per giorno e poi per label.
 */
export function computeQuality({ devices = [], trips = [], points = [], events = [], heartbeats = [], nowMs }) {
  const deviceById = new Map(devices.map((d) => [d.id, d]));
  const pointsByTrip = groupBy(points, (p) => p.tripId);

  // Viaggi noti + viaggi orfani ricostruiti dai punti.
  const allTrips = [...trips];
  const known = new Set(trips.map((t) => t.id));
  for (const [tripId, pts] of pointsByTrip) {
    if (known.has(tripId)) continue;
    const first = pts.reduce((a, b) => (a.ts <= b.ts ? a : b));
    allTrips.push({ id: tripId, deviceId: first.deviceId, label: null, startedAt: first.ts, stoppedAt: null });
  }

  const rowsByKey = new Map();
  for (const trip of allTrips) {
    const day = romeDayKey(trip.startedAt);
    const key = `${trip.deviceId}|${day}`;
    if (!rowsByKey.has(key)) rowsByKey.set(key, { deviceId: trip.deviceId, day, trips: [] });
    rowsByKey.get(key).trips.push(trip);
  }

  const eventsByKey = groupBy(events, (e) => `${e.deviceId}|${romeDayKey(e.ts)}`);
  const hbByKey = groupBy(heartbeats, (h) => `${h.deviceId}|${romeDayKey(h.ts)}`);

  const rows = [];
  for (const [key, { deviceId, day, trips: dayTrips }] of rowsByKey) {
    const dev = deviceById.get(deviceId);
    const label = dev?.label || dayTrips.find((t) => t.label)?.label || deviceId;

    let expected = 0, received = 0, gapCount = 0, gapMs = 0, movingExpected = 0, movingReceived = 0;
    const dayPoints = [];
    const intervals = [];
    for (const t of dayTrips) {
      const m = tripMetrics(t, pointsByTrip.get(t.id) || [], nowMs);
      expected += m.expected;
      received += m.received;
      gapCount += m.gapCount;
      gapMs += m.gapMs;
      movingExpected += m.movingExpected;
      movingReceived += m.movingReceived;
      dayPoints.push(...m.points);
      intervals.push([t.startedAt, m.end]);
    }

    const fixLat = dayPoints.filter((p) => p.receivedAt != null).map((p) => (p.receivedAt - p.ts) / 1000);
    const batches = new Map();
    for (const p of dayPoints) {
      if (p.receivedAt != null && p.sentAt != null) batches.set(`${p.sentAt}|${p.receivedAt}`, (p.receivedAt - p.sentAt) / 1000);
    }
    const netLat = [...batches.values()];
    const accs = dayPoints.filter((p) => p.acc != null).map((p) => p.acc);

    // Un'uscita del processo conta come kill solo se avviene durante un viaggio.
    const dayEvents = eventsByKey.get(key) || [];
    const inTrip = (ts) => intervals.some(([a, b]) => ts >= a && ts <= b);
    const kills = dayEvents.filter((e) => e.type === 'process_exit' && inTrip(e.ts));
    const restarts = dayEvents.filter((e) => e.type === 'service_restart').length;
    const reasons = [...new Set(kills.map((e) => e.reason).filter(Boolean))];

    const hbs = (hbByKey.get(key) || []).slice().sort((a, b) => a.ts - b.ts);
    const firstHb = hbs[0];
    const lastHb = hbs.at(-1);

    rows.push({
      deviceId,
      label,
      device: dev ? [dev.manufacturer, dev.model].filter(Boolean).join(' ') : '',
      day,
      trips: dayTrips.length,
      expected,
      received,
      completenessPct: pct(received, expected),
      movingExpected,
      movingReceived,
      movingCompletenessPct: pct(movingReceived, movingExpected),
      gapCount,
      gapTotalMin: round1(gapMs / MIN),
      latencyFixAvgS: avg(fixLat),
      latencyFixMaxS: max(fixLat),
      latencyNetAvgS: avg(netLat),
      latencyNetMaxS: max(netLat),
      accAvgM: avg(accs),
      kills: kills.length,
      killReasons: reasons.join(', '),
      restarts,
      batteryStart: firstHb?.battery ?? null,
      batteryEnd: lastHb?.battery ?? null,
      lastPermission: lastHb?.locationPermission ?? null,
      lastBatteryOptIgnored: lastHb?.batteryOptimizationIgnored ?? null,
    });
  }

  return rows.sort((a, b) => (a.day === b.day ? a.label.localeCompare(b.label) : a.day < b.day ? -1 : 1));
}
