import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, CSV_COLUMNS } from '../js/csv.js';

const row = (over = {}) => ({ ...Object.fromEntries(CSV_COLUMNS.map((c) => [c, null])), ...over });

test('header con tutte le colonne nell\'ordine previsto', () => {
  const [header] = toCsv([]).split('\n');
  assert.equal(header, CSV_COLUMNS.join(';'));
  assert.equal(CSV_COLUMNS[0], 'deviceId');
  assert.equal(CSV_COLUMNS.at(-1), 'lastBatteryOptIgnored');
  assert.equal(CSV_COLUMNS.length, 25);
  assert.ok(CSV_COLUMNS.includes("restarts"));
});

test('valori con ; e virgolette quotati, null vuoto, decimali col punto', () => {
  const lines = toCsv([row({ deviceId: 'd1', label: 'Auto "Gabri"; test', completenessPct: 83.3 })]).split('\n');
  const cells = lines[1];
  assert.ok(cells.startsWith('d1;"Auto ""Gabri""; test";'), cells);
  assert.ok(cells.includes(';83.3;'), cells);
  assert.ok(cells.endsWith(';'), 'ultima colonna null → vuota');
});

test('newline nel valore quotato', () => {
  const out = toCsv([row({ deviceId: 'a\nb' })]);
  assert.ok(out.split('\n')[1].startsWith('"a'));
});
