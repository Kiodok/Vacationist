import { describe, it, expect, beforeAll } from 'vitest';
import { initDayjs } from '@vacationist/utils';
import type { Activity, Accommodation } from '@vacationist/types';
import { buildVoteCardData, buildWhatsAppShareMessage } from './voteCardData';

beforeAll(() => initDayjs());

function makeActivity(overrides: Partial<Activity> & Pick<Activity, 'id' | 'title'>): Activity {
  return {
    trip_id: 't1',
    description: null,
    category: null,
    cost_estimate: null,
    currency: 'EUR',
    activity_date: '2099-08-12',
    start_time: '10:00:00',
    end_time: null,
    external_url: null,
    maps_url: null,
    link_preview: null,
    status: 'planned',
    voting_open: true,
    auto_close: false,
    blind_voting: false,
    votes_revealed_at: null,
    voting_closes_at: null,
    is_mystery: false,
    mystery_hint: null,
    mystery_reveal_date: null,
    mystery_reveal_time: null,
    mystery_revealed_at: null,
    reservation_required: false,
    documents_enabled: false,
    created_by: 'u1',
    created_at: '2026-07-01T00:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

function makeAccommodation(overrides: Partial<Accommodation> & Pick<Accommodation, 'id' | 'title'>): Accommodation {
  return {
    trip_id: 't1',
    description: null,
    price_total: 450,
    currency: 'EUR',
    is_business: false,
    external_url: null,
    maps_url: null,
    link_preview: null,
    notes: null,
    status: 'suggested',
    voting_open: true,
    auto_close: false,
    blind_voting: false,
    votes_revealed_at: null,
    voting_closes_at: null,
    check_in_date: null,
    check_out_date: null,
    created_by: 'u1',
    created_at: '2026-07-01T00:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('buildVoteCardData', () => {
  it('masks blind votes and excludes unrevealed mystery activities for non-organizers', () => {
    const data = buildVoteCardData({
      tripTitle: 'Lisbon',
      startDate: '2026-08-10',
      endDate: '2026-08-14',
      memberCount: 5,
      accommodations: [
        makeAccommodation({ id: 'acc1', title: 'Alfama Loft', blind_voting: true }),
        makeAccommodation({ id: 'acc2', title: 'Closed Stay', voting_open: false }),
      ],
      activities: [
        makeActivity({ id: 'a1', title: 'Tram 28' }),
        makeActivity({ id: 'm1', title: 'Secret Dinner', is_mystery: true, voting_open: true }),
      ],
      activityVotes: [
        { id: 'v1', trip_id: 't1', activity_id: 'a1', user_id: 'u1', vote: 'must_do', created_at: '' },
      ],
      accommodationVotesById: {
        acc1: [{ id: 'av1', trip_id: 't1', accommodation_id: 'acc1', user_id: 'u1', vote: 'group_blocker', created_at: '' }],
      },
      blindVoteCounts: [{ entity_type: 'accommodation', entity_id: 'acc1', vote_count: 3 }],
      format: 'square',
      currentUserId: 'other-user',
      joinBadgeText: 'vacationist.app/join',
      now: new Date(2026, 7, 1, 10, 0),
    });

    expect(data.totalOpenVotes).toBe(2);
    expect(data.items[0]).toMatchObject({
      id: 'acc1',
      isBlindHidden: true,
      votedCount: 3,
      topVoteLabel: null,
    });
    expect(data.items[1]).toMatchObject({
      id: 'a1',
      isBlindHidden: false,
      votedCount: 1,
      topVoteLabel: 'must_do',
    });
  });

  it('caps square format to 4 items and reports overflowCount', () => {
    const activities = Array.from({ length: 6 }, (_, i) => makeActivity({ id: `a${i}`, title: `Act ${i}` }));
    const data = buildVoteCardData({
      tripTitle: 'Porto',
      startDate: null,
      endDate: null,
      memberCount: 4,
      activities,
      accommodations: [],
      activityVotes: [],
      format: 'square',
      currentUserId: 'u1',
    });
    expect(data.items).toHaveLength(4);
    expect(data.overflowCount).toBe(2);
  });

  it('excludes completed, skipped, auto-completed, closed, and non-blind blocked activities and completed/booked stays', () => {
    const data = buildVoteCardData({
      tripTitle: 'Lisbon',
      startDate: '2026-08-10',
      endDate: '2026-08-14',
      memberCount: 4,
      activities: [
        makeActivity({ id: 'keep', title: 'In Planning', activity_date: '2099-08-12' }),
        makeActivity({ id: 'done', title: 'Done', status: 'completed', activity_date: '2099-08-12' }),
        makeActivity({ id: 'skip', title: 'Skipped', status: 'skipped', activity_date: '2099-08-12' }),
        makeActivity({ id: 'past', title: 'Auto Completed', activity_date: '2020-01-01', start_time: '09:00:00', end_time: '10:00:00' }),
        makeActivity({ id: 'closed', title: 'Planned Closed', voting_open: false, activity_date: '2099-08-12' }),
        makeActivity({ id: 'blocked', title: 'Discuss Item', activity_date: '2099-08-12' }),
      ],
      accommodations: [
        makeAccommodation({ id: 'stay-keep', title: 'Open Stay' }),
        makeAccommodation({ id: 'stay-done', title: 'Done Stay', status: 'completed' }),
        makeAccommodation({ id: 'stay-booked', title: 'Booked Stay', status: 'booked' }),
      ],
      activityVotes: [
        { id: 'v1', trip_id: 't1', activity_id: 'blocked', user_id: 'u1', vote: 'group_blocker', created_at: '' },
      ],
      format: 'square',
      currentUserId: 'u1',
    });

    expect(data.items.map((i) => i.id)).toEqual(['stay-keep', 'keep']);
    expect(data.totalOpenVotes).toBe(2);
  });
});

describe('buildWhatsAppShareMessage', () => {
  it('formats EN and DE captions cleanly with join link', () => {
    const en = buildWhatsAppShareMessage({
      mode: 'votes',
      tripTitle: 'Lisbon',
      dateRange: '10 Aug - 14 Aug',
      openVoteCount: 3,
      joinUrl: 'https://vacationist.app/join?token=abc',
      locale: 'en',
    });
    expect(en).toContain('3 open votes');
    expect(en).toContain('https://vacationist.app/join?token=abc');

    const de = buildWhatsAppShareMessage({
      mode: 'highlights',
      tripTitle: 'Lissabon',
      dateRange: '10. Aug - 14. Aug',
      joinUrl: 'https://web.vacationist.app/trip/123',
      locale: 'de',
    });
    expect(de).toContain('Reise-Highlights');
    expect(de).toContain('https://web.vacationist.app/trip/123');
    expect(de).not.toContain('—');
  });
});
