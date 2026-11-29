// Rendering delle tracce su Leaflet (L è globale, caricato da index.html).
import { formatTime } from './time.js';

let layer = null;

export function createMap(elementId) {
  const map = L.map(elementId).setView([43.77, 11.25], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; contributori OpenStreetMap',
  }).addTo(map);
  return map;
}

export function clearTracks() {
  if (layer) layer.remove();
  layer = null;
}

function popup(label, p) {
  const acc = p.acc != null ? ` · ±${Math.round(p.acc)} m` : '';
  const speed = p.speed != null ? ` · ${Math.round(p.speed * 3.6)} km/h` : '';
  return `<strong>${escapeHtml(label)}</strong><br>${formatTime(p.ts)}${acc}${speed}`;
}

/**
 * @param {L.Map} map
 * @param {Map<string, Array<Array>>} segmentsByDevice deviceId → segmenti di punti
 * @param {(deviceId:string)=>string} colorOf
 * @param {(deviceId:string)=>string} labelOf
 */
export function renderTracks(map, segmentsByDevice, colorOf, labelOf) {
  clearTracks();
  layer = L.featureGroup().addTo(map);
  for (const [deviceId, segments] of segmentsByDevice) {
    const color = colorOf(deviceId);
    const label = labelOf(deviceId);
    for (const seg of segments) {
      const latlngs = seg.map((p) => [p.lat, p.lon]);
      if (latlngs.length > 1) {
        L.polyline(latlngs, { color, weight: 4, opacity: 0.8 })
          .bindPopup(`<strong>${escapeHtml(label)}</strong><br>${formatTime(seg[0].ts)}–${formatTime(seg.at(-1).ts)} · ${seg.length} punti`)
          .addTo(layer);
      }
      const first = seg[0];
      const last = seg.at(-1);
      L.circleMarker([first.lat, first.lon], { radius: 6, color, fillColor: '#fff', fillOpacity: 1, weight: 3 })
        .bindPopup(`Inizio · ${popup(label, first)}`).addTo(layer);
      if (last !== first) {
        L.circleMarker([last.lat, last.lon], { radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2 })
          .bindPopup(`Fine · ${popup(label, last)}`).addTo(layer);
      }
    }
  }
  const bounds = layer.getBounds();
  if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
