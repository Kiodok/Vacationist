import * as ExpoCrypto from 'expo-crypto';
import { supabase } from './client';
import { getUserIdOfflineSafe, looksSessionValid, trustEmptyList } from './session';
import type { InviteToken, CreateInviteInput, InviteExpiry, RecentCollaborator } from '@vacationist/types';

function getExpiresAt(expiresIn: InviteExpiry): string {
  const now = new Date();
  const ms: Record<InviteExpiry, number> = {
    '1h': 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
  };
  return new Date(now.getTime() + ms[expiresIn]).toISOString();
}

export async function createInviteToken(
  tripId: string,
  input: CreateInviteInput
): Promise<InviteToken> {
  const user = { id: await getUserIdOfflineSafe() };

  const token = ExpoCrypto.randomUUID();

  const { data, error } = await supabase
    .from('invite_tokens')
    .insert({
      trip_id: tripId,
      token,
      created_by: user.id,
      expires_at: getExpiresAt(input.expires_in),
      max_uses: input.max_uses ?? null,
    })
    .select()
    .single();

  if (error) throw error;
  return data as unknown as InviteToken;
}

export async function getActiveInvites(tripId: string): Promise<InviteToken[]> {
  const { data, error } = await supabase
    .from('invite_tokens')
    .select('*')
    .eq('trip_id', tripId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) throw error;
  return trustEmptyList(data as unknown as InviteToken[]);
}

export async function revokeInvite(tokenId: string): Promise<void> {
  const { error } = await supabase
    .from('invite_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', tokenId);

  if (error) throw error;
}

export async function previewInviteToken(
  tokenValue: string
): Promise<{ trip_title: string; start_date: string | null; end_date: string | null } | null> {
  const { data, error } = await supabase.rpc('preview_invite_token', { p_token: tokenValue });
  if (error || !data || data.length === 0) return null;
  return data[0];
}

export async function redeemInviteToken(tokenValue: string): Promise<string> {
  const { data, error } = await supabase.rpc('redeem_invite_token', {
    token_value: tokenValue,
  });

  if (error) throw error;
  return data as string;
}

export async function getRecentCollaborators(limit = 30): Promise<RecentCollaborator[]> {
  const { data, error } = await supabase.rpc('get_recent_collaborators', { p_limit: limit });
  if (error) throw error;
  return trustEmptyList(data as unknown as RecentCollaborator[]);
}

export async function inviteUsersToTrip(tripId: string, userIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('invite_users_to_trip', {
    p_trip_id: tripId,
    p_user_ids: userIds,
  });
  if (error) throw error;
}

export async function getTripInviteStats(
  tripId: string
): Promise<{ accommodationCount: number; activityCount: number }> {
  const [accResult, actResult] = await Promise.all([
    supabase
      .from('accommodations')
      .select('id', { count: 'exact', head: true })
      .eq('trip_id', tripId)
      .is('deleted_at', null),
    supabase
      .from('activities')
      .select('id', { count: 'exact', head: true })
      .eq('trip_id', tripId)
      .is('deleted_at', null),
  ]);
  if (accResult.error) throw accResult.error;
  if (actResult.error) throw actResult.error;
  const accommodationCount = accResult.count ?? 0;
  const activityCount = actResult.count ?? 0;
  if (accommodationCount === 0 && activityCount === 0 && !(await looksSessionValid())) {
    throw new Error('Empty trip invite stats while session validity is unverified');
  }
  return { accommodationCount, activityCount };
}
