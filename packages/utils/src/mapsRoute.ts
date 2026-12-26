import type { Activity } from '@vacationist/types';

export const MAX_GOOGLE_MAPS_STOPS = 10;
export const MAX_APPLE_MAPS_STOPS = 10;

export interface DayMapStop {
  activityId: string;
  title: string;
  query: string;
}

export interface MapsRouteResult {
  url: string;
  includedCount: number;
  truncatedCount: number;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replaceAll('+', ' ')).trim();
  } catch {
    return value.replaceAll('+', ' ').trim();
  }
}

function isShortRedirectMapsHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'maps.app.goo.gl' || h === 'goo.gl';
}

/**
 * Best-effort extraction of a place name, address, or lat/lng coordinate pair
 * from a full Google Maps or Apple Maps URL. Returns null for opaque short
 * links (e.g. `maps.app.goo.gl/...`) or unrecognized URLs.
 */
export function extractStopQueryFromMapsUrl(mapsUrl: string | null | undefined): string | null {
  if (!mapsUrl || !mapsUrl.startsWith('https://')) return null;

  let parsed: URL;
  try {
    parsed = new URL(mapsUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (isShortRedirectMapsHost(host)) return null;

  // Apple Maps URLs
  if (host === 'maps.apple.com' || host.endsWith('.maps.apple.com')) {
    const q = parsed.searchParams.get('q');
    if (q && q.trim()) return safeDecode(q);
    const address = parsed.searchParams.get('address');
    if (address && address.trim()) return safeDecode(address);
    const daddr = parsed.searchParams.get('daddr');
    if (daddr && daddr.trim()) return safeDecode(daddr);
    const ll = parsed.searchParams.get('ll');
    if (ll && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(ll.trim())) return ll.trim();
    return null;
  }

  // Google Maps URLs
  const isGoogleMaps =
    host === 'google.com' ||
    host.endsWith('.google.com') ||
    /^maps\.google\.[a-z.]+$/.test(host) ||
    /^www\.google\.[a-z.]+$/.test(host);
  if (!isGoogleMaps) return null;

  const queryParam =
    parsed.searchParams.get('query') ??
    parsed.searchParams.get('q') ??
    parsed.searchParams.get('destination') ??
    parsed.searchParams.get('daddr');
  if (queryParam && queryParam.trim()) {
    return safeDecode(queryParam);
  }

  // /maps/place/<Place+Name>/...
  const placeMatch = /\/maps\/place\/([^/]+)/i.exec(parsed.pathname);
  if (placeMatch?.[1]) {
    const decoded = safeDecode(placeMatch[1]);
    if (decoded) return decoded;
  }

  // /maps/search/<Query>/...
  const searchMatch = /\/maps\/search\/([^/]+)/i.exec(parsed.pathname);
  if (searchMatch?.[1]) {
    const decoded = safeDecode(searchMatch[1]);
    if (decoded) return decoded;
  }

  // /@lat,lng,zoom
  const coordMatch = /\/@(-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?)/.exec(parsed.pathname);
  if (coordMatch?.[1]) {
    return coordMatch[1];
  }

  return null;
}

export function resolveActivityStopQuery(
  activity: Pick<Activity, 'title' | 'maps_url'>,
  destinationName?: string | null,
): string {
  const fromUrl = extractStopQueryFromMapsUrl(activity.maps_url);
  if (fromUrl) return fromUrl;

  const title = activity.title.trim();
  const dest = destinationName?.trim();
  if (dest && !title.toLowerCase().includes(dest.toLowerCase())) {
    return `${title}, ${dest}`;
  }
  return title;
}

/**
 * Returns a day's stops in chronological order (timed activities ascending,
 * then all-day activities), excluding deleted, skipped, and blocked items.
 */
export function getDayMapStops(
  activities: Activity[],
  dateStr: string,
  blockedActivityIds: Set<string>,
  destinationName?: string | null,
  maskedActivityIds?: Set<string>,
): DayMapStop[] {
  const eligible = activities.filter(
    (a) =>
      !a.deleted_at &&
      a.activity_date === dateStr &&
      a.status !== 'skipped' &&
      !blockedActivityIds.has(a.id) &&
      !(maskedActivityIds?.has(a.id) ?? false),
  );

  eligible.sort((a, b) => {
    const aTimed = a.start_time != null;
    const bTimed = b.start_time != null;
    if (aTimed && !bTimed) return -1;
    if (!aTimed && bTimed) return 1;
    if (aTimed && bTimed && a.start_time !== b.start_time) {
      return a.start_time!.localeCompare(b.start_time!);
    }
    if (a.created_at !== b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
    return a.id.localeCompare(b.id);
  });

  return eligible.map((a) => ({
    activityId: a.id,
    title: a.title,
    query: resolveActivityStopQuery(a, destinationName),
  }));
}

export function buildGoogleMapsRouteUrl(
  stops: DayMapStop[],
  options?: { startFromCurrentLocation?: boolean },
): MapsRouteResult | null {
  if (stops.length === 0) return null;

  if (stops.length === 1) {
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stops[0].query)}`,
      includedCount: 1,
      truncatedCount: 0,
    };
  }

  const sliced = stops.slice(0, MAX_GOOGLE_MAPS_STOPS);
  const truncatedCount = Math.max(0, stops.length - sliced.length);
  const destination = sliced[sliced.length - 1].query;
  const params: string[] = ['api=1'];

  if (options?.startFromCurrentLocation) {
    const waypoints = sliced.slice(0, -1).map((s) => s.query);
    params.push(`destination=${encodeURIComponent(destination)}`);
    if (waypoints.length > 0) {
      params.push(`waypoints=${encodeURIComponent(waypoints.join('|'))}`);
    }
  } else {
    const origin = sliced[0].query;
    const waypoints = sliced.slice(1, -1).map((s) => s.query);
    params.push(`origin=${encodeURIComponent(origin)}`);
    params.push(`destination=${encodeURIComponent(destination)}`);
    if (waypoints.length > 0) {
      params.push(`waypoints=${encodeURIComponent(waypoints.join('|'))}`);
    }
  }

  return {
    url: `https://www.google.com/maps/dir/?${params.join('&')}`,
    includedCount: sliced.length,
    truncatedCount,
  };
}

export function buildAppleMapsRouteUrl(
  stops: DayMapStop[],
  options?: { startFromCurrentLocation?: boolean },
): MapsRouteResult | null {
  if (stops.length === 0) return null;

  if (stops.length === 1) {
    return {
      url: `https://maps.apple.com/?q=${encodeURIComponent(stops[0].query)}`,
      includedCount: 1,
      truncatedCount: 0,
    };
  }

  const sliced = stops.slice(0, MAX_APPLE_MAPS_STOPS);
  const truncatedCount = Math.max(0, stops.length - sliced.length);

  if (options?.startFromCurrentLocation) {
    const daddr = sliced.map((s) => encodeURIComponent(s.query)).join('+to:');
    return {
      url: `https://maps.apple.com/?saddr=Current+Location&daddr=${daddr}`,
      includedCount: sliced.length,
      truncatedCount,
    };
  }

  const saddr = encodeURIComponent(sliced[0].query);
  const daddr = sliced.slice(1).map((s) => encodeURIComponent(s.query)).join('+to:');
  return {
    url: `https://maps.apple.com/?saddr=${saddr}&daddr=${daddr}`,
    includedCount: sliced.length,
    truncatedCount,
  };
}
