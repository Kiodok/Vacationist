import { supabase } from './client';
import type { Database } from './database.types';
import { hasStoredSession, looksSessionValid, trustEmptyList } from './session';
import type {
  CreateRoadmapFeatureInput,
  RoadmapFeature,
  RoadmapFeatureRequest,
  RoadmapRequestStatus,
  RoadmapStatus,
  SubmitFeatureRequestInput,
  SupportedLocale,
  ToggleRoadmapUpvoteResult,
  UpdateRoadmapFeatureInput,
} from '@vacationist/types';

export class RoadmapRateLimitError extends Error {
  constructor() {
    super('rate_limited');
    this.name = 'RoadmapRateLimitError';
  }
}

export class RoadmapAuthRequiredError extends Error {
  constructor() {
    super('auth_required');
    this.name = 'RoadmapAuthRequiredError';
  }
}

interface RawRoadmapFeatureRow {
  id: string;
  title: string;
  description: string;
  title_de?: string | null;
  description_de?: string | null;
  status: string;
  target_version: string | null;
  sort_order: number;
  upvote_count: number;
  created_at: string;
  updated_at: string;
  has_upvoted?: boolean;
}

function sanitizeSingleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function sanitizeOptionalSingleLine(value?: string | null): string | null {
  if (value == null) return null;
  const cleaned = sanitizeSingleLine(value);
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeOptionalMultiline(value?: string | null): string | null {
  if (value == null) return null;
  const cleaned = value.trim();
  return cleaned.length > 0 ? cleaned : null;
}

function normalizeTargetVersion(value?: string | null): string | null {
  const cleaned = value?.trim().replace(/^v/i, '').trim() ?? '';
  return cleaned.length > 0 ? cleaned : null;
}

function mapFeature(row: RawRoadmapFeatureRow): RoadmapFeature {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    title_de: row.title_de ?? null,
    description_de: row.description_de ?? null,
    status: row.status as RoadmapStatus,
    target_version: row.target_version ?? null,
    sort_order: row.sort_order ?? 0,
    upvote_count: row.upvote_count ?? 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    has_upvoted: Boolean(row.has_upvoted),
  };
}

/**
 * Public pre-auth read — returns all roadmap features plus whether the current
 * authenticated user or anonymous voter UUID has upvoted each one.
 * Deliberately NOT wrapped in trustEmptyList() so signed-out visitors work.
 */
export async function getRoadmapFeatures(clientVoterId?: string | null): Promise<RoadmapFeature[]> {
  const { data, error } = await supabase.rpc('get_roadmap_features', {
    p_client_voter_id: clientVoterId ?? undefined,
  });
  if (error) throw error;
  return (data ?? []).map((row) => mapFeature(row as RawRoadmapFeatureRow));
}

/**
 * Public pre-auth single-feature read for /roadmap/feature/<id>.
 * Deliberately NOT wrapped in trustNullResult() so signed-out visitors work.
 */
export async function getRoadmapFeature(
  featureId: string,
  clientVoterId?: string | null,
): Promise<RoadmapFeature | null> {
  const { data, error } = await supabase.rpc('get_roadmap_feature', {
    p_feature_id: featureId.trim(),
    p_client_voter_id: clientVoterId ?? undefined,
  });
  if (error) throw error;
  const rows = (data ?? []) as RawRoadmapFeatureRow[];
  return rows.length > 0 ? mapFeature(rows[0]!) : null;
}

/**
 * Public upvote toggle via the toggle-roadmap-upvote Edge Function, which derives
 * voter identity server-side (authenticated JWT or anonymous UUID + daily IP hash)
 * and enforces per-IP/per-feature burst limits inside Postgres.
 */
export async function toggleRoadmapUpvote(
  featureId: string,
  clientVoterId?: string | null,
): Promise<ToggleRoadmapUpvoteResult> {
  const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  const headers = session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : undefined;

  const { data, error } = await supabase.functions.invoke('toggle-roadmap-upvote', {
    body: {
      feature_id: featureId.trim(),
      client_voter_id: clientVoterId ?? undefined,
    },
    ...(headers ? { headers } : {}),
  });

  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429 || error.message?.includes('rate_limited')) {
      throw new RoadmapRateLimitError();
    }
    throw error;
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { upvoted?: boolean; upvote_count?: number }
    | null;
  if (!row) throw new Error('toggle-roadmap-upvote returned no row');
  return {
    upvoted: Boolean(row.upvoted),
    upvote_count: Number(row.upvote_count ?? 0),
  };
}

/**
 * Submits a private feature request via the submit-feature-request Edge Function
 * (stores in roadmap_feature_requests + emails meetdeep.de@gmail.com via Resend).
 */
