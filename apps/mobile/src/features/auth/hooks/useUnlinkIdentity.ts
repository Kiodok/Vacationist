import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getLinkedIdentities, unlinkProviderIdentity } from '@vacationist/api';
import type { UserIdentity } from '@supabase/supabase-js';

export const LINKED_IDENTITIES_QUERY_KEY = ['linked-identities'] as const;

// v1.39.10 — backs the Profile tab's Connect/Disconnect row: 1 relevant identity shows
// "Connect existing Account", 2 shows "Disconnect other Account". Not added to any offline
// persistence list — identity state is security-relevant and requires a live connection to
// act on anyway (see useLinkExistingAccount.ts).
export function useLinkedIdentities() {
  return useQuery({
    queryKey: LINKED_IDENTITIES_QUERY_KEY,
    queryFn: getLinkedIdentities,
  });
}

export function useUnlinkIdentity() {
  const queryClient = useQueryClient();
  return useMutation({
    // v1.39.11 — the Sentry event for the "Manual linking is disabled" AuthApiError came
    // through tagged `mutationKey: unknown`, which cost real diagnosis time. Not added to
    // PERSISTED_MUTATION_KEYS: identity changes must never be queued offline.
    mutationKey: ['unlink-identity'],
    mutationFn: (identity: UserIdentity) => unlinkProviderIdentity(identity),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: LINKED_IDENTITIES_QUERY_KEY });
    },
  });
}
