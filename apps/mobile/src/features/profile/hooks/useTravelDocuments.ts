import { useQuery } from '@tanstack/react-query';
import { getMyTravelDocuments, getMyTravelDocumentExpirySummary } from '@vacationist/api';

export function useTravelDocuments(enabled = true) {
  return useQuery({
    queryKey: ['travelDocuments'],
    queryFn: getMyTravelDocuments,
    staleTime: 0,
    gcTime: 0,
    retry: 2,
    enabled,
  });
}

/**
 * Metadata-only document expiry summary (id, document_type, expiry_date — zero PII).
 * Safe to cache normally so Trip Overview can warn without prompting biometrics.
 */
export function useTravelDocumentExpirySummary(enabled = true) {
  return useQuery({
    queryKey: ['travel-document-expiry-summary'],
    queryFn: getMyTravelDocumentExpirySummary,
    enabled,
  });
}
