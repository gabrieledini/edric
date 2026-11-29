import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeQuality, tripEnd, haversineM, GAP_MS, MOVING_MPS, GRACE_MS } from '../js/quality.js';
import { romeTimeAt } from '../js/time.js';

const MIN = 60000;
const MON = '2026-11-30';
const TUE = '2026-12-01';
const T = romeTimeAt(MON, '08:00');
const LATER = romeTimeAt('2026-12-10', '12:00');

/** Punti già appiattiti (come da flattenBatches). */
function mkPoints(deviceId, tripId, startMs, n, opts = {}) {
  const { stepMs = MIN, speed = 10, dLat = 0.001, lat0 = 43.77, skip = [], acc = 5 } = opts;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue;
    const ts = startMs + i * stepMs;
    out.push({
      deviceId, tripId, ts, lat: lat0 + i * dLat, lon: 11.25, acc, speed, bearing: 0, alt: 50,
      sentAt: ts + 1000, receivedAt: ts + 2000,
    });
  }
  return out;
}
const device = (id, label, manufacturer = 'Samsung', model = 'SM-A1') =>
  ({ id, label, manufacturer, model, androidVersion: '14', appVersion: '0.1.0' });
const trip = (id, deviceId, startedAt, stoppedAt, label = 'Auto A') => ({ id, deviceId, label, startedAt, stoppedAt });
const base = { devices: [device('d1', 'Auto A')], events: [], heartbeats: [], nowMs: LATER };

test('costanti', () => {
  assert.equal(GAP_MS, 180000);
  assert.equal(MOVING_MPS, 2);
  assert.equal(GRACE_MS, 300000);
});

test('viaggio completo di 30 minuti', () => {
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + 30 * MIN)], points: mkPoints('d1', 't1', T + MIN, 30) });
  assert.equal(r.day, MON);
  assert.equal(r.label, 'Auto A');
  assert.equal(r.device, 'Samsung SM-A1');
  assert.equal(r.trips, 1);
  assert.equal(r.expected, 30);
  assert.equal(r.received, 30);
  assert.equal(r.completenessPct, 100);
  assert.equal(r.gapCount, 0);
  assert.equal(r.gapTotalMin, 0);
});

test('punti mancanti dal 10° al 14° = un buco di 6 minuti', () => {
  const [r] = computeQuality({
    ...base, trips: [trip('t1', 'd1', T, T + 30 * MIN)],
    points: mkPoints('d1', 't1', T + MIN, 30, { skip: [9, 10, 11, 12, 13] }),
  });
  assert.equal(r.received, 25);
  assert.equal(r.completenessPct, 83.3);
  assert.equal(r.gapCount, 1);
  assert.equal(r.gapTotalMin, 6);
});

test('buco a inizio e a fine viaggio', () => {
  const [r] = computeQuality({
    ...base, trips: [trip('t1', 'd1', T, T + 20 * MIN)],
    points: mkPoints('d1', 't1', T + 5 * MIN, 10),
  });
  // T → T+5 (5 min) e T+14 → T+20 (6 min)
  assert.equal(r.gapCount, 2);
  assert.equal(r.gapTotalMin, 11);
});

test('punti fuori dall\'intervallo del viaggio non contano', () => {
  const [r] = computeQuality({
    ...base, trips: [trip('t1', 'd1', T, T + 5 * MIN)],
    points: mkPoints('d1', 't1', T + MIN, 8),
  });
  assert.equal(r.expected, 5);
  assert.equal(r.received, 5);
});

test('completezza in movimento: fermo poi in marcia', () => {
  const still = mkPoints('d1', 't1', T + MIN, 10, { speed: 0, dLat: 0 });
  const moving = mkPoints('d1', 't1', T + 11 * MIN, 10, { speed: 10, dLat: 0.001 });
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + 20 * MIN)], points: [...still, ...moving] });
  assert.equal(r.movingExpected, 10);
  assert.equal(r.movingReceived, 10);
  assert.equal(r.movingCompletenessPct, 100);
});

test('buco durante il movimento dedotto dalla distanza', () => {
  const pts = [
    ...mkPoints('d1', 't1', T + MIN, 1, { speed: 0 }),
    ...mkPoints('d1', 't1', T + 11 * MIN, 1, { speed: 0, lat0: 43.77 + 9000 / 111195 }),
  ];
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + 11 * MIN)], points: pts });
  assert.equal(r.movingExpected, 10);
  assert.equal(r.movingReceived, 1);
  assert.equal(r.movingCompletenessPct, 10);
});

