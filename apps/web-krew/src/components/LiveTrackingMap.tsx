import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useDriverLocation } from '../hooks/useDriverLocation';

export type LatLng = { lat: number; lng: number };

type Props = {
  orderId: string;
  token: string | null;
  pickup?: LatLng | null;
  dropoff?: LatLng | null;
  initialDriver?: LatLng | null;
  height?: number;
};

function valid(p?: LatLng | null): p is LatLng {
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0);
}

// Free OpenStreetMap tiles — no API key, no Map ID, no per-load billing.
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; OpenStreetMap contributors';

function emojiIcon(emoji: string, bg: string, size: number) {
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;font-size:${Math.round(size * 0.55)}px;box-shadow:0 1px 4px rgba(0,0,0,0.35);border:2px solid #fff;">${emoji}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export default function LiveTrackingMap({ orderId, token, pickup, dropoff, initialDriver, height = 200 }: Props) {
  const { location, connected } = useDriverLocation(orderId, token, valid(dropoff) || valid(pickup));

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

  const driver: LatLng | undefined = location
    ? { lat: location.lat, lng: location.lng }
    : valid(initialDriver) ? initialDriver : undefined;

  // Init map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const anchor = valid(dropoff) ? dropoff : valid(pickup) ? pickup : { lat: 28.6358, lng: 77.3733 }; // Indirapuram fallback
    const map = L.map(containerRef.current, { zoomControl: true, attributionControl: true }).setView([anchor.lat, anchor.lng], 14);
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(map);
    mapRef.current = map;

    const bounds: L.LatLngExpression[] = [];
    if (valid(pickup)) {
      L.marker([pickup.lat, pickup.lng], { icon: emojiIcon('🏪', '#fff', 30), title: 'Pick up' }).addTo(map);
      bounds.push([pickup.lat, pickup.lng]);
    }
    if (valid(dropoff)) {
      L.marker([dropoff.lat, dropoff.lng], { icon: emojiIcon('🏠', '#fff', 30), title: 'Drop off' }).addTo(map);
      bounds.push([dropoff.lat, dropoff.lng]);
    }
    if (bounds.length >= 2) {
      map.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [40, 40] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      driverMarkerRef.current = null;
      routeLineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live driver marker + route line.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !valid(driver)) return;

    if (!driverMarkerRef.current) {
      driverMarkerRef.current = L.marker([driver.lat, driver.lng], {
        icon: emojiIcon('🛵', '#f59e0b', 38),
        title: 'Delivery partner',
        zIndexOffset: 1000,
      }).addTo(map);
    } else {
      driverMarkerRef.current.setLatLng([driver.lat, driver.lng]);
    }

    if (valid(dropoff)) {
      const line: L.LatLngExpression[] = [[driver.lat, driver.lng], [dropoff.lat, dropoff.lng]];
      if (!routeLineRef.current) {
        routeLineRef.current = L.polyline(line, { color: '#f59e0b', weight: 3, opacity: 0.7 }).addTo(map);
      } else {
        routeLineRef.current.setLatLngs(line);
      }
    }
  }, [driver?.lat, driver?.lng, dropoff?.lat, dropoff?.lng]);

  function recenter() {
    const map = mapRef.current;
    if (!map) return;
    const pts: L.LatLngExpression[] = [];
    if (valid(pickup)) pts.push([pickup.lat, pickup.lng]);
    if (valid(dropoff)) pts.push([dropoff.lat, dropoff.lng]);
    if (valid(driver)) pts.push([driver.lat, driver.lng]);
    if (pts.length >= 2) map.fitBounds(pts as L.LatLngBoundsExpression, { padding: [40, 40] });
  }

  if (!valid(dropoff) && !valid(pickup)) return null;

  return (
    <div className="space-y-1.5">
      <div className="relative rounded-xl overflow-hidden border border-border" style={{ height }}>
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
        <div className="absolute top-2 left-2 z-[400] flex items-center gap-1.5 bg-card/95 border border-border rounded-full px-2.5 py-1 shadow-sm">
          <span className={`w-2 h-2 rounded-full ${driver ? (connected ? 'bg-success animate-pulse' : 'bg-muted') : 'bg-muted'}`} />
          <span className="text-[11px] font-bold text-sub">
            {driver ? (connected ? 'Live' : 'Reconnecting…') : 'Awaiting location'}
          </span>
        </div>
        <button
          onClick={recenter}
          className="absolute bottom-2 right-2 z-[400] w-8 h-8 rounded-full bg-card/95 border border-border shadow-sm flex items-center justify-center text-text hover:border-muted"
          title="Recenter"
          type="button"
        >
          ⤢
        </button>
      </div>
      {valid(dropoff) && (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${dropoff.lat},${dropoff.lng}${valid(driver) ? `&waypoints=${driver.lat},${driver.lng}` : ''}`}
          target="_blank"
          rel="noreferrer"
          className="block text-center text-xs font-semibold text-info hover:underline"
        >
          Open in Google Maps
        </a>
      )}
    </div>
  );
}
