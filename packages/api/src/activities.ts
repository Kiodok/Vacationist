import { supabase, freshChannel } from './client';
import { getUserIdOfflineSafe, trustEmptyList } from './session';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Activity, ActivityVote, BlindVoteCount, VoteType, CreateActivityInput, UpdateActivityInput } from '@vacationist/types';
import type { Json } from './database.types';

export const ACTIVITY_PAGE_SIZE = 50;

export interface ActivitiesPage {
  items: Activity[];
  hasMore: boolean;
}

/**
 * Paged feed for the activities tab. Ordered created_at DESC (NOT NULL, so
 * .range() page boundaries are stable — activity_date/start_time are
 * nullable and would make offsets wobble between pages if used here), with
 * id as a deterministic tiebreaker. This means server order is NOT display
 * order: display order is re-derived client-side (see
 * compareActivitiesForDisplay), and this ordering also guarantees a newly
 * created activity always lands on page 0. Whole-trip consumers (calendar,
 * export, highlights, search) use getAllActivities instead, never this.
 */
export async function getActivitiesPage(
  tripId: string,
  offset = 0,
): Promise<ActivitiesPage> {
  const { data, error } = await supabase.rpc('get_visible_activities', {
    p_trip_ids: [tripId], p_offset: offset, p_limit: ACTIVITY_PAGE_SIZE, p_feed: true,
  });
  if (error) throw error;
  const items = await trustEmptyList((data as unknown as Activity[]) ?? []);
  return { items, hasMore: items.length === ACTIVITY_PAGE_SIZE };
}

const ALL_ACTIVITIES_BATCH_SIZE = 500;
// Hard ceiling on internal batches (10,000 activities) purely as a runaway
// guard — this loop is not a substitute for real pagination on the caller
// side, it exists so whole-trip consumers (calendar, export, highlights,
// search) never silently see a truncated list the way the old flat
// `.limit(200)` did.
const ALL_ACTIVITIES_MAX_BATCHES = 20;

/**
 * Every non-deleted activity for a trip, in display order (activity_date ASC
 * nulls-last, start_time ASC nulls-last, created_at DESC), fetched via
 * internal batching so no row is silently dropped by a client- or
 * server-side row cap. Whole-trip consumers — calendar grouping, markdown
 * export, highlight selection, full-list search — use this; the paged
 * activities-tab feed (getActivitiesPage) is a separate, smaller fetch.
 */
export async function getAllActivities(tripId: string): Promise<Activity[]> {
  return loadActivities([tripId], false);
}

async function loadActivities(tripIds: string[], calendar: boolean): Promise<Activity[]> {
  const all: Activity[] = [];
  for (let i = 0; i < ALL_ACTIVITIES_MAX_BATCHES; i++) {
    const { data, error } = await supabase.rpc('get_visible_activities', {
      p_trip_ids: tripIds, p_calendar: calendar,
      p_limit: ALL_ACTIVITIES_BATCH_SIZE, p_offset: i * ALL_ACTIVITIES_BATCH_SIZE,
    });
    if (error) throw error;
    const batch = (data as unknown as Activity[]) ?? [];
    all.push(...batch);
    if (batch.length < ALL_ACTIVITIES_BATCH_SIZE) break;
  }
  return trustEmptyList(all);
}

export async function getActivity(activityId: string): Promise<Activity> {
  const { data, error } = await supabase.rpc('get_visible_activities', {
    p_activity_id: activityId, p_limit: 1,
  });
  if (error) throw error;
  if (!data?.[0]) throw new Error('Activity unavailable');
  return data[0] as unknown as Activity;
}

export async function createActivity(tripId: string, input: CreateActivityInput): Promise<Activity> {
  const { data: activityId, error } = await supabase.rpc('create_activity', {
    p_trip_id: tripId,
    p_title: input.title,
    p_description: input.description ?? undefined,
    p_category: input.category ?? undefined,
    p_cost_estimate: input.cost_estimate ?? undefined,
    p_activity_date: input.activity_date ?? undefined,
    p_start_time: input.start_time ?? undefined,
    p_end_time: input.end_time ?? undefined,
    p_external_url: input.external_url ?? undefined,
    p_maps_url: input.maps_url ?? undefined,
    p_reservation_required: input.reservation_required ?? false,
    p_auto_close: input.auto_close ?? false,
    p_documents_enabled: input.documents_enabled ?? false,
    p_currency: input.currency,
    p_link_preview: (input.link_preview ?? undefined) as Json | undefined,
    p_blind_voting: input.is_mystery ? false : (input.blind_voting ?? false),
    p_is_mystery: input.is_mystery ?? false,
    p_mystery_hint: input.is_mystery ? (input.mystery_hint ?? undefined) : undefined,
    p_mystery_reveal_date: input.is_mystery ? (input.mystery_reveal_date ?? undefined) : undefined,
    p_mystery_reveal_time: input.is_mystery ? (input.mystery_reveal_time ?? undefined) : undefined,
    p_voting_closes_at: input.is_mystery ? undefined : (input.voting_closes_at ?? undefined),
  });

  if (error) throw error;
  if (!activityId) throw new Error('Activity creation returned no ID');
  return getActivity(activityId as string);
}

export async function updateActivity(activityId: string, input: UpdateActivityInput): Promise<Activity> {
  const { data, error } = await supabase
    .from('activities')
    .update({
      ...input,
      ...(input.link_preview !== undefined ? { link_preview: (input.link_preview ?? null) as Json | null } : {}),
    })
    .eq('id', activityId)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Activity;
}

