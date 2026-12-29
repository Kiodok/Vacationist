import { describe, it, expect, beforeAll } from 'vitest';
import type { Activity, Accommodation } from '@vacationist/types';
import { initDayjs } from './dayjs';
import { DELETED_USER_ID } from './coAuthorCredit';
import { computePostTripDebrief } from './postTripDebrief';

beforeAll(() => initDayjs());

function makeActivity(overrides: Partial<Activity> & Pick<Activity, 'id' | 'title'>): Activity {
  return {
    trip_id: 't1',
    description: null,
    category: null,
    cost_estimate: null,
    currency: 'EUR',
    activity_date: '2025-07-02',
    start_time: '10:00:00',
    end_time: '12:00:00',
    external_url: null,
    maps_url: null,
    link_preview: null,
    status: 'completed',
    voting_open: false,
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
    created_at: '2025-06-01T00:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

function makeAccommodation(overrides: Partial<Accommodation> & Pick<Accommodation, 'id' | 'title'>): Accommodation {
  return {
    trip_id: 't1',
    description: null,
    price_total: null,
    currency: 'EUR',
    is_business: false,
    external_url: null,
    maps_url: null,
    link_preview: null,
    notes: null,
    status: 'booked',
    voting_open: false,
    auto_close: false,
    blind_voting: false,
    votes_revealed_at: null,
    check_in_date: '2025-07-01',
    check_out_date: '2025-07-05',
    created_by: 'u1',
    created_at: '2025-06-01T00:00:00Z',
    deleted_at: null,
    ...overrides,
  };
}

describe('computePostTripDebrief', () => {
  it('computes highlights, settled status under creditor-AND-debtor rule, and excludes self/sentinel from crew', () => {
    const result = computePostTripDebrief({
      trip: { start_date: '2025-07-01', end_date: '2025-07-05', base_currency: 'EUR', member_count: 3 },
      members: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: DELETED_USER_ID }],
      activities: [
        makeActivity({ id: 'a1', title: 'Sunset Boat' }),
        makeActivity({ id: 'a2', title: 'Museum Tour' }),
        makeActivity({ id: 'a3', title: 'Skipped Stop', status: 'skipped' }),
      ],
      accommodations: [makeAccommodation({ id: 'acc1', title: 'Villa Sol' })],
      activityVotes: [
        { id: 'v1', trip_id: 't1', activity_id: 'a1', user_id: 'u1', vote: 'must_do', created_at: '' },
        { id: 'v2', trip_id: 't1', activity_id: 'a1', user_id: 'u2', vote: 'like', created_at: '' },
        { id: 'v3', trip_id: 't1', activity_id: 'a2', user_id: 'u1', vote: 'open', created_at: '' },
      ],
      // Single +0.01 rounding residue with no matching debtor -> must report SETTLED!
      balances: [
        { user_id: 'u1', total_paid: 100.01, total_owed: 100, net_balance: 0.01 },
        { user_id: 'u2', total_paid: 100, total_owed: 100, net_balance: 0 },
      ],
      currentUserId: 'u1',
      isOrganizer: true,
    });

    expect(result.durationDays).toBe(5);
    expect(result.memberCount).toBe(3);
    expect(result.completedActivityCount).toBe(2);
    expect(result.topActivityTitle).toBe('Sunset Boat');
    expect(result.bookedAccommodationTitle).toBe('Villa Sol');
    expect(result.isSettled).toBe(true);
    expect(result.settlementsRemainingCount).toBe(0);
    expect(result.nextTripCrewIds).toEqual(['u2']);
  });

  it('reports unsettled when both creditor and debtor exist', () => {
    const result = computePostTripDebrief({
      trip: { start_date: '2025-07-01', end_date: '2025-07-03', base_currency: 'USD' },
      members: [{ user_id: 'u1' }, { user_id: 'u2' }],
      activities: [],
      accommodations: [],
      activityVotes: [],
      balances: [
        { user_id: 'u1', total_paid: 60, total_owed: 30, net_balance: 30 },
        { user_id: 'u2', total_paid: 0, total_owed: 30, net_balance: -30 },
      ],
      currentUserId: 'u1',
      isOrganizer: false,
    });

    expect(result.isSettled).toBe(false);
    expect(result.settlementsRemainingCount).toBe(1);
    expect(result.currentUserNetBalance).toBe(30);
    expect(result.currency).toBe('USD');
  });

  it('masks unrevealed mystery activities for non-creators (even organizers) and shows them to the creator', () => {
    const mystery = makeActivity({
      id: 'm1',
      title: 'Secret Rooftop Dinner',
      created_by: 'u1',
      is_mystery: true,
      activity_date: null,
      mystery_revealed_at: null,
    });

    const organizerResult = computePostTripDebrief({
      trip: { start_date: '2025-07-01', end_date: '2025-07-03', base_currency: 'EUR' },
      members: [{ user_id: 'u1' }, { user_id: 'u2' }],
      activities: [mystery],
      accommodations: [],
      activityVotes: [],
      balances: [],
      currentUserId: 'u2',
      isOrganizer: true,
    });
    expect(organizerResult.completedActivityCount).toBe(0);
    expect(organizerResult.topActivityTitle).toBeNull();

    const creatorResult = computePostTripDebrief({
      trip: { start_date: '2025-07-01', end_date: '2025-07-03', base_currency: 'EUR' },
      members: [{ user_id: 'u1' }, { user_id: 'u2' }],
      activities: [mystery],
      accommodations: [],
      activityVotes: [],
      balances: [],
      currentUserId: 'u1',
      isOrganizer: false,
    });
    expect(creatorResult.completedActivityCount).toBe(1);
    expect(creatorResult.topActivityTitle).toBe('Secret Rooftop Dinner');
  });
});
