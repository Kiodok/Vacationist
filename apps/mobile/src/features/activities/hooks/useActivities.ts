import { revealInterval } from '../utils/revealInterval';
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getActivitiesPage,
  ACTIVITY_PAGE_SIZE,
  getAllActivities,
  getActivity,
  createActivity,
  updateActivity,
  softDeleteActivity,
  closeActivityVoting,
  reopenActivityVoting,
  revealActivityVotes,
  revealMysteryActivity,
} from '@vacationist/api';
import type {
  Activity,
  ActivityVote,
  CreateActivityVariables,
  UpdateActivityVariables,
  DeleteActivityVariables,
  CloseActivityVotingVariables,
  ReopenActivityVotingVariables,
  RevealActivityVotesVariables,
  RevealMysteryActivityVariables,
} from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { createOptimisticId, isQueryableId } from '../../../utils/optimisticId';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { activitiesPageKey, allActivitiesKey } from '../utils/activityKeys';
import {
  applyActivityCacheOp,
  snapshotActivityCaches,
  restoreActivityCaches,
  type ActivityCacheSnapshot,
} from '../utils/activityCache';

/** Paged feed for the activities tab. Not for whole-trip consumers — see useAllActivities. */
export function useActivities(tripId: string) {
  return useInfiniteQuery({
    queryKey: activitiesPageKey(tripId),
    // The `as number` cast matches the established pattern in useExpenses.ts —
    // TanStack's inferred TPageParam widens to `unknown` in this codebase's
    // version pairing even with a typed initialPageParam.
    queryFn: ({ pageParam }) => getActivitiesPage(tripId, (pageParam as number) ?? 0),
    initialPageParam: 0,
    refetchInterval: q => revealInterval(q.state.data?.pages.flatMap(page => page.items)),
    // Offset from page COUNT, not summed item lengths — an optimistic
    // insert/remove mutates a page's items[] and would otherwise corrupt the
    // next offset.
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * ACTIVITY_PAGE_SIZE : undefined,
    retry: 2,
    enabled: !!tripId,
  });
}

/**
 * Every non-deleted activity for a trip, unpaginated. For consumers that are
 * semantically whole-trip — calendar grouping, markdown export, highlight
 * selection, full-list search — never the paged activities-tab feed
 * (`useActivities`), so they never silently see only the first page.
 */
export function useAllActivities(tripId: string, enabled = true) {
  return useQuery({
    queryKey: allActivitiesKey(tripId),
    queryFn: () => getAllActivities(tripId),
    refetchInterval: q => revealInterval(q.state.data),
    retry: 2,
    enabled: !!tripId && enabled,
  });
}

export function useActivity(activityId: string) {
  return useQuery({
    queryKey: ['activities', activityId],
    queryFn: () => getActivity(activityId),
    refetchInterval: q => revealInterval(q.state.data ? [q.state.data] : []),
    retry: 2,
    enabled: isQueryableId(activityId),
  });
}

export function useCreateActivity() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<Activity, Error, CreateActivityVariables, { snapshot: ActivityCacheSnapshot }>({
    mutationKey: ['createActivity'],
    mutationFn: ({ tripId, input }) => createActivity(tripId, input),
    onMutate: async ({ tripId, input }) => {
      await queryClient.cancelQueries({ queryKey: activitiesPageKey(tripId) });
      const snapshot = snapshotActivityCaches(queryClient, tripId);

      const userId = useAuthStore.getState().user?.id ?? '';
      const optimistic: Activity = {
        id: createOptimisticId(),
        trip_id: tripId,
        title: input.title,
        description: input.description ?? null,
        category: input.category ?? null,
        cost_estimate: input.cost_estimate ?? null,
        currency: input.currency,
        activity_date: input.activity_date ?? null,
        start_time: input.start_time ?? null,
        end_time: input.end_time ?? null,
        external_url: input.external_url ?? null,
        maps_url: input.maps_url ?? null,
        link_preview: input.link_preview ?? null,
        status: 'planned',
        voting_open: !input.is_mystery,
        auto_close: input.is_mystery ? false : (input.auto_close ?? false),
        blind_voting: input.is_mystery ? false : (input.blind_voting ?? false),
        votes_revealed_at: null,
        voting_closes_at: input.is_mystery ? null : (input.voting_closes_at ?? null),
        is_mystery: input.is_mystery ?? false,
        mystery_hint: input.is_mystery ? (input.mystery_hint ?? null) : null,
        mystery_reveal_date: input.is_mystery ? (input.mystery_reveal_date ?? null) : null,
        mystery_reveal_time: input.is_mystery ? (input.mystery_reveal_time ?? null) : null,
        mystery_revealed_at: null,
        reservation_required: input.reservation_required ?? false,
        documents_enabled: input.documents_enabled ?? false,
        created_by: userId,
        created_at: new Date().toISOString(),
        deleted_at: null,
      };

      applyActivityCacheOp(queryClient, tripId, { kind: 'insert', activity: optimistic });

      return { snapshot };
    },
    onError: (err, { tripId }, context) => {
      if (context !== undefined) {
        restoreActivityCaches(queryClient, tripId, context.snapshot);
      }
      if (__DEV__) console.error('[createActivity]', err);
      addToast('error', i18n.t('activities:toast.createFailed'));
    },
  });
}

// onSuccess (invalidation + toast) lives in mutationDefaults so it also fires
// for persisted mutations replayed after a cold start. Hooks keep onMutate
// (optimistic update) and onError (rollback + toast).

