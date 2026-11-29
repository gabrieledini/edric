import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenBatches } from '../js/points.js';

const pt = (ts, extra = {}) => ({ ts, lat: 43.77, lon: 11.25, acc: 5, speed: 10, bearing: 0, alt: 50, ...extra });
const batch = (id, deviceId, tripId, points, receivedAt, sentAt = receivedAt - 1000) => ({
  id, deviceId, tripId, firstTs: points[0].ts, lastTs: points.at(-1).ts, sentAt, receivedAt, points,
});

test('batch reinviato e ts sovrapposti contati una volta, vince il receivedAt minore', () => {
  const a = batch('d1_0', 'd1', 't1', [pt(0), pt(60000)], 200000);
  const again = batch('d1_0', 'd1', 't1', [pt(0), pt(60000)], 200000);
  const overlap = batch('d1_60000', 'd1', 't1', [pt(60000), pt(120000)], 150000);
  const out = flattenBatches([a, again, overlap]);
  assert.deepEqual(out.map((p) => p.ts), [0, 60000, 120000]);
  assert.equal(out[1].receivedAt, 150000);
});

test('ordinati per dispositivo e poi per ts', () => {
  const out = flattenBatches([
    batch('d2_x', 'd2', 't2', [pt(120000), pt(0)], 1),
    batch('d1_x', 'd1', 't1', [pt(60000)], 1),
  ]);
  assert.deepEqual(out.map((p) => `${p.deviceId}@${p.ts}`), ['d1@60000', 'd2@0', 'd2@120000']);
});

test('ogni punto porta deviceId, tripId, sentAt e receivedAt del batch', () => {
  const [p] = flattenBatches([batch('d1_0', 'd1', 't9', [pt(0)], 5000, 4000)]);
  assert.equal(p.deviceId, 'd1');
  assert.equal(p.tripId, 't9');
  assert.equal(p.sentAt, 4000);
  assert.equal(p.receivedAt, 5000);
  assert.equal(p.lat, 43.77);
});

test('batch senza punti ignorato', () => {
  assert.deepEqual(flattenBatches([{ id: 'x', deviceId: 'd', tripId: 't', points: [], sentAt: 0, receivedAt: 0 }]), []);
});
