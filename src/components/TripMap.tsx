import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Maximize2 } from 'lucide-react';
import type {
  DayPlan,
  DistanceInfo,
  HotelPlace,
  ItineraryPlace,
  LatLngLiteral,
} from '../types';
import {
  HCMC_CENTER,
  formatDistance,
  formatDuration,
} from '../utils/hcmcHelpers';

interface TripMapProps {
  hotel: HotelPlace | null;
  days: DayPlan[];
  visiblePlaces: ItineraryPlace[];
  selectedDayId: string;
  selectedPlaceId: string | null;
  routePath: LatLngLiteral[];
  hotelDistances: Record<string, DistanceInfo>;
  onSelectPlace: (id: string | null) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function createPinIcon(label: string, color: string, isHotel: boolean, isSelected: boolean) {
  const classes = [
    'osm-pin',
    isHotel ? 'osm-pin--hotel' : '',
    isSelected ? 'osm-pin--selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return L.divIcon({
    className: 'osm-pin-wrapper',
    html: `<div class="${classes}" style="background-color:${color}">${escapeHtml(label)}</div>`,
    iconSize: isHotel ? [32, 32] : [28, 28],
    iconAnchor: isHotel ? [16, 16] : [14, 14],
    popupAnchor: [0, -14],
  });
}

export const TripMap: React.FC<TripMapProps> = ({
  hotel,
  days,
  visiblePlaces,
  selectedDayId,
  selectedPlaceId,
  routePath,
  hotelDistances,
  onSelectPlace,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Record<string, L.Marker>>({});
  const onSelectPlaceRef = useRef(onSelectPlace);
  const [fitNonce, setFitNonce] = useState(0);

  useEffect(() => {
    onSelectPlaceRef.current = onSelectPlace;
  }, [onSelectPlace]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [HCMC_CENTER.lat, HCMC_CENTER.lng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);

    const routeLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    map.on('click', () => {
      onSelectPlaceRef.current(null);
    });

    mapRef.current = map;
    routeLayerRef.current = routeLayer;
    markersLayerRef.current = markersLayer;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Render Hotel + Place markers
  useEffect(() => {
    const markersLayer = markersLayerRef.current;
    if (!markersLayer) return;

    markersLayer.clearLayers();
    markerByIdRef.current = {};

    const dayColorById: Record<string, string> = {};
    for (const d of days) dayColorById[d.id] = d.color;

    const isSpecificDay = selectedDayId !== 'all' && selectedDayId !== 'unassigned';

    if (hotel) {
      const hotelMarker = L.marker([hotel.location.lat, hotel.location.lng], {
        icon: createPinIcon('H', '#f59e0b', true, false),
        zIndexOffset: 1100,
      });

      const linkHtml = hotel.googleMapsURI
        ? `<a href="${escapeHtml(hotel.googleMapsURI)}" target="_blank" rel="noreferrer" class="info-card__link">Open in Google Maps</a>`
        : '';

      hotelMarker.bindPopup(
        `<div class="info-card">
          <div class="info-card__tag info-card__tag--hotel">Hotel Base</div>
          <h3 class="info-card__title">${escapeHtml(hotel.name)}</h3>
          <p class="info-card__address">${escapeHtml(hotel.address)}</p>
          ${linkHtml}
        </div>`
      );

      hotelMarker.on('click', () => {
        onSelectPlaceRef.current(null);
      });

      hotelMarker.addTo(markersLayer);
    }

    visiblePlaces.forEach((place, idx) => {
      const pinColor =
        place.dayId === 'unassigned'
          ? '#64748b'
          : (dayColorById[place.dayId] ?? '#2563eb');
      const label = isSpecificDay ? String(idx + 1) : '•';
      const isSelected = selectedPlaceId === place.id;

      const marker = L.marker([place.location.lat, place.location.lng], {
        icon: createPinIcon(label, pinColor, false, isSelected),
        zIndexOffset: isSelected ? 1000 : idx + 1,
      });

      const dist = hotel ? hotelDistances[place.id] : undefined;
      const distHtml = dist
        ? `<p class="info-card__dist">From hotel: <strong>${escapeHtml(
            formatDistance(dist.distanceMeters)
          )}</strong> · ${escapeHtml(formatDuration(dist.durationMillis))}</p>`
        : '';

      const noteHtml = place.notes
        ? `<p class="info-card__note">Note: ${escapeHtml(place.notes)}</p>`
        : '';

      const linkHtml = place.googleMapsURI
        ? `<a href="${escapeHtml(place.googleMapsURI)}" target="_blank" rel="noreferrer" class="info-card__link">Open in Google Maps</a>`
        : '';

      marker.bindPopup(
        `<div class="info-card">
          <h3 class="info-card__title">${escapeHtml(place.name)}</h3>
          <p class="info-card__address">${escapeHtml(place.address)}</p>
          ${distHtml}
          ${noteHtml}
          ${linkHtml}
        </div>`
      );

      marker.on('click', () => {
        onSelectPlaceRef.current(place.id);
      });

      marker.addTo(markersLayer);
      markerByIdRef.current[place.id] = marker;
    });
  }, [hotel, days, visiblePlaces, selectedDayId, selectedPlaceId, hotelDistances]);

  // Open popup & gently pan when a place is selected from the sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlaceId) return;
    const marker = markerByIdRef.current[selectedPlaceId];
    if (marker) {
      map.panTo(marker.getLatLng(), { animate: true });
      marker.openPopup();
    }
  }, [selectedPlaceId]);

  // Render active day's OSRM route polyline
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const map = mapRef.current;
    if (!routeLayer || !map) return;

    routeLayer.clearLayers();
    if (routePath.length < 2) return;

    const activeDay = days.find((d) => d.id === selectedDayId);
    const color = activeDay?.color ?? '#2563eb';

    const polyline = L.polyline(
      routePath.map((p) => [p.lat, p.lng] as [number, number]),
      {
        color,
        weight: 5,
        opacity: 0.85,
        lineJoin: 'round',
      }
    );
    polyline.addTo(routeLayer);
    map.fitBounds(polyline.getBounds(), { padding: [48, 48] });
  }, [routePath, days, selectedDayId]);

  // Auto-center when hotel is set and no route polyline is drawn yet
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hotel || routePath.length >= 2) return;
    if (visiblePlaces.length === 0) {
      map.setView([hotel.location.lat, hotel.location.lng], 15, { animate: true });
    }
  }, [hotel, visiblePlaces.length, routePath.length]);

  // Fit map bounds when Fit Pins is clicked
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitNonce === 0) return;

    const latLngs: Array<[number, number]> = [
      ...(hotel ? [[hotel.location.lat, hotel.location.lng] as [number, number]] : []),
      ...visiblePlaces.map((p) => [p.location.lat, p.location.lng] as [number, number]),
    ];

    if (latLngs.length === 0) {
      map.setView([HCMC_CENTER.lat, HCMC_CENTER.lng], 13);
    } else if (latLngs.length === 1) {
      map.setView(latLngs[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [56, 56] });
    }
  }, [fitNonce, hotel, visiblePlaces]);

  return (
    <div className="map-pane">
      <div className="map-floating-controls">
        <button
          type="button"
          className="btn btn--secondary btn--sm shadow-btn"
          onClick={() => setFitNonce((n) => n + 1)}
          title="Fit map to visible pins"
        >
          <Maximize2 size={14} aria-hidden="true" />
          Fit Pins
        </button>
      </div>
      <div ref={containerRef} className="leaflet-container-root" />
    </div>
  );
};
