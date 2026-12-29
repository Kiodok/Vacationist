import { supabase } from './client';
import { trustEmptyList } from './session';
import type {
  TravelDocument,
  TravelDocumentExpirySummary,
  DocumentAccessRequest,
  AccessibleMemberDocument,
  MemberDocumentAccessEntry,
  ActiveGrant,
  UpsertTravelDocumentInput,
} from '@vacationist/types';

// ─── Own documents ──────────────────────────────────────────────────────────

/** Metadata-only expiry summary (no encrypted PII, no biometric gate required). */
export async function getMyTravelDocumentExpirySummary(): Promise<TravelDocumentExpirySummary[]> {
  const { data, error } = await supabase.rpc('get_my_travel_document_expiry_summary');
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as TravelDocumentExpirySummary[]);
}

export async function getMyTravelDocuments(): Promise<TravelDocument[]> {
  const { data, error } = await supabase.rpc('get_my_travel_documents');
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as TravelDocument[]);
}

export async function upsertTravelDocument(
  input: UpsertTravelDocumentInput
): Promise<string> {
  const { data, error } = await supabase.rpc('upsert_travel_document', {
    p_document_type:   input.document_type,
    p_full_legal_name: input.full_legal_name,
    p_document_number: input.document_number,
    p_date_of_birth:   input.date_of_birth   ?? undefined,
    p_nationality:     input.nationality     ?? undefined,
    p_issuing_country: input.issuing_country ?? undefined,
    p_expiry_date:     input.expiry_date     ?? undefined,
    p_notes:           input.notes           ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function deleteTravelDocument(documentId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_travel_document', {
    p_document_id: documentId,
  });
  if (error) throw error;
}

// ─── Access request system ──────────────────────────────────────────────────

export async function createDocumentAccessRequest(
  tripId: string,
  durationMinutes: number
): Promise<string> {
  const { data, error } = await supabase.rpc('create_document_access_request', {
    p_trip_id:          tripId,
    p_duration_minutes: durationMinutes,
  });
  if (error) throw error;
  return data as string;
}

export async function respondToDocumentAccessRequest(
  requestId: string,
  granted: boolean
): Promise<void> {
  const { error } = await supabase.rpc('respond_to_document_access_request', {
    p_request_id: requestId,
    p_granted:    granted,
  });
  if (error) throw error;
}

export async function getMyPendingAccessRequests(): Promise<DocumentAccessRequest[]> {
  const { data, error } = await supabase.rpc('get_my_pending_access_requests');
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as DocumentAccessRequest[]);
}

/** Organizer-only. Metadata for every (member, document_type) the caller currently has access
 * to — no decrypted PII, no audit-log write, safe to poll. */
export async function getMemberDocumentAccessList(
  tripId: string
): Promise<MemberDocumentAccessEntry[]> {
  const { data, error } = await supabase.rpc('get_member_document_access_list', {
    p_trip_id: tripId,
  });
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as MemberDocumentAccessEntry[]);
}

/** Organizer-only. Decrypts and returns one member's documents. The FIRST call for a member
 * starts that grant's countdown (activated_at / expires_at); it also writes an audit-log row. */
export async function revealMemberDocuments(
  tripId: string,
  memberUserId: string
): Promise<AccessibleMemberDocument[]> {
  const { data, error } = await supabase.rpc('reveal_member_documents', {
    p_trip_id: tripId,
    p_member_user_id: memberUserId,
  });
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as AccessibleMemberDocument[]);
}

export async function revokeDocumentAccess(requestId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_document_access', {
    p_request_id: requestId,
  });
  if (error) throw error;
}

export async function getMyActiveGrants(): Promise<ActiveGrant[]> {
  const { data, error } = await supabase.rpc('get_my_active_grants');
  if (error) throw error;
  return trustEmptyList(((data ?? []) as unknown) as ActiveGrant[]);
}
