import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, ExternalLink, Compass } from 'lucide-react';
import { School } from '../../types/sipma';

interface Props {
  school: School;
  heightClass?: string;
}

export const SchoolMiniLocationMap: React.FC<Props> = ({ school, heightClass = 'h-44' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const [tileError, setTileError] = useState(false);

  const lat = Number(school.latitude);
  const lng = Number(school.longitude);
  const radiusKm = Number(school.zoning_radius_km || school.radius_zonasi_km || 1) || 1;
  const hasValidCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (lat !== 0 || lng !== 0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !hasValidCoords) return;

    // Clean up any stale Leaflet instance attached to the container
    if (mapRef.current) {
      try {
        mapRef.current.remove();
      } catch {
        // ignore cleanup errors
      }
      mapRef.current = null;
    }
    if ((el as any)._leaflet_id) {
      delete (el as any)._leaflet_id;
    }

    let map: L.Map;
    try {
      map = L.map(el, {
        center: [lat, lng],
        zoom: 14,
        zoomControl: true,
        attributionControl: false,
        scrollWheelZoom: false,
      });
    } catch {
      return;
    }

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    });
    tileLayer.on('tileerror', () => {
      setTileError(true);
    });
    tileLayer.on('tileload', () => {
      setTileError(false);
    });
    tileLayer.addTo(map);

    const madrasahIcon = L.divIcon({
      className: 'sipma-mini-school-pin',
      html: `
        <div class="relative flex items-center justify-center">
          <div style="width:32px;height:32px;border-radius:9999px;background:#065f46;border:2px solid #fcd34d;box-shadow:0 4px 10px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#ffffff;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 8-4 8 4"/><path d="m18 10 4 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8l4-2"/><path d="M14 22v-4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v4"/><path d="M18 5v17"/><path d="M6 5v17"/></svg>
          </div>
        </div>
      `,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const marker = L.marker([lat, lng], { icon: madrasahIcon }).addTo(map);
    marker.bindPopup(
      `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;line-height:1.4;min-width:160px;">
        <strong style="color:#064e3b;display:block;margin-bottom:2px;">${(school.school_name || 'Madrasah').replace(/</g, '&lt;')}</strong>
        <span style="color:#475569;">Radius Zonasi: <b>${radiusKm} km</b></span>
      </div>`
    );

    const circle = L.circle([lat, lng], {
      radius: radiusKm * 1000,
      color: '#047857',
      fillColor: '#10b981',
      fillOpacity: 0.14,
      weight: 1.5,
    }).addTo(map);

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    const timer = window.setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {
        // ignore
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      try {
        map.remove();
      } catch {
        // ignore
      }
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
      if (el && (el as any)._leaflet_id) {
        delete (el as any)._leaflet_id;
      }
    };
  }, [school.school_id, hasValidCoords]);

  // Synchronize live changes to coordinates, radius, or school name without recreating map
  useEffect(() => {
    if (!hasValidCoords || !mapRef.current) return;
    try {
      mapRef.current.setView([lat, lng], mapRef.current.getZoom() || 14);
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
        markerRef.current.setPopupContent(
          `<div style="font-family:'Plus Jakarta Sans',sans-serif;font-size:11px;line-height:1.4;min-width:160px;">
            <strong style="color:#064e3b;display:block;margin-bottom:2px;">${(school.school_name || 'Madrasah').replace(/</g, '&lt;')}</strong>
            <span style="color:#475569;">Radius Zonasi: <b>${radiusKm} km</b></span>
          </div>`
        );
      }
      if (circleRef.current) {
        circleRef.current.setLatLng([lat, lng]);
        circleRef.current.setRadius(radiusKm * 1000);
      }
    } catch {
      // ignore
    }
  }, [lat, lng, radiusKm, school.school_name, hasValidCoords]);

  if (!hasValidCoords) {
    return (
      <div className="h-40 w-full rounded-lg bg-[#FAFBF9] border border-slate-200 dark:border-slate-800/80 flex flex-col items-center justify-center p-4 text-center gap-1.5">
        <MapPin className="w-5 h-5 text-emerald-800 dark:text-emerald-300" />
        <div className="text-xs font-semibold text-slate-900 dark:text-white">Peta Lokasi Belum Diatur</div>
        <div className="text-[11px] text-slate-600 dark:text-white">
          Koordinat akan tampil otomatis setelah diatur oleh Admin Madrasah/Pusat.
        </div>
      </div>
    );
  }

  const googleMapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

  return (
    <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 bg-[#FAFBF9] isolate z-0`}>
      <div ref={containerRef} className="w-full h-full z-0" aria-label={`Peta lokasi ${school.school_name}`} />

      {tileError && (
        <div className="absolute inset-0 bg-[#FAFBF9]/95 flex flex-col items-center justify-center p-3 text-center gap-1 pointer-events-none z-10">
          <Compass className="w-5 h-5 text-emerald-800 dark:text-emerald-300" />
          <span className="text-[11px] font-semibold text-slate-900 dark:text-white">{school.school_name}</span>
          <span className="text-[10px] font-mono text-slate-700 dark:text-white tabular-nums">
            {lat.toFixed(5)}, {lng.toFixed(5)}
          </span>
        </div>
      )}

      {/* Bottom coordinate & Google Maps overlay bar with high contrast */}
      <div className="absolute bottom-2 left-2 right-2 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="px-2 py-1 rounded-md bg-[#053b2e]/95 text-white border border-white/15 text-[10px] font-mono tabular-nums truncate shadow-xs pointer-events-auto">
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </div>
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#111c2d] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-800/80 text-[10px] font-semibold shadow-xs transition-colors shrink-0 pointer-events-auto"
          title="Lihat lokasi madrasah di Google Maps"
        >
          <span>Buka Peta</span>
          <ExternalLink className="w-3 h-3 text-emerald-800 dark:text-emerald-300" />
        </a>
      </div>
    </div>
  );
};
