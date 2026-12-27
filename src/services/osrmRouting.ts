import type { DistanceInfo, LatLngLiteral, RouteLegInfo, TravelModeType } from '../types';
import { haversineMeters } from '../utils/hcmcHelpers';

export interface OsrmRouteResult {
  path: LatLngLiteral[];
  totalDistanceMeters: number;
  totalDurationMillis: number;
  legs: RouteLegInfo[];
  isEstimate: boolean;
}

interface OsrmRouteResponse {
  code: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: { coordinates?: Array<[number, number]> };
    legs?: Array<{ distance: number; duration: number }>;
  }>;
}

interface OsrmTableResponse {
  code: string;
  distances?: Array<Array<number | null>>;
  durations?: Array<Array<number | null>>;
}

function estimateDurationMillis(distanceMeters: number, mode: TravelModeType): number {
  // Practical HCMC speeds: ~22 km/h driving (traffic), ~4.5 km/h walking
  const metersPerSecond = mode === 'WALKING' ? 1.25 : 6.1;
  return Math.round((distanceMeters / metersPerSecond) * 1000);
}

function buildFallbackRoute(
  waypoints: Array<{ label: string; location: LatLngLiteral }>,
  mode: TravelModeType
): OsrmRouteResult {
  const legs: RouteLegInfo[] = [];
  let totalDist = 0;
  let totalDur = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const d = haversineMeters(waypoints[i].location, waypoints[i + 1].location);
    const dur = estimateDurationMillis(d, mode);
    totalDist += d;
    totalDur += dur;
    legs.push({
      fromLabel: waypoints[i].label,
      toLabel: waypoints[i + 1].label,
      distanceMeters: d,
      durationMillis: dur,
    });
  }

  return {
    path: waypoints.map((w) => w.location),
    totalDistanceMeters: totalDist,
    totalDurationMillis: totalDur,
    legs,
    isEstimate: true,
  };
}

function getRouteEndpoints(mode: TravelModeType): string[] {
  if (mode === 'WALKING') {
    return [
      'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
      'https://router.project-osrm.org/route/v1/foot',
    ];
  }
  return [
    'https://routing.openstreetmap.de/routed-car/route/v1/driving',
    'https://router.project-osrm.org/route/v1/driving',
  ];
}

function getTableEndpoints(mode: TravelModeType): string[] {
  if (mode === 'WALKING') {
    return [
      'https://routing.openstreetmap.de/routed-foot/table/v1/foot',
      'https://router.project-osrm.org/table/v1/foot',
    ];
  }
  return [
    'https://routing.openstreetmap.de/routed-car/table/v1/driving',
    'https://router.project-osrm.org/table/v1/driving',
  ];
}

export async function fetchOsrmRoute(
  waypoints: Array<{ label: string; location: LatLngLiteral }>,
  mode: TravelModeType,
  signal?: AbortSignal
): Promise<OsrmRouteResult> {
  if (waypoints.length < 2) {
    return {
      path: [],
      totalDistanceMeters: 0,
      totalDurationMillis: 0,
      legs: [],
      isEstimate: false,
    };
  }

  const coordsStr = waypoints
    .map((w) => `${w.location.lng.toFixed(6)},${w.location.lat.toFixed(6)}`)
    .join(';');

  for (const base of getRouteEndpoints(mode)) {
    try {
      const url = `${base}/${coordsStr}?overview=full&geometries=geojson&steps=false`;
      const res = await fetch(url, { signal });
      if (!res.ok) continue;
      const data = (await res.json()) as OsrmRouteResponse;
      const route = data.routes?.[0];
      if (data.code !== 'Ok' || !route) continue;

      const rawCoords = route.geometry?.coordinates ?? [];
      const path: LatLngLiteral[] = rawCoords.map(([lng, lat]) => ({ lat, lng }));
      const legs: RouteLegInfo[] = (route.legs ?? []).map((leg, idx) => ({
        fromLabel: waypoints[idx]?.label ?? `Stop ${idx}`,
        toLabel: waypoints[idx + 1]?.label ?? `Stop ${idx + 1}`,
        distanceMeters: leg.distance ?? 0,
        durationMillis: (leg.duration ?? 0) * 1000,
      }));

      return {
        path: path.length >= 2 ? path : waypoints.map((w) => w.location),
        totalDistanceMeters: route.distance ?? 0,
        totalDurationMillis: (route.duration ?? 0) * 1000,
        legs,
        isEstimate: false,
      };
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  return buildFallbackRoute(waypoints, mode);
}

export async function fetchOsrmHotelMatrix(
  hotelLocation: LatLngLiteral,
  destinations: Array<{ id: string; location: LatLngLiteral }>,
  mode: TravelModeType,
  signal?: AbortSignal
): Promise<Record<string, DistanceInfo>> {
  const result: Record<string, DistanceInfo> = {};
  if (destinations.length === 0) return result;

  const allPoints = [hotelLocation, ...destinations.map((d) => d.location)];
  const coordsStr = allPoints
    .map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`)
    .join(';');
  const destIndices = destinations.map((_, i) => i + 1).join(';');

  for (const base of getTableEndpoints(mode)) {
    try {
      const url = `${base}/${coordsStr}?sources=0&destinations=${destIndices}&annotations=distance,duration`;
      const res = await fetch(url, { signal });
      if (!res.ok) continue;
      const data = (await res.json()) as OsrmTableResponse;
      if (data.code !== 'Ok') continue;

      const distRow = data.distances?.[0];
      const durRow = data.durations?.[0];
      if (!distRow || !durRow) continue;

      destinations.forEach((dest, idx) => {
        const d = distRow[idx];
        const t = durRow[idx];
        if (typeof d === 'number' && typeof t === 'number') {
          result[dest.id] = {
            distanceMeters: d,
            durationMillis: t * 1000,
          };
        }
      });
      return result;
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }

  // Fallback to Haversine road estimate
  for (const dest of destinations) {
    const d = haversineMeters(hotelLocation, dest.location);
    result[dest.id] = {
      distanceMeters: d,
      durationMillis: estimateDurationMillis(d, mode),
    };
  }
  return result;
}
