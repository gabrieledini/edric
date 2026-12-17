// Collegamento tra dati, filtri, mappa e report.
import { flattenBatches } from './points.js';
import { segmentTrack } from './segment.js';
import { computeQuality } from './quality.js';
import { toCsv, CSV_COLUMNS } from './csv.js';
import { mondayOf, weekRange, romeDayKey, isoWeekOf, mondayOfIsoWeek } from './time.js';
import { makeDemoData } from './demo.js';
import { createMap, renderTracks, clearTracks, escapeHtml } from './map.js';
import { createMatcher } from './match.js';
import { osrmUrl } from './config.js';

const PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0fa3b1', '#f032e6', '#9a6324'];
const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven'];

const params = new URLSearchParams(location.search);
const spaceKey = params.get('k');
const demo = params.get('demo') === '1';

const $ = (id) => document.getElementById(id);

const state = {
  mondayKey: mondayOf(Date.now()),
  day: 'all',
  gapMin: 10,
  data: null,
  points: [],
  rows: [],
  hidden: new Set(),
  colors: new Map(),
  trackMode: 'road', // 'road' = agganciata alle strade (OSRM), 'raw' = punti GPS uniti da segmenti
};

let map = null;

function safeLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const matcher = createMatcher({ baseUrl: osrmUrl, fetchFn: (u, opts) => fetch(u, { ...opts, referrerPolicy: 'no-referrer' }), storage: safeLocalStorage() });
let matchGeneration = 0;
let matchMessageShown = false; // il messaggio in alto è dell'aggancio (non di load)

function showMatchMessage(text, isError = false) {
  showMessage(text, isError);
  matchMessageShown = Boolean(text);
}

function stopMatching() {
  matchGeneration++;
  matcher.cancelPending();
  if (matchMessageShown) showMatchMessage('');
}

async function matchTracks(handles) {
  const gen = matchGeneration;
  let failed = false;
  for (let i = 0; i < handles.length; i++) {
    showMatchMessage(`Aggancio alle strade: ${i}/${handles.length} tratti…`);
    const r = await matcher.matchSegment(handles[i].seg);
    if (r.cancelled || gen !== matchGeneration) return;
    if (r.pieces.length) handles[i].replaceLine(r.pieces);
    failed ||= r.failed;
  }
  showMatchMessage(failed ? 'Server OSRM non raggiungibile: mostrata la traccia GPS grezza' : '', failed);
}

function showMessage(text, isError = false) {
  const el = $('message');
  el.textContent = text;
  el.hidden = !text;
  el.classList.toggle('error', isError);
}

function labelOf(deviceId) {
  return state.data?.devices.find((d) => d.id === deviceId)?.label || deviceId;
}

function assignColors() {
  const sorted = [...state.data.devices].sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id));
  state.colors = new Map(sorted.map((d, i) => [d.id, PALETTE[i % PALETTE.length]]));
}

async function load() {
  stopMatching();
  showMessage('Caricamento…');
  clearTracks();
  state.data = null;
  try {
    state.data = demo ? makeDemoData(state.mondayKey) : await (await import('./data.js')).loadWeek(spaceKey, state.mondayKey);
  } catch (err) {
    state.data = { devices: [], trips: [], batches: [], events: [], heartbeats: [] };
    if (err.message === 'NO_CONFIG') showMessage('Configurazione Firebase mancante: compilare web/js/config.js.', true);
    else if (err.message === 'NO_DATA') showMessage('Nessun dato: chiave errata o nessun telefono ha ancora registrato.', true);
    else {
      console.error(err);
      showMessage(`Errore nel caricamento dei dati: ${err.message}`, true);
    }
    state.points = [];
    state.rows = [];
    renderAll();
    return;
  }
  state.points = flattenBatches(state.data.batches);
  state.rows = computeQuality({ ...state.data, points: state.points, nowMs: Date.now() });
  assignColors();
  showMessage(state.data.trips.length || state.points.length ? '' : 'Nessun dato per questa settimana.');
  renderAll();
}

function renderDayButtons() {
  const { days } = weekRange(state.mondayKey);
  const opts = [['all', 'Tutta la settimana'], ...days.map((d, i) => [d, `${DAY_NAMES[i]} ${d.slice(8)}/${d.slice(5, 7)}`])];
  $('days').innerHTML = opts
    .map(([v, t]) => `<button type="button" data-day="${v}" class="${state.day === v ? 'active' : ''}" aria-pressed="${state.day === v}">${t}</button>`)
    .join('');
}

function renderDeviceFilter() {
  const devices = state.data ? [...state.data.devices].sort((a, b) => labelOf(a.id).localeCompare(labelOf(b.id))) : [];
  $('devices').innerHTML = devices
    .map((d) => `<label class="dev"><input type="checkbox" data-dev="${escapeHtml(d.id)}" ${state.hidden.has(d.id) ? '' : 'checked'}>`
      + `<span class="swatch" style="background:${state.colors.get(d.id)}"></span>${escapeHtml(labelOf(d.id))}</label>`)
    .join('');
}

