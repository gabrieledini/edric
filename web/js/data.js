// Lettura dei dati della settimana da Firestore.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, collection, query, where, getDocs,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './config.js';
import { weekRange } from './time.js';

let db = null;

async function connect() {
  if (db) return db;
  if (firebaseConfig.apiKey === '__FILL__') throw new Error('NO_CONFIG');
  const app = initializeApp(firebaseConfig);
  await signInAnonymously(getAuth(app));
  db = getFirestore(app);
  return db;
}

const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ?? null);

function normalize(doc) {
  const d = { id: doc.id, ...doc.data() };
  for (const k of ['receivedAt', 'updatedAt']) if (k in d) d[k] = toMs(d[k]);
  return d;
}

async function rangeQuery(spaceKey, coll, field, startMs, endMs) {
  const ref = collection(db, 'spaces', spaceKey, coll);
  const snap = await getDocs(query(ref, where(field, '>=', startMs), where(field, '<', endMs)));
  return snap.docs.map(normalize);
}

/** Carica dispositivi, viaggi, batch, eventi e heartbeat della settimana. */
export async function loadWeek(spaceKey, mondayKey) {
  await connect();
  const { startMs, endMs } = weekRange(mondayKey);
  const devSnap = await getDocs(collection(db, 'spaces', spaceKey, 'devices'));
  const devices = devSnap.docs.map(normalize);
  if (!devices.length) throw new Error('NO_DATA');
  const [trips, batches, events, heartbeats] = await Promise.all([
    rangeQuery(spaceKey, 'trips', 'startedAt', startMs, endMs),
    rangeQuery(spaceKey, 'batches', 'firstTs', startMs, endMs),
    rangeQuery(spaceKey, 'events', 'ts', startMs, endMs),
    rangeQuery(spaceKey, 'heartbeats', 'ts', startMs, endMs),
  ]);
  return { devices, trips, batches, events, heartbeats };
}
