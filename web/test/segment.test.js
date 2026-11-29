import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentTrack } from '../js/segment.js';

const MIN = 60000;
const p = (ts, tripId = 't1') => ({ deviceId: 'd1', tripId, ts, lat: 0, lon: 0 });

test('pausa oltre soglia apre un nuovo segmento', () => {
  const segs = segmentTrack([p(0), p(MIN), p(2 * MIN), p(2 * MIN + 11 * MIN)], 10 * MIN);
  assert.deepEqual(segs.map((s) => s.length), [3, 1]);
});
test('pausa esattamente pari alla soglia non divide', () => {
  const segs = segmentTrack([p(0), p(10 * MIN)], 10 * MIN);
  assert.equal(segs.length, 1);
});
test('cambio di tripId divide anche senza pausa', () => {
  const segs = segmentTrack([p(0, 'a'), p(MIN, 'a'), p(2 * MIN, 'b')], 10 * MIN);
  assert.deepEqual(segs.map((s) => s.length), [2, 1]);
});
test('input vuoto', () => {
  assert.deepEqual(segmentTrack([], 10 * MIN), []);
});
