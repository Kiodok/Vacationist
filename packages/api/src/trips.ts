import { supabase, freshChannel } from './client';
import { getUserIdOfflineSafe, looksSessionValid, trustEmptyList } from './session';
import type { CalculatorImportPayload, CreateTripNoteInput } from '@vacationist/types';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Trip, CreateTripInput, UpdateTripInput, TripTabContent, TripTabKey, TripTabUnread, TripUnreadSummary, CostSummaryRow, MyCostShareRow } from '@vacationist/types';

export class TripNotFoundError extends Error {
  constructor() {
    super('Trip not found or you do not have access');
    this.name = 'TripNotFoundError';
  }
}

export async function getTrips(): Promise<(Trip & { member_count: number })[]> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .order('start_date', { ascending: true, nullsFirst: false });

  if (error) throw error;
  return trustEmptyList(data as unknown as (Trip & { member_count: number })[]);
}

export async function getTrip(tripId: string): Promise<Trip & { member_count: number }> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('id', tripId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') throw new TripNotFoundError();
    throw error;
  }
  return data as unknown as Trip & { member_count: number };
}

// Backs the tab bar's "has data" border — one boolean per content tab, RLS-scoped
// to the caller (see the SECURITY INVOKER note on the RPC itself).
export async function getTripTabContent(tripId: string): Promise<TripTabContent> {
  const { data, error } = await supabase.rpc('get_trip_tab_content', { p_trip_id: tripId });
  if (error) throw error;
  const row = (data as unknown as TripTabContent[])?.[0];
  if (!row) {
    if (!(await looksSessionValid())) {
      throw new Error('Empty trip tab content while session validity is unverified');
    }
    return {
      chat: false,
      prework: false,
      base: false,
      transfer: false,
      expenses: false,
      activities: false,
      calendar: false,
      stuff: false,
      shopping: false,
      notes: false,
    };
  }
  return row;
}

export const EMPTY_TRIP_TAB_UNREAD: TripTabUnread = {
  chat: false,
  prework: false,
  base: false,
  transfer: false,
  expenses: false,
  activities: false,
  calendar: false,
  stuff: false,
  shopping: false,
  notes: false,
  settings: false,
};

export async function getTripTabUnread(tripId: string): Promise<TripTabUnread> {
  const { data, error } = await supabase.rpc('get_trip_tab_unread', { p_trip_id: tripId });
  if (error) throw error;
  const row = (data as unknown as TripTabUnread[])?.[0];
  if (!row) {
    if (!(await looksSessionValid())) {
      throw new Error('Empty trip tab unread while session validity is unverified');
    }
    return { ...EMPTY_TRIP_TAB_UNREAD };
  }
  return row;
}

export async function markTripTabSeen(tripId: string, tabKey: TripTabKey): Promise<void> {
  const { error } = await supabase.rpc('mark_trip_tab_seen', {
    p_trip_id: tripId,
    p_tab_key: tabKey,
  });
  if (error) throw error;
}

export async function getMyTripsUnreadSummary(): Promise<TripUnreadSummary[]> {
  const { data, error } = await supabase.rpc('get_my_trips_unread_summary');
  if (error) throw error;
  return trustEmptyList((data as unknown as TripUnreadSummary[]) ?? []);
}

export interface TripCalculatorImport {
  id: string;
  payload: CalculatorImportPayload;
  notes: CreateTripNoteInput[];
  expenseMetadata: string[];
}

export async function createTripFromCalculator(input: CreateTripInput, request: TripCalculatorImport): Promise<Trip> {
  const { payload, id, notes, expenseMetadata } = request;
  const { data, error } = await supabase.rpc('create_trip_from_calculator', {
    p_import_id: id,
    p_trip: input,
    p_notes: notes,
    p_payload: payload.source === 'budget' ? payload : {
      ...payload,
      expenses: payload.expenses.map((expense, index) => ({
        ...expense, metadata: expenseMetadata[index],
      })),
    },
  });
  if (error) throw error;
  return data as Trip;
}

export async function createTrip(input: CreateTripInput): Promise<Trip> {
  const user = { id: await getUserIdOfflineSafe() };

  const { data, error } = await supabase
    .from('trips')
    .insert({
      title: input.title,
      description: input.description ?? null,
      destination_name: input.destination_name ?? null,
      destination_slug: input.destination_slug ?? null,
      destination_country_code: input.destination_country_code ?? null,
      start_date: input.start_date ?? null,
      end_date: input.end_date ?? null,
      budget_per_person: input.budget_per_person ?? null,
      base_currency: input.base_currency,
      timezone: input.timezone,
      created_by: user.id,
    })
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Trip;
}

export async function updateTrip(tripId: string, input: UpdateTripInput): Promise<Trip> {
  const { data, error } = await supabase
    .from('trips')
    .update(input)
    .eq('id', tripId)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Trip;
}

export async function softDeleteTrip(tripId: string): Promise<void> {
  // Direct UPDATE is blocked by PostgreSQL 16+ implicit SELECT-policy WITH CHECK
  // (setting deleted_at makes the new row invisible, failing trips_select_member).
  // SECURITY DEFINER RPC bypasses RLS and checks organizer auth internally.
  const { error } = await supabase.rpc('soft_delete_trip', { p_trip_id: tripId });
  if (error) throw error;
}

export interface TripRealtimeCallbacks {
  onUpdate: (trip: Trip) => void;
}

export function subscribeToTripRealtime(
  tripId: string,
  callbacks: TripRealtimeCallbacks,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`trip-details:${tripId}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
      (payload) => callbacks.onUpdate(payload.new as unknown as Trip),
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromTrip(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}

/** Raw per-(source, currency) cost rows for the Trip Overview cost summary card (v1.34.0 items
 * 7/8) — combined into category totals client-side by computeTripCostSummary
 * (@vacationist/utils), never here (see that function's doc comment for why). */
export async function getTripCostSummary(tripId: string): Promise<CostSummaryRow[]> {
  const { data, error } = await supabase.rpc('get_trip_cost_summary', { p_trip_id: tripId });
  if (error) throw error;
  return trustEmptyList((data as unknown as CostSummaryRow[]).map((r) => ({ ...r, amount: Number(r.amount) })));
}

/** Raw per-trip, per-source "my share" cost rows for the global Analytics tab (v1.34.0 item 2)
 * — combined into per-trip/per-year totals client-side by computeMyCostShares
 * (@vacationist/utils), never here (see that function's and the migration's doc comments). */
export async function getMyTripCostShares(): Promise<MyCostShareRow[]> {
  const { data, error } = await supabase.rpc('get_my_trip_cost_shares');
  if (error) throw error;
  return trustEmptyList((data as unknown as MyCostShareRow[]).map((r) => ({ ...r, amount: Number(r.amount), member_count: Number(r.member_count) })));
}
