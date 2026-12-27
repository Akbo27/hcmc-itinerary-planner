import type { LatLngLiteral } from '../types';
import { HCMC_CENTER } from '../utils/hcmcHelpers';

export interface ResolvedPlaceResult {
  placeId: string;
  name: string;
  address: string;
  location: LatLngLiteral;
  googleMapsURI: string;
}

export function buildGoogleMapsPlaceUrl(lat: number, lng: number, name?: string): string {
  const query = name ? `${name} @${lat.toFixed(6)},${lng.toFixed(6)}` : `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Parses raw coordinates ("10.7725, 106.6980") or Google Maps share URLs
 * containing @lat,lng, ?q=lat,lng, or !3dlat!4dlng.
 */
export function parseDirectLocationInput(raw: string): ResolvedPlaceResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Raw "lat, lng"
  const coordMatch = trimmed.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return {
        placeId: `coords:${lat.toFixed(6)},${lng.toFixed(6)}`,
        name: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        address: 'Custom coordinates',
        location: { lat, lng },
        googleMapsURI: buildGoogleMapsPlaceUrl(lat, lng),
      };
    }
  }

  // 2. Google Maps URL
  if (/google\.[a-z.]+\/maps|maps\.google\.com|maps\.app\.goo\.gl/i.test(trimmed)) {
    const bangMatch = trimmed.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    const atMatch = trimmed.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    const qMatch = trimmed.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
    const coords = bangMatch ?? atMatch ?? qMatch;

    if (coords) {
      const lat = Number(coords[1]);
      const lng = Number(coords[2]);
      if (isValidLatLng(lat, lng)) {
        const placeNameMatch = trimmed.match(/\/maps\/place\/([^/@?]+)/);
        const decodedName = placeNameMatch
          ? decodeURIComponent(placeNameMatch[1].replace(/\+/g, ' '))
          : `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;

        return {
          placeId: `gmap:${lat.toFixed(6)},${lng.toFixed(6)}`,
          name: decodedName,
          address: 'Imported from Google Maps link',
          location: { lat, lng },
          googleMapsURI: buildGoogleMapsPlaceUrl(lat, lng, decodedName),
        };
      }
    }

    // Handle resolved maps.google.com/?q=Place+Name,+Address or ?daddr=...
    try {
      const parsedUrl = new URL(trimmed);
      const queryText = parsedUrl.searchParams.get('q') ?? parsedUrl.searchParams.get('daddr');
      if (queryText && !/^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(queryText.trim())) {
        return null; // Caller will resolve queryText via searchOsmPlaces
      }
    } catch {
      // Ignore malformed URL
    }
  }

  return null;
}

