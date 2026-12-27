import type { HotelPlace, ItineraryPlace, LatLngLiteral, TravelModeType } from '../types';

export const HCMC_CENTER: LatLngLiteral = { lat: 10.7769, lng: 106.7009 };

export const DAY_COLORS = [
  '#0f766e', // teal
  '#2563eb', // blue
  '#d97706', // amber
  '#dc2626', // red
  '#7c3aed', // violet
  '#db2777', // pink
  '#059669', // emerald
];

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(millis: number): string {
  if (!Number.isFinite(millis) || millis <= 0) return '—';
  const totalMinutes = Math.max(1, Math.round(millis / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function serializeLatLng(pt: LatLngLiteral | null | undefined): string {
  if (!pt) return '';
  return `${pt.lat.toFixed(6)},${pt.lng.toFixed(6)}`;
}

/** Haversine distance in meters. */
export function haversineMeters(a: LatLngLiteral, b: LatLngLiteral): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Reorders stops using greedy nearest-neighbor starting from the hotel (or first stop). */
export function suggestNearestOrder(
  hotel: HotelPlace | null,
  stops: ItineraryPlace[]
): ItineraryPlace[] {
  if (stops.length <= 1) return stops;
  const remaining = [...stops];
  const ordered: ItineraryPlace[] = [];
  let currentPos: LatLngLiteral = hotel ? hotel.location : remaining[0].location;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(currentPos, remaining[i].location);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    currentPos = next.location;
  }
  return ordered;
}

/** Builds a Google Maps multi-stop directions URL for opening on mobile / Grab planning. */
export function buildGoogleMapsDirectionsUrl(
  hotel: HotelPlace | null,
  stops: ItineraryPlace[],
  travelMode: TravelModeType,
  returnToHotel: boolean
): string | null {
  const points: LatLngLiteral[] = [];
  if (hotel) points.push(hotel.location);
  for (const stop of stops) {
    points.push(stop.location);
  }
  if (hotel && returnToHotel && stops.length > 0) {
    points.push(hotel.location);
  }
  if (points.length < 2) return null;

  const origin = serializeLatLng(points[0]);
  const destination = serializeLatLng(points[points.length - 1]);
  const waypoints = points.slice(1, -1).map(serializeLatLng);

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: travelMode === 'WALKING' ? 'walking' : 'driving',
  });
  if (waypoints.length > 0) {
    params.set('waypoints', waypoints.join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