test('tutto fermo: percentuale in movimento nulla', () => {
  const [r] = computeQuality({
    ...base, trips: [trip('t1', 'd1', T, T + 5 * MIN)],
    points: mkPoints('d1', 't1', T + MIN, 5, { speed: 0, dLat: 0 }),
  });
  assert.equal(r.movingExpected, 0);
  assert.equal(r.movingCompletenessPct, null);
});

test('tripEnd', () => {
  const day = (h) => romeTimeAt(MON, h);
  const pts = (h) => [{ ts: day(h) }];
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), day('09:00')), pts('08:30'), LATER), day('09:00'));
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), null), pts('18:00'), LATER), day('18:05'));
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), null), pts('19:58'), LATER), day('20:00'));
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), null), pts('09:00'), day('10:00')), day('10:00'));
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), null), pts('19:00'), day('21:00')), day('20:00'));
  assert.equal(tripEnd(trip('a', 'd1', day('08:00'), null), [], LATER), day('08:05'));
  assert.equal(tripEnd(trip('a', 'd1', day('19:58'), null), [], LATER), day('20:00'));
});

test('viaggio non chiuso di un giorno passato finisce all\'ultimo punto + 5 min', () => {
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, null)], points: mkPoints('d1', 't1', T + MIN, 10) });
  assert.equal(r.expected, 15);
  assert.equal(r.received, 10);
  assert.equal(r.gapCount, 1);
});

test('punti con tripId senza documento viaggio: viaggio orfano', () => {
  const rows = computeQuality({ ...base, trips: [], points: mkPoints('d1', 'x', T, 5) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].trips, 1);
  assert.equal(rows[0].label, 'Auto A');
  assert.equal(rows[0].received, 5);
});

test('orfano di dispositivo sconosciuto usa deviceId come label', () => {
  const rows = computeQuality({ ...base, devices: [], trips: [], points: mkPoints('zz', 'x', T, 3) });
  assert.equal(rows[0].label, 'zz');
  assert.equal(rows[0].device, '');
});

test('latenze: con e senza attesa del batch', () => {
  const p = { deviceId: 'd1', tripId: 't1', ts: T, lat: 43.77, lon: 11.25, acc: 4, speed: 0, sentAt: T + 240000, receivedAt: T + 250000 };
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + MIN)], points: [p] });
  assert.equal(r.latencyFixAvgS, 250);
  assert.equal(r.latencyFixMaxS, 250);
  assert.equal(r.latencyNetAvgS, 10);
  assert.equal(r.latencyNetMaxS, 10);
  assert.equal(r.accAvgM, 4);
});

test('latenza di rete calcolata una volta per batch', () => {
  const pts = [0, 1, 2].map((i) => ({ deviceId: 'd1', tripId: 't1', ts: T + i * MIN, lat: 43.77, lon: 11.25, acc: 5, speed: 0, sentAt: T + 3 * MIN, receivedAt: T + 3 * MIN + 4000 }));
  pts.push({ ...pts[0], ts: T + 3 * MIN, sentAt: T + 4 * MIN, receivedAt: T + 4 * MIN + 10000 });
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + 4 * MIN)], points: pts });
  assert.equal(r.latencyNetAvgS, 7);
  assert.equal(r.latencyNetMaxS, 10);
});

test('kill contati per giorno con i motivi', () => {
  const events = [
    { deviceId: 'd1', ts: T + MIN, type: 'process_exit', reason: 'LOW_MEMORY' },
    { deviceId: 'd1', ts: T + 2 * MIN, type: 'process_exit', reason: 'LOW_MEMORY' },
    { deviceId: 'd1', ts: T + 3 * MIN, type: 'app_start' },
    { deviceId: 'd1', ts: romeTimeAt(TUE, '08:00'), type: 'process_exit', reason: 'OTHER' },
  ];
  const [r] = computeQuality({ ...base, events, trips: [trip('t1', 'd1', T, T + 5 * MIN)], points: mkPoints('d1', 't1', T + MIN, 5) });
  assert.equal(r.kills, 2);
  assert.equal(r.killReasons, 'LOW_MEMORY');
});

