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
 * @returns {Array<{seg: Array, replaceLine(pieces: Array<{kind:'matched'|'raw', latlngs:Array}>): void}>}
 *   un elemento per ogni tratto con almeno 2 punti; replaceLine sostituisce la linea grezza con i pezzi agganciati
 */
export function renderTracks(map, segmentsByDevice, colorOf, labelOf) {
  clearTracks();
  layer = L.featureGroup().addTo(map);
  const own = layer;
  const handles = [];
  for (const [deviceId, segments] of segmentsByDevice) {
    const color = colorOf(deviceId);
    const label = labelOf(deviceId);
    for (const seg of segments) {
      const latlngs = seg.map((p) => [p.lat, p.lon]);
      if (latlngs.length > 1) {
        const popupHtml = `<strong>${escapeHtml(label)}</strong><br>${formatTime(seg[0].ts)}–${formatTime(seg.at(-1).ts)} · ${seg.length} punti`;
        const line = L.polyline(latlngs, { color, weight: 4, opacity: 0.8 }).bindPopup(popupHtml).addTo(own);
        handles.push({
          seg,
          replaceLine(pieces) {
            if (layer !== own) return;
            line.remove();
            for (const piece of pieces) {
              if (piece.latlngs.length < 2) continue;
              const style = piece.kind === 'matched'
                ? { color, weight: 4, opacity: 0.8 }
                : { color, weight: 3, opacity: 0.7, dashArray: '6 8' };
              L.polyline(piece.latlngs, style).bindPopup(popupHtml).addTo(own);
            }
            // i marker di inizio/fine restano sopra le linee
            own.eachLayer((l) => { if (l instanceof L.CircleMarker) l.bringToFront(); });
          },
        });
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
  return handles;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
