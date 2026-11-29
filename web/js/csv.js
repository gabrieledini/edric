// Export CSV del report di qualità (separatore ';' per Excel in italiano).

export const CSV_COLUMNS = [
  'deviceId', 'label', 'device', 'day', 'trips', 'expected', 'received', 'completenessPct',
  'movingExpected', 'movingReceived', 'movingCompletenessPct', 'gapCount', 'gapTotalMin',
  'latencyFixAvgS', 'latencyFixMaxS', 'latencyNetAvgS', 'latencyNetMaxS', 'accAvgM',
  'kills', 'killReasons', 'restarts', 'batteryStart', 'batteryEnd', 'lastPermission', 'lastBatteryOptIgnored',
];

function cell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  const lines = [CSV_COLUMNS.join(';')];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => cell(r[c])).join(';'));
  return lines.join('\n');
}