export async function softDeleteActivity(activityId: string): Promise<void> {
  const { error } = await supabase.rpc('soft_delete_activity', { p_activity_id: activityId });
  if (error) throw error;
}

export async function closeActivityVoting(activityId: string): Promise<void> {
  const { error } = await supabase.rpc('close_activity_voting', { p_activity_id: activityId });
  if (error) throw error;
}

export async function reopenActivityVoting(activityId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_activity_voting', { p_activity_id: activityId });
  if (error) throw error;
}

export async function revealActivityVotes(activityId: string): Promise<void> {
  const { error } = await supabase.rpc('reveal_activity_votes', { p_activity_id: activityId });
  if (error) throw error;
}

export async function revealMysteryActivity(activityId: string): Promise<void> {
  const { error } = await supabase.rpc('reveal_mystery_activity', { p_activity_id: activityId });
  if (error) throw error;
}

export async function getTripBlindVoteCounts(tripId: string): Promise<BlindVoteCount[]> {
  const { data, error } = await supabase.rpc('get_trip_blind_vote_counts', { p_trip_id: tripId });
  if (error) throw error;
  return trustEmptyList((data as unknown as BlindVoteCount[]) ?? []);
}

export async function getActivityVotes(activityId: string): Promise<ActivityVote[]> {
  const { data, error } = await supabase
    .from('activity_votes')
    .select('*')
    .eq('activity_id', activityId);

  if (error) throw error;
  return trustEmptyList(data as unknown as ActivityVote[]);
}

// Trip-scoped (not activity-id-list-scoped): the query key this backs is
// ['trips', tripId, 'activity-votes'] — stable per trip, so paging or adding
// activities never mints a new cache key or triggers a full refetch, unlike
// the old id-list-keyed batch query it replaces.
export async function getTripActivityVotes(tripId: string): Promise<ActivityVote[]> {
  const { data, error } = await supabase
    .from('activity_votes')
    .select('*')
    .eq('trip_id', tripId);

  if (error) throw error;
  return trustEmptyList(data as unknown as ActivityVote[]);
}

// Cross-trip variant for the global (all-trips) calendar screen, keyed by the
// user's trip id list — small and stable (bounded by trip membership count),
// not by activity count.
export async function getActivityVotesForTrips(tripIds: string[]): Promise<ActivityVote[]> {
  if (tripIds.length === 0) return [];

  const { data, error } = await supabase
    .from('activity_votes')
    .select('*')
    .in('trip_id', tripIds);

  if (error) throw error;
  return trustEmptyList(data as unknown as ActivityVote[]);
}

export async function castActivityVote(activityId: string, vote: VoteType): Promise<ActivityVote> {
  const user = { id: await getUserIdOfflineSafe() };

  const { data, error } = await supabase
    .from('activity_votes')
    .upsert(
      { activity_id: activityId, user_id: user.id, vote },
      { onConflict: 'activity_id,user_id' }
    )
    .select()
    .single();

  if (error) throw error;
  return data as unknown as ActivityVote;
}

export async function removeActivityVote(activityId: string): Promise<void> {
  const user = { id: await getUserIdOfflineSafe() };

  const { error } = await supabase
    .from('activity_votes')
    .delete()
    .eq('activity_id', activityId)
    .eq('user_id', user.id);

  if (error) throw error;
}

export interface ActivityVotingRealtimeCallbacks {
  onVoteInsert: (vote: ActivityVote) => void;
  onVoteUpdate: (vote: ActivityVote) => void;
  onVoteDelete: (oldVote: ActivityVote) => void;
  onActivityUpdate: (activity: Activity) => void;
}

export function subscribeToActivityVotingRealtime(
  tripId: string,
  callbacks: ActivityVotingRealtimeCallbacks,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`activity-voting:${tripId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activity_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteInsert(payload.new as unknown as ActivityVote),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'activity_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteUpdate(payload.new as unknown as ActivityVote),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'activity_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteDelete(payload.old as unknown as ActivityVote),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'activities', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onActivityUpdate(payload.new as unknown as Activity),
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromActivityVoting(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}

export async function getActivitiesForTrips(tripIds: string[]): Promise<Activity[]> {
  return tripIds.length ? loadActivities(tripIds, true) : [];
}

// RLS suppresses the original event when a row becomes hidden.
// Scoped per trip so every postgres_changes subscription carries trip_id=eq.<tripId>.
export function subscribeToMysteryChanges(
  tripId: string,
  onChange: (activityId: string) => void,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`mystery-changes:${tripId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'activity_changes', filter: `trip_id=eq.${tripId}` },
      ({ new: row }) => {
        if (row && typeof row === 'object' && 'activity_id' in row) {
          onChange(String(row.activity_id));
        }
      },
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromMysteryChanges(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}

export interface CalendarActivityRealtimeCallbacks {
  onActivityInsert: (activity: Activity) => void;
  onActivityUpdate: (activity: Activity) => void;
  onActivityDelete: (oldActivity: { id: string; trip_id: string }) => void;
}

export function subscribeToCalendarActivitiesRealtime(
  tripId: string,
  callbacks: CalendarActivityRealtimeCallbacks,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`calendar-activities:${tripId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activities', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onActivityInsert(payload.new as unknown as Activity),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'activities', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onActivityUpdate(payload.new as unknown as Activity),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'activities', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onActivityDelete(payload.old as unknown as { id: string; trip_id: string }),
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromCalendarActivities(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}