test('heartbeat: batteria iniziale e finale, ultimo stato permessi', () => {
  const heartbeats = [
    { deviceId: 'd1', ts: T + 15 * MIN, battery: 80, locationPermission: 'background', batteryOptimizationIgnored: true },
    { deviceId: 'd1', ts: T, battery: 85, locationPermission: 'background', batteryOptimizationIgnored: true },
    { deviceId: 'd1', ts: T + 30 * MIN, battery: 77, locationPermission: 'foreground', batteryOptimizationIgnored: false },
  ];
  const [r] = computeQuality({ ...base, heartbeats, trips: [trip('t1', 'd1', T, T + 5 * MIN)], points: mkPoints('d1', 't1', T + MIN, 5) });
  assert.equal(r.batteryStart, 85);
  assert.equal(r.batteryEnd, 77);
  assert.equal(r.lastPermission, 'foreground');
  assert.equal(r.lastBatteryOptIgnored, false);
});

test('senza heartbeat i campi sono null', () => {
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, T + 5 * MIN)], points: mkPoints('d1', 't1', T + MIN, 5) });
  assert.equal(r.batteryStart, null);
  assert.equal(r.lastPermission, null);
});

test('due dispositivi per due giorni: 4 righe ordinate per giorno e label', () => {
  const T2 = romeTimeAt(TUE, '08:00');
  const rows = computeQuality({
    ...base,
    devices: [device('d1', 'Zeta'), device('d2', 'Alfa', 'Xiaomi', '13T')],
    trips: [trip('a', 'd1', T, T + 5 * MIN, 'Zeta'), trip('b', 'd2', T, T + 5 * MIN, 'Alfa'),
      trip('c', 'd1', T2, T2 + 5 * MIN, 'Zeta'), trip('d', 'd2', T2, T2 + 5 * MIN, 'Alfa')],
    points: [],
  });
  assert.deepEqual(rows.map((r) => `${r.day} ${r.label}`), [`${MON} Alfa`, `${MON} Zeta`, `${TUE} Alfa`, `${TUE} Zeta`]);
  assert.equal(rows[0].device, 'Xiaomi 13T');
  assert.equal(rows[0].received, 0);
  assert.equal(rows[0].latencyFixAvgS, null);
});

test('più viaggi nello stesso giorno si sommano', () => {
  const T2 = romeTimeAt(MON, '17:00');
  const [r] = computeQuality({
    ...base,
    trips: [trip('a', 'd1', T, T + 10 * MIN), trip('b', 'd1', T2, T2 + 10 * MIN)],
    points: [...mkPoints('d1', 'a', T + MIN, 10), ...mkPoints('d1', 'b', T2 + MIN, 10)],
  });
  assert.equal(r.trips, 2);
  assert.equal(r.expected, 20);
  assert.equal(r.received, 20);
  assert.equal(r.gapCount, 0);
});

test('input vuoto', () => {
  assert.deepEqual(computeQuality({ devices: [], trips: [], points: [], events: [], heartbeats: [], nowMs: LATER }), []);
});

test('haversine: 0.001° di latitudine ≈ 111 m', () => {
  const d = haversineM({ lat: 43.77, lon: 11.25 }, { lat: 43.771, lon: 11.25 });
  assert.ok(Math.abs(d - 111.2) < 0.5, `distanza ${d}`);
});

test('viaggio passato non chiuso e senza punti risulta un fallimento, non sparisce', () => {
  const [r] = computeQuality({ ...base, trips: [trip('t1', 'd1', T, null)], points: [] });
  assert.equal(r.expected, 5);
  assert.equal(r.received, 0);
  assert.equal(r.completenessPct, 0);
});

test('process_exit fuori dagli intervalli dei viaggi non è un kill', () => {
  const events = [
    { deviceId: 'd1', ts: T + 2 * MIN, type: 'process_exit', reason: 'LOW_MEMORY' },
    { deviceId: 'd1', ts: romeTimeAt(MON, '22:00'), type: 'process_exit', reason: 'OTHER' },
    { deviceId: 'd1', ts: T - 30 * MIN, type: 'process_exit', reason: 'USER_REQUESTED' },
  ];
  const [r] = computeQuality({ ...base, events, trips: [trip('t1', 'd1', T, T + 5 * MIN)], points: mkPoints('d1', 't1', T + MIN, 5) });
  assert.equal(r.kills, 1);
  assert.equal(r.killReasons, 'LOW_MEMORY');
});

test('service_restart contato a parte, non come kill', () => {
  const events = [
    { deviceId: 'd1', ts: T + 2 * MIN, type: 'process_exit', reason: 'LOW_MEMORY' },
    { deviceId: 'd1', ts: T + 3 * MIN, type: 'service_restart' },
  ];
  const [r] = computeQuality({ ...base, events, trips: [trip('t1', 'd1', T, T + 5 * MIN)], points: mkPoints('d1', 't1', T + MIN, 5) });
  assert.equal(r.kills, 1);
  assert.equal(r.restarts, 1);
});
