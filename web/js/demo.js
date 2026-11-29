// Dati sintetici e deterministici per provare la pagina senza Firebase (?demo=1).
import { weekRange, romeTimeAt } from './time.js';

const MIN = 60000;

const DEVICES = [
  { id: 'demo-dev-1', label: 'Auto Demo 1', manufacturer: 'Samsung', model: 'Galaxy A54', androidVersion: '14', appVersion: 'demo' },
  { id: 'demo-dev-2', label: 'Auto Demo 2', manufacturer: 'Xiaomi', model: 'Redmi Note 12', androidVersion: '13', appVersion: 'demo' },
  { id: 'demo-dev-3', label: 'Auto Demo 3', manufacturer: 'Google', model: 'Pixel 7', androidVersion: '15', appVersion: 'demo' },
];

// Percorso circolare attorno a Firenze, diverso per dispositivo.
function position(devIndex, minute, reverse) {
  const t = ((reverse ? -1 : 1) * minute) / 30;
  const r = 0.03 + devIndex * 0.012;
  return {
    lat: 43.77 + r * Math.sin(t + devIndex),
    lon: 11.25 + r * 1.4 * Math.cos(t + devIndex),
  };
}

function makeTrip(dev, devIndex, day, start, end, { skip = [], stopped = true, reverse = false }) {
  const startedAt = romeTimeAt(day, start);
  const endAt = romeTimeAt(day, end);
  const tripId = `${dev.id}-${day}-${start.replace(':', '')}`;
  const points = [];
  const n = Math.floor((endAt - startedAt) / MIN);
  for (let i = 1; i <= n; i++) {
    if (skip.includes(i)) continue;
    const { lat, lon } = position(devIndex, i, reverse);
    points.push({
      ts: startedAt + i * MIN,
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      acc: 4 + ((i * 7 + devIndex) % 9),
      speed: 8 + ((i * 3 + devIndex) % 7),
      bearing: (i * 11) % 360,
      alt: 50 + (i % 20),
    });
  }
  const batches = [];
  for (let i = 0; i < points.length; i += 5) {
    const chunk = points.slice(i, i + 5);
    const sentAt = chunk.at(-1).ts + 2000;
    batches.push({
      id: `${dev.id}_${chunk[0].ts}`,
      deviceId: dev.id,
      tripId,
      firstTs: chunk[0].ts,
      lastTs: chunk.at(-1).ts,
      sentAt,
      receivedAt: sentAt + 1500 + (i % 4) * 700,
      points: chunk,
    });
  }
  const trip = { id: tripId, deviceId: dev.id, label: dev.label, startedAt, stoppedAt: stopped ? endAt : null };
  return { trip, batches };
}

export function makeDemoData(mondayKey) {
  const { days } = weekRange(mondayKey);
  const trips = [];
  const batches = [];
  const events = [];
  const heartbeats = [];

  DEVICES.forEach((dev, devIndex) => {
    days.forEach((day, dayIndex) => {
      const morningSkip = devIndex === 0 && dayIndex === 2 ? range(30, 41) : [];
      const eveningStopped = !(devIndex === 1 && dayIndex === 3);
      const legs = [
        makeTrip(dev, devIndex, day, '08:00', '09:30', { skip: morningSkip }),
        makeTrip(dev, devIndex, day, '17:30', '18:45', { stopped: eveningStopped, reverse: true }),
      ];
      for (const l of legs) {
        trips.push(l.trip);
        batches.push(...l.batches);
        for (let ts = l.trip.startedAt; ts <= (l.trip.stoppedAt ?? l.batches.at(-1).lastTs); ts += 15 * MIN) {
          heartbeats.push({
            deviceId: dev.id, ts,
            battery: 95 - dayIndex - Math.floor((ts - l.trip.startedAt) / (15 * MIN)),
            charging: false, locationPermission: 'background', gpsEnabled: true,
            batteryOptimizationIgnored: devIndex !== 1, queued: 0,
          });
        }
      }
      if (devIndex === 1 && dayIndex === 1) {
        events.push({ deviceId: dev.id, ts: romeTimeAt(day, '08:40'), type: 'process_exit', reason: 'LOW_MEMORY', description: 'demo' });
        events.push({ deviceId: dev.id, ts: romeTimeAt(day, '18:10'), type: 'process_exit', reason: 'USER_REQUESTED', description: 'demo' });
      }
      events.push({ deviceId: dev.id, ts: romeTimeAt(day, '07:55'), type: 'app_start' });
    });
  });

  return { devices: DEVICES.map((d) => ({ ...d })), trips, batches, events, heartbeats };
}

function range(from, to) {
  const out = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}