function visible(deviceId, ts) {
  return !state.hidden.has(deviceId) && (state.day === 'all' || romeDayKey(ts) === state.day);
}

function renderMap() {
  const byDevice = new Map();
  for (const p of state.points) {
    if (!visible(p.deviceId, p.ts)) continue;
    if (!byDevice.has(p.deviceId)) byDevice.set(p.deviceId, []);
    byDevice.get(p.deviceId).push(p);
  }
  const segments = new Map([...byDevice].map(([id, pts]) => [id, segmentTrack(pts, state.gapMin * 60000)]));
  stopMatching();
  const handles = renderTracks(map, segments, (id) => state.colors.get(id) || '#555', labelOf);
  if (state.trackMode === 'road' && handles.length) matchTracks(handles);
}

function renderTrackMode() {
  for (const b of $('track-mode').querySelectorAll('button')) {
    const on = b.dataset.mode === state.trackMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

function filteredRows() {
  return state.rows.filter((r) => !state.hidden.has(r.deviceId) && (state.day === 'all' || r.day === state.day));
}

const fmt = (v, suffix = '') => (v == null || v === '' ? '–' : `${v}${suffix}`);

function renderTable() {
  const rows = filteredRows();
  $('report-body').innerHTML = rows.length
    ? rows.map((r) => `<tr>
        <td><span class="swatch" style="background:${state.colors.get(r.deviceId) || '#555'}"></span>${escapeHtml(r.label)}<div class="sub">${escapeHtml(r.device)}</div></td>
        <td>${r.day.slice(8)}/${r.day.slice(5, 7)}</td>
        <td class="num">${r.trips}</td>
        <td class="num">${r.received}/${r.expected}</td>
        <td class="num ${r.completenessPct != null && r.completenessPct < 95 ? 'bad' : ''}">${fmt(r.completenessPct, '%')}</td>
        <td class="num ${r.movingCompletenessPct != null && r.movingCompletenessPct < 95 ? 'bad' : ''}">${fmt(r.movingCompletenessPct, '%')}</td>
        <td class="num">${r.gapCount} <span class="sub">(${r.gapTotalMin} min)</span></td>
        <td class="num">${fmt(r.latencyNetAvgS, ' s')} <span class="sub">max ${fmt(r.latencyNetMaxS, ' s')}</span></td>
        <td class="num">${fmt(r.latencyFixAvgS, ' s')}</td>
        <td class="num">${fmt(r.accAvgM, ' m')}</td>
        <td class="num ${r.kills ? 'bad' : ''}">${r.kills}${r.killReasons ? `<div class="sub">${escapeHtml(r.killReasons)}</div>` : ''}${r.restarts ? `<div class="sub">riavvii: ${r.restarts}</div>` : ''}</td>
        <td class="num">${fmt(r.batteryStart, '%')} → ${fmt(r.batteryEnd, '%')}</td>
      </tr>`).join('')
    : '<tr><td colspan="12" class="empty">Nessun viaggio per i filtri selezionati.</td></tr>';
  $('export').disabled = !rows.length;
}

function renderAll() {
  renderDayButtons();
  renderTrackMode();
  renderDeviceFilter();
  renderMap();
  renderTable();
}

function exportCsv() {
  const blob = new Blob(['﻿' + toCsv(filteredRows())], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `report-qualita-${state.mondayKey}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function init() {
  if (!spaceKey && !demo) {
    $('app').hidden = true;
    showMessage('Link non valido: manca la chiave di accesso.', true);
    return;
  }
  if (demo) $('demo-badge').hidden = false;
  map = createMap('map');
  $('week').value = isoWeekOf(state.mondayKey);
  $('week').addEventListener('change', (e) => {
    if (!e.target.value) return;
    state.mondayKey = mondayOfIsoWeek(e.target.value);
    state.day = 'all';
    load();
  });
  $('days').addEventListener('click', (e) => {
    const day = e.target.closest('button')?.dataset.day;
    if (!day) return;
    state.day = day;
    renderAll();
  });
  $('track-mode').addEventListener('click', (e) => {
    const mode = e.target.closest('button')?.dataset.mode;
    if (!mode || mode === state.trackMode) return;
    state.trackMode = mode;
    renderTrackMode();
    renderMap();
  });
  $('devices').addEventListener('change', (e) => {
    const id = e.target.dataset.dev;
    if (!id) return;
    if (e.target.checked) state.hidden.delete(id); else state.hidden.add(id);
    renderMap();
    renderTable();
  });
  $('gap').value = state.gapMin;
  $('gap').addEventListener('change', (e) => {
    const v = Number(e.target.value);
    if (v >= 1) {
      state.gapMin = v;
      renderMap();
    }
  });
  $('export').addEventListener('click', exportCsv);
  load();
}

// Esposto per debug in console.
window.__edric = { state, CSV_COLUMNS };
init();