function extractQueryFromGmapsUrl(rawUrl: string): string | null {
  try {
    const parsedUrl = new URL(rawUrl);
    const q = parsedUrl.searchParams.get('q') ?? parsedUrl.searchParams.get('daddr');
    if (q && q.trim()) return q.trim();
  } catch {
    // Ignore
  }
  return null;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    suburb?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

interface NominatimItem {
  place_id?: number;
  osm_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
}

function formatPhotonAddress(p: NonNullable<PhotonFeature['properties']>): string {
  const streetPart = [p.housenumber, p.street].filter(Boolean).join(' ');
  const areaPart = p.district ?? p.suburb ?? p.city ?? p.state;
  const parts = [streetPart, areaPart, p.country].filter(Boolean);
  return parts.join(', ') || 'Ho Chi Minh City, Vietnam';
}

async function searchPhoton(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<ResolvedPlaceResult[]> {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('lat', String(HCMC_CENTER.lat));
  url.searchParams.set('lon', String(HCMC_CENTER.lng));
  url.searchParams.set('limit', String(Math.max(limit * 2, 8)));
  url.searchParams.set('lang', 'en');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) throw new Error(`Photon search failed (${res.status})`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const features = data.features ?? [];

  const vnFirst = [
    ...features.filter((f) => f.properties?.countrycode?.toUpperCase() === 'VN'),
    ...features.filter((f) => f.properties?.countrycode?.toUpperCase() !== 'VN'),
  ];

  const mapped: ResolvedPlaceResult[] = [];
  const seen: Record<string, boolean> = {};

  for (const f of vnFirst) {
    const coords = f.geometry?.coordinates;
    const props = f.properties;
    if (!coords || coords.length < 2 || !props) continue;
    const [lng, lat] = coords;
    if (!isValidLatLng(lat, lng)) continue;

    const name = props.name ?? props.street ?? query;
    const address = formatPhotonAddress(props);
    const dedupeKey = `${name.toLowerCase()}@${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seen[dedupeKey]) continue;
    seen[dedupeKey] = true;

    mapped.push({
      placeId: `osm:${props.osm_type ?? 'N'}${props.osm_id ?? dedupeKey}`,
      name,
      address,
      location: { lat, lng },
      googleMapsURI: buildGoogleMapsPlaceUrl(lat, lng, name),
    });

    if (mapped.length >= limit) break;
  }

  return mapped;
}

async function searchNominatim(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<ResolvedPlaceResult[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('countrycodes', 'vn');
  url.searchParams.set('viewbox', '106.35,11.15,107.05,10.35');
  url.searchParams.set('limit', String(limit));

  const res = await fetch(url.toString(), {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Nominatim search failed (${res.status})`);
  const items = (await res.json()) as NominatimItem[];

  return items
    .map((item) => {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!isValidLatLng(lat, lng)) return null;
      const firstSegment = item.display_name.split(',')[0]?.trim();
      const name = item.name?.trim() || firstSegment || query;
      return {
        placeId: `nom:${item.place_id ?? item.osm_id ?? `${lat},${lng}`}`,
        name,
        address: item.display_name,
        location: { lat, lng },
        googleMapsURI: buildGoogleMapsPlaceUrl(lat, lng, name),
      };
    })
    .filter((x): x is ResolvedPlaceResult => x !== null);
}

/**
 * Searches OpenStreetMap (Photon primary, Nominatim fallback), plus direct
 * coordinate / Google Maps URL parsing.
 */
export async function searchOsmPlaces(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<ResolvedPlaceResult[]> {
  const direct = parseDirectLocationInput(query);
  if (direct) return [direct];

  const trimmed = query.trim();
  if (!trimmed) return [];

  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(trimmed)) {
    try {
      const res = await fetch(
        `/api/resolve-gmaps?url=${encodeURIComponent(trimmed)}`,
        { signal }
      );
      if (res.ok) {
        const data = (await res.json()) as { resolvedUrl?: string };
        if (data.resolvedUrl) {
          const directResolved = parseDirectLocationInput(data.resolvedUrl);
          if (directResolved) return [directResolved];
          const extracted = extractQueryFromGmapsUrl(data.resolvedUrl);
          if (extracted) {
            return searchOsmPlaces(extracted, limit, signal);
          }
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
    throw new Error(
      'Could not expand short Google Maps link — paste the place name or full @lat,lng URL.'
    );
  }

  const gmapsQuery = extractQueryFromGmapsUrl(trimmed);
  if (gmapsQuery) {
    return searchOsmPlaces(gmapsQuery, limit, signal);
  }

  try {
    const photonResults = await searchPhoton(trimmed, limit, signal);
    if (photonResults.length > 0) return photonResults;
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  return searchNominatim(trimmed, limit, signal);
}

/**
 * Resolves a pasted line from the Bulk Paste box, biasing plain place names
 * toward Ho Chi Minh City, Vietnam.
 */
export async function resolvePastedPlace(
  query: string,
  signal?: AbortSignal
): Promise<ResolvedPlaceResult | null> {
  const direct = parseDirectLocationInput(query);
  if (direct) return direct;

  const hasCity = /ho chi minh|saigon|hcmc|vietnam|quận|district/i.test(query);
  const biasedQuery = hasCity ? query : `${query}, Ho Chi Minh City`;

  const firstTry = await searchOsmPlaces(biasedQuery, 3, signal);
  if (firstTry.length > 0) return firstTry[0];

  if (hasCity) return null;
  const fallbackTry = await searchOsmPlaces(query, 3, signal);
  return fallbackTry[0] ?? null;
}
