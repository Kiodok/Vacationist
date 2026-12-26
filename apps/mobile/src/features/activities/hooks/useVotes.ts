import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getActivityVotes, getTripActivityVotes, getActivityVotesForTrips, castActivityVote, getTripBlindVoteCounts } from '@vacationist/api';
import type { ActivityVote, CastActivityVoteVariables, RemoveActivityVoteVariables } from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { createOptimisticId, isQueryableId } from '../../../utils/optimisticId';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { triggerGuestContributionNudge } from '../../../utils/triggerGuestContributionNudge';
import { addSentryBreadcrumb } from '../../../utils/sentry';

export function useActivityVotes(activityId: string) {
  return useQuery({
    queryKey: ['activities', activityId, 'votes'],
    queryFn: () => getActivityVotes(activityId),
    retry: 2,
    enabled: isQueryableId(activityId),
  });
}

/** Every vote for every activity in one trip. Key is stable per trip — unlike
 *  the old activity-id-list-keyed batch query, adding/paging activities never
 *  mints a new cache key or forces a refetch. */
export function useTripActivityVotes(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'activity-votes'],
    queryFn: () => getTripActivityVotes(tripId),
    retry: 2,
    enabled: !!tripId,
  });
}

/** Cross-trip variant for the global (all-trips) calendar. Keyed by trip id
 *  list, which is bounded by the user's trip membership count, not activity
 *  count. */
export function useActivityVotesForTrips(tripIds: string[]) {
  const sortedTripIds = [...tripIds].sort();
  return useQuery({
    queryKey: ['activity-votes', 'trips', ...sortedTripIds],
    queryFn: () => getActivityVotesForTrips(sortedTripIds),
    retry: 2,
    enabled: sortedTripIds.length > 0,
  });
}

export function useTripBlindVoteCounts(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'blind-vote-counts'],
    queryFn: () => getTripBlindVoteCounts(tripId),
    retry: 2,
    enabled: !!tripId,
  });
}

export function useCastVote() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<ActivityVote, Error, CastActivityVoteVariables, { previous: ActivityVote[] | undefined }>({
    mutationKey: ['castActivityVote'],
    mutationFn: ({ vote, activityId }) => castActivityVote(activityId, vote),
    onMutate: async ({ vote, activityId, tripId }) => {
      await queryClient.cancelQueries({ queryKey: ['activities', activityId, 'votes'] });
      const previous = queryClient.getQueryData<ActivityVote[]>(['activities', activityId, 'votes']);
      // `previous ?? []` (not `if (previous)`): offline, this query is never prefetched
      // per-entity, so `previous` is undefined the first time — the guard used to make an
      // offline vote silently do nothing (it queues and syncs, but looks broken until
      // reconnect). Seeding from an empty array always writes the optimistic row.
      const base = previous ?? [];
      const exists = base.findIndex((v) => v.user_id === currentUserId);
      const optimistic: ActivityVote[] =
        exists >= 0
          ? base.map((v) => (v.user_id === currentUserId ? { ...v, vote } : v))
            : [...base, { id: createOptimisticId(), activity_id: activityId, trip_id: tripId, user_id: currentUserId!, vote, created_at: new Date().toISOString() }];
      queryClient.setQueryData(['activities', activityId, 'votes'], optimistic);
      return { previous };
    },
    onSuccess: (_data, { activityId, tripId }) => {
      queryClient.invalidateQueries({ queryKey: ['activities', activityId, 'votes'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activities'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
      queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
      queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
      // Pre-existing gap found alongside the Guest Conversion batch (v1.40.0): this hook defines
      // its own onSuccess, which — same defaults-override mechanics as mutationDefaults.ts's
      // comments elsewhere — fully replaces, not merges with, the ['castActivityVote'] default's
      // onSuccess below, silently dropping its addSentryBreadcrumb call in-session (defaults only
      // run on cold-start replay, when no hook is mounted).
      addSentryBreadcrumb('vote', 'Activity vote cast', { tripId });
      triggerGuestContributionNudge(tripId);
    },
    onError: (_error, { activityId }, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['activities', activityId, 'votes'], context.previous);
      }
      addToast('error', i18n.t('activities:toast.voteFailed'));
    },
  });
}

// Persisted (mutationFn + onSuccess in mutationDefaults) so a vote removal made
// offline replays after a cold start. Call `.mutate({ activityId, tripId })`.
export function useRemoveVote() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<void, Error, RemoveActivityVoteVariables, { previous: ActivityVote[] | undefined }>({
    mutationKey: ['removeActivityVote'],
    onMutate: async ({ activityId }) => {
      await queryClient.cancelQueries({ queryKey: ['activities', activityId, 'votes'] });
      const previous = queryClient.getQueryData<ActivityVote[]>(['activities', activityId, 'votes']);
      queryClient.setQueryData<ActivityVote[]>(
        ['activities', activityId, 'votes'],
        (old) => (old ?? []).filter((v) => v.user_id !== currentUserId),
      );
      return { previous };
    },
    onError: (_err, { activityId }, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['activities', activityId, 'votes'], context.previous);
      }
      addToast('error', i18n.t('activities:toast.removeVoteFailed'));
    },
  });
}
