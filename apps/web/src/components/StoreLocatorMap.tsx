import { useEffect, useRef } from 'react';
import type { PickupPoint } from '@shared/index';
import 'leaflet/dist/leaflet.css';

/**
 * Store locator — plain Leaflet + OpenStreetMap tiles, no API key.
 * Lazy-loaded by the parent (React.lazy) so leaflet + its CSS stay out
 * of the main bundle. Uses divIcon markers to avoid bundler icon-path issues.
 */
export default function StoreLocatorMap({
  points,
  lang,
}: {
  points: PickupPoint[];
  lang: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current || points.length === 0) return;
    let cancelled = false;
    void (async () => {
      const L = await import('leaflet');
      if (cancelled || !containerRef.current) return;
      const map = L.map(containerRef.current, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
      const icon = L.divIcon({
        className: 'locator-pin',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      for (const p of points) {
        L.marker([p.lat, p.lng], { icon, title: p.name[lang] ?? p.name.bg })
          .addTo(map)
          .bindPopup(
            `<strong>${p.name[lang] ?? p.name.bg}</strong><br/>${p.address}, ${p.locality}` +
              (p.hours?.[lang] ? `<br/>${p.hours[lang]}` : '') +
              (p.phone ? `<br/>${p.phone}` : ''),
          );
      }
      mapRef.current = map;
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  return <div ref={containerRef} className="locator-map" />;
}
