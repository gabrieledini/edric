import { test } from 'node:test';
import assert from 'node:assert/strict';
import { romeDayKey, romeTimeAt, mondayOf, weekRange, formatTime } from '../js/time.js';

test('romeTimeAt inverno (UTC+1)', () => {
  assert.equal(romeTimeAt('2026-11-30', '07:00'), Date.UTC(2026, 10, 30, 6, 0));
});
test('romeTimeAt estate (UTC+2)', () => {
  assert.equal(romeTimeAt('2026-06-15', '20:00'), Date.UTC(2026, 5, 15, 18, 0));
});
test('romeTimeAt lunedì dopo il passaggio all\'ora legale', () => {
  assert.equal(romeTimeAt('2026-03-30', '07:00'), Date.UTC(2026, 2, 30, 5, 0));
});
test('romeTimeAt mezzanotte del giorno del cambio ora (ancora UTC+1)', () => {
  assert.equal(romeTimeAt('2026-03-29', '00:00'), Date.UTC(2026, 2, 28, 23, 0));
});
test('romeDayKey a cavallo di mezzanotte', () => {
  assert.equal(romeDayKey(Date.UTC(2026, 10, 30, 23, 30)), '2026-12-01');
});
test('mondayOf da domenica e da venerdì', () => {
  assert.equal(mondayOf(Date.UTC(2026, 11, 6, 12)), '2026-11-30');
  assert.equal(mondayOf(Date.UTC(2026, 11, 4, 12)), '2026-11-30');
});
test('mondayOf di lunedì stesso', () => {
  assert.equal(mondayOf(Date.UTC(2026, 10, 30, 6, 0)), '2026-11-30');
});
test('weekRange', () => {
  const w = weekRange('2026-11-30');
  assert.equal(w.startMs, Date.UTC(2026, 10, 29, 23, 0));
  assert.equal(w.endMs, Date.UTC(2026, 11, 4, 23, 0));
  assert.deepEqual(w.days, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
});
test('weekRange a cavallo di fine mese/anno', () => {
  const w = weekRange('2026-12-28');
  assert.deepEqual(w.days, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
});
test('formatTime', () => {
  assert.equal(formatTime(Date.UTC(2026, 10, 30, 6, 5)), '07:05');
});

import { isoWeekOf, mondayOfIsoWeek } from '../js/time.js';

test('isoWeekOf', () => {
  assert.equal(isoWeekOf('2026-11-30'), '2026-W49');
  assert.equal(isoWeekOf('2026-12-28'), '2026-W53');
  assert.equal(isoWeekOf('2027-01-04'), '2027-W01');
});
test('mondayOfIsoWeek', () => {
  assert.equal(mondayOfIsoWeek('2026-W49'), '2026-11-30');
  assert.equal(mondayOfIsoWeek('2027-W01'), '2027-01-04');
  assert.equal(mondayOfIsoWeek('2026-W01'), '2025-12-29');
});