export async function submitFeatureRequest(
  input: SubmitFeatureRequestInput,
): Promise<{ id: string | null; email_sent: boolean }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new RoadmapAuthRequiredError();

  const payload = {
    title: sanitizeSingleLine(input.title),
    description: input.description.trim(),
    requester_email: input.requester_email?.trim() || undefined,
    locale: input.locale,
    website: input.website ?? '',
  };

  const { data, error } = await supabase.functions.invoke('submit-feature-request', {
    body: payload,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });

  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (
      status === 401 ||
      status === 403 ||
      error.message?.includes('unauthorized') ||
      error.message?.includes('registered_account_required')
    ) {
      throw new RoadmapAuthRequiredError();
    }
    if (status === 429 || error.message?.includes('rate_limited')) {
      throw new RoadmapRateLimitError();
    }
    throw error;
  }

  return {
    id: (data as { id?: string | null } | null)?.id ?? null,
    email_sent: Boolean((data as { email_sent?: boolean } | null)?.email_sent),
  };
}

/**
 * Server-side check for whether the currently signed-in user is the roadmap
 * admin (tdkiodok@gmail.com, verified email, non-anonymous).
 */
export async function isCurrentUserRoadmapAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_current_user_roadmap_admin');
  if (error) throw error;
  if (!data && (await hasStoredSession()) && !(await looksSessionValid())) {
    throw new Error('Roadmap admin check returned false while session validity is unverified');
  }
  return Boolean(data);
}

export async function createRoadmapFeature(
  input: CreateRoadmapFeatureInput,
): Promise<RoadmapFeature> {
  const { data, error } = await supabase
    .from('roadmap_features')
    .insert({
      title: sanitizeSingleLine(input.title),
      description: input.description.trim(),
      title_de: sanitizeOptionalSingleLine(input.title_de),
      description_de: sanitizeOptionalMultiline(input.description_de),
      status: input.status,
      target_version: normalizeTargetVersion(input.target_version),
      sort_order: input.sort_order ?? 0,
    })
    .select('id, title, description, title_de, description_de, status, target_version, sort_order, upvote_count, created_at, updated_at')
    .single();
  if (error) throw error;
  return mapFeature(data as RawRoadmapFeatureRow);
}

export async function updateRoadmapFeature(
  id: string,
  input: UpdateRoadmapFeatureInput,
): Promise<RoadmapFeature> {
  const patch: Database['public']['Tables']['roadmap_features']['Update'] = {};
  if (input.title !== undefined) patch.title = sanitizeSingleLine(input.title);
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.title_de !== undefined) patch.title_de = sanitizeOptionalSingleLine(input.title_de);
  if (input.description_de !== undefined) patch.description_de = sanitizeOptionalMultiline(input.description_de);
  if (input.status !== undefined) patch.status = input.status;
  if (input.target_version !== undefined) {
    patch.target_version = normalizeTargetVersion(input.target_version);
  }
  if (input.sort_order !== undefined) patch.sort_order = input.sort_order;

  const { data, error } = await supabase
    .from('roadmap_features')
    .update(patch)
    .eq('id', id)
    .select('id, title, description, title_de, description_de, status, target_version, sort_order, upvote_count, created_at, updated_at')
    .single();
  if (error) throw error;
  return mapFeature(data as RawRoadmapFeatureRow);
}

export async function deleteRoadmapFeature(id: string): Promise<void> {
  const { error } = await supabase.from('roadmap_features').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Authenticated admin read of private feature requests. Wrapped in trustEmptyList()
 * per anon-key-fallback-guard.
 */
export async function getRoadmapFeatureRequests(): Promise<RoadmapFeatureRequest[]> {
  const { data, error } = await supabase
    .from('roadmap_feature_requests')
    .select('id, title, description, requester_email, locale, status, promoted_feature_id, created_at, updated_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return trustEmptyList(
    (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      requester_email: row.requester_email ?? null,
      locale: (row.locale === 'de' ? 'de' : 'en') as SupportedLocale,
      status: row.status as RoadmapRequestStatus,
      promoted_feature_id: row.promoted_feature_id ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    })),
  );
}

export async function updateRoadmapFeatureRequestStatus(
  id: string,
  status: RoadmapRequestStatus,
  promotedFeatureId?: string | null,
): Promise<void> {
  const patch: { status: RoadmapRequestStatus; promoted_feature_id?: string | null } = { status };
  if (promotedFeatureId !== undefined) patch.promoted_feature_id = promotedFeatureId;
  const { error } = await supabase
    .from('roadmap_feature_requests')
    .update(patch)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteRoadmapFeatureRequest(id: string): Promise<void> {
  const { error } = await supabase.from('roadmap_feature_requests').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Triggers the Stage-2 Resend email notifying the original requester that their
 * feature is now live on the public roadmap, attaching the admin's JWT explicitly.
 */
export async function notifyRoadmapRequester(input: {
  feature_id: string;
  requester_email: string;
  locale: SupportedLocale;
  request_id?: string | null;
}): Promise<{ sent: boolean; feature_url: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session — cannot notify roadmap requester');
  const { data, error } = await supabase.functions.invoke('notify-roadmap-requester', {
    body: {
      feature_id: input.feature_id,
      requester_email: input.requester_email.trim().toLowerCase(),
      locale: input.locale,
      request_id: input.request_id || undefined,
    },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
  return {
    sent: Boolean((data as { sent?: boolean } | null)?.sent),
    feature_url: String((data as { feature_url?: string } | null)?.feature_url ?? ''),
  };
}
