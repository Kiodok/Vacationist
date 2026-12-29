import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getActivitiesPage, getActivity, getAllActivities, getActivitiesForTrips } from './activities';
import { createTripFromCalculator } from './trips';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ supabase: { rpc } }));
vi.mock('./session', () => ({ trustEmptyList: async (rows: unknown[]) => rows }));

describe('activity projections', () => {
  const slot = { id: 'slot', is_masked: true, title: '', mystery_hint: 'Shoes' };
  beforeEach(() => { rpc.mockReset().mockResolvedValue({ data: [slot], error: null }); });

  it('uses the safe feed for pages and direct links', async () => {
    expect(await getActivitiesPage('t', 50)).toEqual({ items: [slot], hasMore: false });
    expect(rpc).toHaveBeenCalledWith('get_visible_activities', {
      p_trip_ids: ['t'], p_limit: 50, p_offset: 50, p_feed: true,
    });
    expect(await getActivity('slot')).toEqual(slot);
    expect(rpc).toHaveBeenLastCalledWith('get_visible_activities', { p_activity_id: 'slot', p_limit: 1 });
  });

  it('batches both all-trip reads and scheduled cross-trip reads', async () => {
    rpc.mockResolvedValueOnce({ data: Array(500).fill(slot), error: null });
    expect(await getAllActivities('t')).toHaveLength(501);
    expect(rpc).toHaveBeenLastCalledWith('get_visible_activities', {
      p_trip_ids: ['t'], p_offset: 500, p_limit: 500, p_calendar: false,
    });
    expect(await getActivitiesForTrips(['a', 'b'])).toEqual([slot]);
    expect(rpc).toHaveBeenLastCalledWith('get_visible_activities', {
      p_trip_ids: ['a', 'b'], p_offset: 0, p_limit: 500, p_calendar: true,
    });
  });
});

it('retries the complete import with the original currency and the same trip ID', async () => {
  const args = {
    id: 'retry-id',
    payload: {
      v: 1 as const, source: 'split' as const, currency: 'EUR', people: ['A', 'B'],
      expenses: [{ title: 'Meal', amount: 25, paidBy: 'B', splitAmong: ['A', 'B'] }],
    },
    notes: [{ title: 'Note', description: 'A owes B' }],
    expenseMetadata: ['Paid by B'],
  };
  const trip = { title: 'Trip', base_currency: 'USD', timezone: 'Europe/Berlin' };
  rpc.mockReset().mockResolvedValueOnce({ error: new Error('timeout') })
    .mockResolvedValueOnce({ data: { id: args.id }, error: null });
  await expect(createTripFromCalculator(trip, args)).rejects.toThrow('timeout');
  expect(await createTripFromCalculator(trip, args)).toEqual({ id: args.id });
  expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
  expect(rpc).toHaveBeenCalledWith('create_trip_from_calculator', {
    p_import_id: args.id, p_trip: trip, p_notes: args.notes,
    p_payload: { ...args.payload, expenses: [{ ...args.payload.expenses[0], metadata: 'Paid by B' }] },
  });
});