export function useUpdateActivity() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<Activity, Error, UpdateActivityVariables, { snapshot: ActivityCacheSnapshot }>({
    mutationKey: ['updateActivity'],
    mutationFn: ({ activityId, input }) => updateActivity(activityId, input),
    onMutate: async ({ activityId, tripId, input }) => {
      await queryClient.cancelQueries({ queryKey: activitiesPageKey(tripId) });
      const snapshot = snapshotActivityCaches(queryClient, tripId);
      applyActivityCacheOp(queryClient, tripId, { kind: 'patch', id: activityId, patch: input });
      return { snapshot };
    },
    onError: (error, { tripId, activityId }, context) => {
      if (context !== undefined) {
        restoreActivityCaches(queryClient, tripId, context.snapshot);
      }
      void queryClient.resetQueries({ queryKey: ['activities', activityId], exact: true });
      addToast('error', i18n.t(error.message === 'MYSTERY_HAS_VOTES'
        ? 'activities:toast.mysteryHasVotes' : 'activities:toast.updateFailed'));
    },
  });
}

export function useDeleteActivity() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<void, Error, DeleteActivityVariables, { snapshot: ActivityCacheSnapshot }>({
    mutationKey: ['deleteActivity'],
    mutationFn: ({ activityId }) => softDeleteActivity(activityId),
    onMutate: async ({ activityId, tripId }) => {
      await queryClient.cancelQueries({ queryKey: activitiesPageKey(tripId) });
      const snapshot = snapshotActivityCaches(queryClient, tripId);
      applyActivityCacheOp(queryClient, tripId, { kind: 'remove', id: activityId });
      return { snapshot };
    },
    onError: (error, { tripId }, context) => {
      if (context !== undefined) {
        restoreActivityCaches(queryClient, tripId, context.snapshot);
      }
      addToast('error', error.message || i18n.t('activities:toast.deleteFailed'));
    },
  });
}

function useSetVotingOpen(
  mutationKey: 'closeActivityVoting' | 'reopenActivityVoting',
  votingOpen: boolean,
) {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  type Context = { snapshot: ActivityCacheSnapshot; previousVotes: ActivityVote[] | undefined };

  return useMutation<void, Error, CloseActivityVotingVariables, Context>({
    mutationKey: [mutationKey],
    mutationFn: ({ activityId }) =>
      votingOpen ? reopenActivityVoting(activityId) : closeActivityVoting(activityId),
    onMutate: async ({ activityId, tripId }) => {
      await queryClient.cancelQueries({ queryKey: activitiesPageKey(tripId) });
      const snapshot = snapshotActivityCaches(queryClient, tripId);
      applyActivityCacheOp(queryClient, tripId, {
        kind: 'patch',
        id: activityId,
        patch: { voting_open: votingOpen },
      });

      let previousVotes: ActivityVote[] | undefined;
      if (!votingOpen) {
        await queryClient.cancelQueries({ queryKey: ['activities', activityId, 'votes'] });
        previousVotes = queryClient.getQueryData<ActivityVote[]>(['activities', activityId, 'votes']);
        queryClient.setQueryData<ActivityVote[]>(
          ['activities', activityId, 'votes'],
          (old) => old?.filter((v) => v.vote !== 'group_blocker'),
        );
      }

      return { snapshot, previousVotes };
    },
    onError: (_err, { activityId, tripId }, context) => {
      if (context !== undefined) {
        restoreActivityCaches(queryClient, tripId, context.snapshot);
        if (context.previousVotes !== undefined) {
          queryClient.setQueryData(['activities', activityId, 'votes'], context.previousVotes);
        }
      }
      addToast(
        'error',
        i18n.t(votingOpen ? 'activities:toast.reopenVotingFailed' : 'activities:toast.closeVotingFailed'),
      );
    },
  });
}

export function useCloseVoting() {
  return useSetVotingOpen('closeActivityVoting', false);
}

export function useReopenVoting() {
  return useSetVotingOpen('reopenActivityVoting', true);
}

export function useRevealActivityVotes() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<void, Error, RevealActivityVotesVariables>({
    mutationFn: ({ activityId }) => revealActivityVotes(activityId),
    onSuccess: (_data, { activityId, tripId }) => {
      applyActivityCacheOp(queryClient, tripId, {
        kind: 'patch',
        id: activityId,
        patch: { votes_revealed_at: new Date().toISOString() },
      });
      queryClient.invalidateQueries({ queryKey: ['activities', activityId, 'votes'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activities'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
      queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
      queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
      addToast('success', i18n.t('activities:toast.votesRevealed'));
    },
    onError: () => {
      addToast('error', i18n.t('activities:toast.revealVotesFailed'));
    },
  });
}

export function useRevealMysteryActivity() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<void, Error, RevealMysteryActivityVariables>({
    mutationFn: ({ activityId }) => revealMysteryActivity(activityId),
    onSuccess: (_data, { activityId, tripId }) => {
      applyActivityCacheOp(queryClient, tripId, {
        kind: 'patch',
        id: activityId,
        patch: { mystery_revealed_at: new Date().toISOString() },
      });
      queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activities'] });
      addToast('success', i18n.t('activities:toast.mysteryRevealed'));
    },
    onError: () => {
      addToast('error', i18n.t('activities:toast.revealMysteryFailed'));
    },
  });
}
