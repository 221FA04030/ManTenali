import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { OSM_TILES } from '../../../components/ui/LocationMapInner.jsx';
import { statusStyle } from '../transport.js';

const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const TENALI = [16.2379, 80.6444];
/** The app's primary colour (styles/index.css --mt-green), so the map follows the theme. */
const PRIMARY = (() => {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--mt-green').trim();
    if (v) return `rgb(${v})`;
  } catch {
    /* no DOM */
  }
  return 'rgb(49 86 163)';
})();

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** A round bus badge in the status colour, with the plate under it; the chosen bus is larger. */
function busIcon(bus, selected) {
  const { color } = statusStyle(bus.status);
  const size = selected ? 40 : 32;
  const svg =
    '<svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>';
  return L.divIcon({
    className: 'transport-bus-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html:
      `<div style="width:${size}px;height:${size}px;background:${color};border:3px solid #fff;border-radius:9999px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(23,32,51,.35)${selected ? `;outline:3px solid ${PRIMARY}` : ''}">${svg}</div>` +
      `<div style="position:absolute;left:50%;top:${size + 2}px;transform:translateX(-50%);white-space:nowrap;font:600 11px/1.2 system-ui,sans-serif;color:#172033;background:#fff;border-radius:6px;padding:1px 5px;box-shadow:0 1px 4px rgba(23,32,51,.2)">${escapeHtml(bus.plateNumber)}</div>`,
  });
}

/**
 * The live map: route lines and stops, and one marker per bus that moves in place on each
 * update. The view is fitted to what is shown only when `fitKey` changes (first load, another
 * route or bus chosen), so a student's own pan and zoom are kept between updates.
 */
export default function TransportMapInner({ routes, stops, buses, selectedTripId, tripShape, tripStops, onSelectBus, fitKey, labels }) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef(null);
  const markers = useRef(new Map());
  const onSelect = useRef(onSelectBus);
  onSelect.current = onSelectBus;
  const fittedFor = useRef(null);

  // The map itself, once.
  useEffect(() => {
    if (!el.current) return undefined;
    const m = L.map(el.current, { center: TENALI, zoom: 12, scrollWheelZoom: false, tap: false, zoomControl: true });
    m.attributionControl.setPrefix(false);
    L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m);
    layers.current = { lines: L.layerGroup().addTo(m), stops: L.layerGroup().addTo(m), buses: L.layerGroup().addTo(m) };
    map.current = m;
    fittedFor.current = null; // a new map (remount) has not been fitted yet
    // Leaflet measures its box once; keep it right when the layout settles or the screen rotates.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => m.invalidateSize());
    ro?.observe(el.current);
    const all = markers.current;
    return () => {
      ro?.disconnect();
      all.clear();
      m.remove();
      map.current = null;
    };
  }, []);

  // Route lines and stops (the chosen trip's road shape and timeline when a bus is chosen).
  useEffect(() => {
    const ls = layers.current;
    if (!ls) return;
    ls.lines.clearLayers();
    ls.stops.clearLayers();
    if (tripShape?.length >= 2) {
      L.polyline(tripShape, { color: PRIMARY, weight: 5, opacity: 0.85 }).addTo(ls.lines);
    } else {
      for (const r of routes ?? []) {
        if (r.stops.length >= 2) L.polyline(r.stops.map((s) => [s.lat, s.lng]), { color: PRIMARY, weight: 4, opacity: 0.55, dashArray: '6 8' }).addTo(ls.lines);
      }
    }
    for (const s of tripStops ?? stops ?? []) {
      const passed = s.passed === true;
      L.circleMarker([s.lat, s.lng], { radius: 6, color: '#ffffff', weight: 2, fillColor: passed ? '#94A3B8' : PRIMARY, fillOpacity: 1 })
        .bindTooltip(escapeHtml(s.name || labels.stop), { direction: 'top', offset: [0, -6] })
        .addTo(ls.stops);
    }
  }, [routes, stops, tripShape, tripStops, labels.stop]);

  // Buses: moved in place; added and removed as trips start and end.
  useEffect(() => {
    const ls = layers.current;
    if (!ls) return;
    const seen = new Set();
    for (const b of buses ?? []) {
      if (!b.location) continue;
      seen.add(b.tripId);
      const selected = b.tripId === selectedTripId;
      const at = [b.location.lat, b.location.lng];
      const title = `${b.plateNumber} · ${labels.status[b.status] ?? ''}`;
      let mk = markers.current.get(b.tripId);
      if (!mk) {
        mk = L.marker(at, { icon: busIcon(b, selected), keyboard: true, title, alt: title, riseOnHover: true, zIndexOffset: selected ? 1000 : 0 });
        mk.on('click', () => onSelect.current?.(mk.options.tripId));
        mk.options.tripId = b.tripId;
        mk.addTo(ls.buses);
        markers.current.set(b.tripId, mk);
      } else {
        mk.setLatLng(at);
        mk.setIcon(busIcon(b, selected));
        mk.setZIndexOffset(selected ? 1000 : 0);
        mk.getElement()?.setAttribute('title', title);
      }
    }
    for (const [tripId, mk] of markers.current) {
      if (!seen.has(tripId)) {
        mk.remove();
        markers.current.delete(tripId);
      }
    }
  }, [buses, selectedTripId, labels.status]);

  // Fit the view to what is shown, once per fitKey (and once there is something to show).
  useEffect(() => {
    const m = map.current;
    if (!m || fittedFor.current === fitKey) return;
    const selected = buses?.find((b) => b.tripId === selectedTripId && b.location);
    const pts = [
      ...(tripShape ?? []),
      ...((tripStops ?? stops ?? []).map((s) => [s.lat, s.lng])),
      ...(selectedTripId ? [] : (buses ?? []).filter((b) => b.location).map((b) => [b.location.lat, b.location.lng])),
    ];
    if (selected) pts.push([selected.location.lat, selected.location.lng]);
    if (!pts.length) return;
    fittedFor.current = fitKey;
    m.invalidateSize();
    if (pts.length === 1) m.setView(pts[0], 15);
    else m.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
  }, [fitKey, buses, selectedTripId, tripShape, tripStops, stops]);

  return <div ref={el} className="h-full w-full" />;
}
