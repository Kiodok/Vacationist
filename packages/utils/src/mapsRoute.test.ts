import { describe, it, expect } from 'vitest';
import type { Activity } from '@vacationist/types';
import {
  extractStopQueryFromMapsUrl,
  resolveActivityStopQuery,
  getDayMapStops,
  buildGoogleMapsRouteUrl,
  buildAppleMapsRouteUrl,
  MAX_GOOGLE_MAPS_STOPS,
} from './mapsRoute';

function makeActivity(overrides: Partial<Activity>): Activity {
  return {
    id: 'a1',
    trip_id: 't1',
    title: 'Museum',
    description: null,
    category: null,
    cost_estimate: null,
    currency: 'EUR',
    activity_date: '2026-07-01',
    start_time: null,
    end_time: null,
    external_url: null,
    maps_url: null,
    link_preview: null,
    status: 'planned',
    voting_open: true,
    auto_close: false,
    blind_voting: false,
    votes_revealed_at: null,
    is_mystery: false,
    mystery_hint: null,
    mystery_reveal_date: null,
    mystery_reveal_time: null,
    mystery_revealed_at: null,
    reservation_required: false,
    documents_enabled: false,
    created_by: 'u1',
    created_at: '2026-06-01T10:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('extractStopQueryFromMapsUrl', () => {
  it('extracts place name from Google Maps /maps/place/ URLs', () => {
    expect(
      extractStopQueryFromMapsUrl('https://www.google.com/maps/place/Sagrada+Fam%C3%ADlia/@41.4036,2.1743,17z'),
    ).toBe('Sagrada Família');
  });

  it('extracts coordinates or query params from Google and Apple Maps', () => {
    expect(extractStopQueryFromMapsUrl('https://www.google.com/maps/search/?api=1&query=Park+Guell')).toBe('Park Guell');
    expect(extractStopQueryFromMapsUrl('https://maps.google.de/@48.1351,11.5820,14z')).toBe('48.1351,11.5820');
    expect(extractStopQueryFromMapsUrl('https://maps.apple.com/?q=Marienplatz+Munich')).toBe('Marienplatz Munich');
    expect(extractStopQueryFromMapsUrl('https://maps.apple.com/?ll=48.1371,11.5754')).toBe('48.1371,11.5754');
  });

  it('returns null for short redirect links or non-maps URLs', () => {
    expect(extractStopQueryFromMapsUrl('https://maps.app.goo.gl/abc123')).toBeNull();
    expect(extractStopQueryFromMapsUrl('https://example.com/place')).toBeNull();
    expect(extractStopQueryFromMapsUrl(null)).toBeNull();
  });
});

describe('resolveActivityStopQuery', () => {
  it('prefers extracted maps_url query and otherwise appends trip destination', () => {
    expect(resolveActivityStopQuery({ title: 'Church', maps_url: 'https://maps.apple.com/?q=Sagrada+Familia' }, 'Barcelona')).toBe('Sagrada Familia');
    expect(resolveActivityStopQuery({ title: 'Tapas Bar', maps_url: null }, 'Barcelona')).toBe('Tapas Bar, Barcelona');
    expect(resolveActivityStopQuery({ title: 'Barcelona Beach', maps_url: null }, 'Barcelona')).toBe('Barcelona Beach');
    expect(resolveActivityStopQuery({ title: 'Cafe', maps_url: null }, null)).toBe('Cafe');
  });
});

describe('getDayMapStops', () => {
  it('filters deleted, skipped, blocked, and other-date items and sorts timed before all-day', () => {
    const acts = [
      makeActivity({ id: 'allday', title: 'Stroll', start_time: null, created_at: '2026-06-01T08:00:00Z' }),
      makeActivity({ id: 'late', title: 'Dinner', start_time: '20:00:00' }),
      makeActivity({ id: 'early', title: 'Coffee', start_time: '09:00:00' }),
      makeActivity({ id: 'skipped', title: 'Skipped', status: 'skipped', start_time: '10:00:00' }),
      makeActivity({ id: 'blocked', title: 'Blocked', start_time: '11:00:00' }),
      makeActivity({ id: 'deleted', title: 'Deleted', deleted_at: '2026-06-02T00:00:00Z' }),
      makeActivity({ id: 'otherday', title: 'Tomorrow', activity_date: '2026-07-02' }),
    ];

    const stops = getDayMapStops(acts, '2026-07-01', new Set(['blocked']), 'Rome');
    expect(stops.map((s) => s.activityId)).toEqual(['early', 'late', 'allday']);
    expect(stops[0].query).toBe('Coffee, Rome');
  });

  it('excludes masked mystery activity IDs', () => {
    const a1 = makeActivity({ id: 'a1', title: 'Visible Cafe', start_time: '09:00:00' });
    const a2 = makeActivity({ id: 'm1', title: 'Secret Rooftop', start_time: '18:00:00', is_mystery: true });
    const stops = getDayMapStops([a1, a2], '2026-07-01', new Set(), 'Lisbon', new Set(['m1']));
    expect(stops).toHaveLength(1);
    expect(stops[0].activityId).toBe('a1');
  });
});

describe('buildGoogleMapsRouteUrl & buildAppleMapsRouteUrl', () => {
  it('returns null for zero stops', () => {
    expect(buildGoogleMapsRouteUrl([])).toBeNull();
    expect(buildAppleMapsRouteUrl([])).toBeNull();
  });

  it('builds single-stop search URLs', () => {
    const single = [{ activityId: '1', title: 'Colosseum', query: 'Colosseum, Rome' }];
    expect(buildGoogleMapsRouteUrl(single)?.url).toBe('https://www.google.com/maps/search/?api=1&query=Colosseum%2C%20Rome');
    expect(buildAppleMapsRouteUrl(single)?.url).toBe('https://maps.apple.com/?q=Colosseum%2C%20Rome');
  });

  it('builds multi-stop routes with and without current location', () => {
    const stops = [
      { activityId: '1', title: 'A', query: 'A' },
      { activityId: '2', title: 'B', query: 'B' },
      { activityId: '3', title: 'C', query: 'C' },
    ];
    expect(buildGoogleMapsRouteUrl(stops, { startFromCurrentLocation: true })?.url).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=C&waypoints=A%7CB',
    );
    expect(buildGoogleMapsRouteUrl(stops, { startFromCurrentLocation: false })?.url).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=A&destination=C&waypoints=B',
    );
    expect(buildAppleMapsRouteUrl(stops, { startFromCurrentLocation: true })?.url).toBe(
      'https://maps.apple.com/?saddr=Current+Location&daddr=A+to:B+to:C',
    );
    expect(buildAppleMapsRouteUrl(stops, { startFromCurrentLocation: false })?.url).toBe(
      'https://maps.apple.com/?saddr=A&daddr=B+to:C',
    );
  });

  it('truncates routes above MAX_GOOGLE_MAPS_STOPS and reports overflow count', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ activityId: String(i), title: `S${i}`, query: `S${i}` }));
    const g = buildGoogleMapsRouteUrl(many);
    const a = buildAppleMapsRouteUrl(many);
    expect(g?.includedCount).toBe(MAX_GOOGLE_MAPS_STOPS);
    expect(g?.truncatedCount).toBe(3);
    expect(a?.includedCount).toBe(MAX_GOOGLE_MAPS_STOPS);
    expect(a?.truncatedCount).toBe(3);
  });
});
