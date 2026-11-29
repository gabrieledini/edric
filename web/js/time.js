// Orari nel fuso Europe/Rome, senza librerie esterne.
export const ZONE = 'Europe/Rome';

const DAY_MS = 86400000;

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function romeParts(ms) {
  const out = {};
  for (const p of partsFmt.formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out; // {year, month, day, hour, minute, second}
}

/** Differenza (ms) tra l'ora locale di Roma e UTC all'istante ms. */
function offsetMs(ms) {
  const p = romeParts(ms);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

const pad = (n) => String(n).padStart(2, '0');

function parseDayKey(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return { y, m, d };
}

/** 'YYYY-MM-DD' del giorno a Roma che contiene ms. */
export function romeDayKey(ms) {
  const p = romeParts(ms);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Istante (ms epoch) dell'ora locale hh:mm del giorno dayKey a Roma. */
export function romeTimeAt(dayKey, hhmm) {
  const { y, m, d } = parseDayKey(dayKey);
  const [hh, mm] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMs(guess);
  t = guess - offsetMs(t);
  return t;
}

/** Somma n giorni di calendario a un dayKey. */
function addDays(dayKey, n) {
  const { y, m, d } = parseDayKey(dayKey);
  const dt = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** dayKey del lunedì della settimana (a Roma) che contiene ms. */
export function mondayOf(ms) {
  const key = romeDayKey(ms);
  const { y, m, d } = parseDayKey(key);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domenica
  const back = (dow + 6) % 7;
  return addDays(key, -back);
}

/** Intervallo lunedì 00:00 – sabato 00:00 (Roma) e i 5 giorni lun–ven. */
export function weekRange(mondayKey) {
  const days = [0, 1, 2, 3, 4].map((i) => addDays(mondayKey, i));
  return {
    startMs: romeTimeAt(mondayKey, '00:00'),
    endMs: romeTimeAt(addDays(mondayKey, 5), '00:00'),
    days,
  };
}

/** 'HH:MM' a Roma. */
export function formatTime(ms) {
  const p = romeParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

function utcOfKey(dayKey) {
  const { y, m, d } = parseDayKey(dayKey);
  return Date.UTC(y, m - 1, d);
}

/** Lunedì (dayKey) della settimana ISO 1 dell'anno. */
function isoWeek1Monday(year) {
  const jan4 = Date.UTC(year, 0, 4);
  const dow = (new Date(jan4).getUTCDay() + 6) % 7; // 0 = lunedì
  const mon = new Date(jan4 - dow * DAY_MS);
  return `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}`;
}

/** 'YYYY-Www' (formato di <input type="week">) della settimana che inizia a mondayKey. */
export function isoWeekOf(mondayKey) {
  const year = new Date(utcOfKey(addDays(mondayKey, 3))).getUTCFullYear();
  const week = Math.round((utcOfKey(mondayKey) - utcOfKey(isoWeek1Monday(year))) / (7 * DAY_MS)) + 1;
  return `${year}-W${pad(week)}`;
}

/** dayKey del lunedì della settimana ISO 'YYYY-Www'. */
export function mondayOfIsoWeek(isoWeek) {
  const [y, w] = isoWeek.split('-W').map(Number);
  return addDays(isoWeek1Monday(y), (w - 1) * 7);
}
