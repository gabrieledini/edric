import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDemoData } from '../js/demo.js';
import { flattenBatches } from '../js/points.js';
import { computeQuality } from '../js/quality.js';
import { romeTimeAt } from '../js/time.js';

const MON = '2026-11-30';
const AFTER = romeTimeAt('2026-12-10', '12:00');

test('demo: 3 dispositivi × 5 giorni = 15 righe di report', () => {
  const d = makeDemoData(MON);
  const rows = computeQuality({ ...d, points: flattenBatches(d.batches), nowMs: AFTER });
  assert.equal(d.devices.length, 3);
  assert.equal(rows.length, 15);
});

test('demo: contiene almeno un buco e i 2 kill sul Xiaomi', () => {
  const d = makeDemoData(MON);
  const rows = computeQuality({ ...d, points: flattenBatches(d.batches), nowMs: AFTER });
  assert.ok(rows.some((r) => r.gapCount >= 1));
  const xiaomi = rows.filter((r) => r.device.startsWith('Xiaomi'));
  assert.ok(xiaomi.some((r) => r.kills === 2));
  assert.ok(d.trips.some((t) => t.stoppedAt === null));
});

test('demo: deterministico', () => {
  assert.deepEqual(makeDemoData(MON), makeDemoData(MON));
});

test('demo: batch di al massimo 5 punti con id deviceId_firstTs', () => {
  const d = makeDemoData(MON);
  for (const b of d.batches) {
    assert.ok(b.points.length >= 1 && b.points.length <= 5);
    assert.equal(b.id, `${b.deviceId}_${b.points[0].ts}`);
  }
});
