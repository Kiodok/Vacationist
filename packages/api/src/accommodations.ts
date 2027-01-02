import { supabase, freshChannel } from './client';
import { getUserIdOfflineSafe, trustEmptyList } from './session';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Accommodation, AccommodationVote, VoteType, CreateAccommodationInput, UpdateAccommodationInput } from '@vacationist/types';
import type { Json } from './database.types';

export async function getAccommodations(tripId: string): Promise<Accommodation[]> {
  const { data, error } = await supabase
    .from('accommodations')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return trustEmptyList(data as unknown as Accommodation[]);
}

export async function getAccommodation(accommodationId: string): Promise<Accommodation> {
  const { data, error } = await supabase
    .from('accommodations')
    .select('*')
    .eq('id', accommodationId)
    .single();

  if (error) throw error;
  return data as unknown as Accommodation;
}

export async function createAccommodation(tripId: string, input: CreateAccommodationInput): Promise<Accommodation> {
  const user = { id: await getUserIdOfflineSafe() };

  const { data, error } = await supabase
    .from('accommodations')
    .insert({
      trip_id: tripId,
      title: input.title,
      description: input.description ?? null,
      price_total: input.price_total ?? null,
      currency: input.currency,
      is_business: input.is_business ?? false,
      external_url: input.external_url ?? null,
      maps_url: input.maps_url ?? null,
      link_preview: (input.link_preview ?? null) as Json | null,
      notes: input.notes ?? null,
      auto_close: input.auto_close ?? false,
      blind_voting: input.blind_voting ?? false,
      voting_closes_at: input.voting_closes_at ?? null,
      check_in_date: input.check_in_date ?? null,
      check_out_date: input.check_out_date ?? null,
      created_by: user.id,
    })
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Accommodation;
}

export async function updateAccommodation(accommodationId: string, input: UpdateAccommodationInput): Promise<Accommodation> {
  const { data, error } = await supabase
    .from('accommodations')
    .update({
      ...input,
      ...(input.link_preview !== undefined ? { link_preview: (input.link_preview ?? null) as Json | null } : {}),
    })
    .eq('id', accommodationId)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Accommodation;
}

export async function softDeleteAccommodation(accommodationId: string): Promise<void> {
  const { error } = await supabase.rpc('soft_delete_accommodation', { p_accommodation_id: accommodationId });
  if (error) throw error;
}

export async function closeAccommodationVoting(accommodationId: string): Promise<void> {
  const { error } = await supabase.rpc('close_accommodation_voting', { p_accommodation_id: accommodationId });
  if (error) throw error;
}

export async function reopenAccommodationVoting(accommodationId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_accommodation_voting', { p_accommodation_id: accommodationId });
  if (error) throw error;
}

export async function revealAccommodationVotes(accommodationId: string): Promise<void> {
  const { error } = await supabase.rpc('reveal_accommodation_votes', { p_accommodation_id: accommodationId });
  if (error) throw error;
}

export async function getAccommodationVotes(accommodationId: string): Promise<AccommodationVote[]> {
  const { data, error } = await supabase
    .from('accommodation_votes')
    .select('*')
    .eq('accommodation_id', accommodationId);

  if (error) throw error;
  return trustEmptyList(data as unknown as AccommodationVote[]);
}

export async function castAccommodationVote(accommodationId: string, vote: VoteType): Promise<AccommodationVote> {
  const user = { id: await getUserIdOfflineSafe() };

  const { data, error } = await supabase
    .from('accommodation_votes')
    .upsert(
      { accommodation_id: accommodationId, user_id: user.id, vote },
      { onConflict: 'accommodation_id,user_id' }
    )
    .select()
    .single();

  if (error) throw error;
  return data as unknown as AccommodationVote;
}

export async function removeAccommodationVote(accommodationId: string): Promise<void> {
  const user = { id: await getUserIdOfflineSafe() };

  const { error } = await supabase
    .from('accommodation_votes')
    .delete()
    .eq('accommodation_id', accommodationId)
    .eq('user_id', user.id);

  if (error) throw error;
}

export interface AccommodationVotingRealtimeCallbacks {
  onVoteInsert: (vote: AccommodationVote) => void;
  onVoteUpdate: (vote: AccommodationVote) => void;
  onVoteDelete: (oldVote: AccommodationVote) => void;
  onAccommodationUpdate: (accommodation: Accommodation) => void;
}

export function subscribeToAccommodationVotingRealtime(
  tripId: string,
  callbacks: AccommodationVotingRealtimeCallbacks,
  onStatus?: (status: string) => void,
): RealtimeChannel {
  return freshChannel(`accommodation-voting:${tripId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'accommodation_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteInsert(payload.new as unknown as AccommodationVote),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'accommodation_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteUpdate(payload.new as unknown as AccommodationVote),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'accommodation_votes', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onVoteDelete(payload.old as unknown as AccommodationVote),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'accommodations', filter: `trip_id=eq.${tripId}` },
      (payload) => callbacks.onAccommodationUpdate(payload.new as unknown as Accommodation),
    )
    .subscribe((status) => onStatus?.(status));
}

export function unsubscribeFromAccommodationVoting(channel: RealtimeChannel): void {
  supabase.removeChannel(channel);
}
