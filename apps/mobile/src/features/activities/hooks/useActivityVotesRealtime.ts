import { useEffect, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAppForeground } from '../../../hooks/useAppForeground';
import { subscribeToActivityVotingRealtime, unsubscribeFromActivityVoting } from '@vacationist/api';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Activity, ActivityVote } from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { useToastStore } from '../../../stores/toastStore';
import { applyActivityCacheOp } from '../utils/activityCache';

const BACKOFF_DELAYS = [2000, 5000, 10000, 30000];

export function useActivityVotesRealtime(tripId: string) {
  const queryClient = useQueryClient();
  const channelRef = useRef<RealtimeChannel | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffIndexRef = useRef(0);
  // Whether we've ever reached SUBSCRIBED before, for this hook instance —
  // distinguishes the initial subscribe (right after a fresh mount, which
  // already did its own fresh query fetch) from a genuine reconnect
  // (recovering from a disconnect, where missed updates need reconciling).
  const hasSubscribedBeforeRef = useRef(false);

  const cleanup = useCallback(() => {
    if (channelRef.current) {
      unsubscribeFromActivityVoting(channelRef.current);
      channelRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const reconcile = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activities'] });
    queryClient.invalidateQueries({ queryKey: ['activities'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
    queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
    queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
    queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
  }, [queryClient, tripId]);

  const subscribe = useCallback(() => {
    cleanup();

    const channel = subscribeToActivityVotingRealtime(
      tripId,
      {
        onVoteInsert: (vote) => {
          queryClient.setQueryData<ActivityVote[]>(
            ['activities', vote.activity_id, 'votes'],
            (old) => {
              if (!old) return [vote];
              if (old.some((v) => v.id === vote.id)) return old;
              const withoutUser = old.filter((v) => v.user_id !== vote.user_id);
              return [...withoutUser, vote];
            },
          );
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
        },
        onVoteUpdate: (vote) => {
          queryClient.setQueryData<ActivityVote[]>(
            ['activities', vote.activity_id, 'votes'],
            (old) => {
              if (!old) return [vote];
              const withoutUser = old.filter((v) => v.user_id !== vote.user_id);
              return [...withoutUser, vote];
            },
          );
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
        },
        onVoteDelete: (oldVote) => {
          if (oldVote.activity_id) {
            queryClient.setQueryData<ActivityVote[]>(
              ['activities', oldVote.activity_id, 'votes'],
              (old) => old?.filter((v) => v.id !== oldVote.id),
            );
            queryClient.invalidateQueries({
              queryKey: ['activities', oldVote.activity_id, 'votes'],
            });
          } else {
            queryClient.invalidateQueries({ queryKey: ['activities'] });
          }
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
          queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
          queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
        },
        onActivityUpdate: (activity) => {
          // Hidden transitions arrive separately via activity_changes.
          if (activity.is_mystery) return;
          const previousActivity = queryClient.getQueryData<Activity>(['activities', activity.id]);
          const listActivities = queryClient.getQueryData<Activity[]>(['trips', tripId, 'activities', 'all']);
          const prev = previousActivity ?? listActivities?.find((a) => a.id === activity.id);
          const justRevealedBlind =
            !!prev?.blind_voting &&
            !prev.votes_revealed_at &&
            (!!activity.votes_revealed_at || !activity.voting_open);

          if (prev?.is_mystery) return;
          applyActivityCacheOp(queryClient, tripId, { kind: 'replace', activity });

          if (justRevealedBlind) {
            queryClient.invalidateQueries({ queryKey: ['activities', activity.id, 'votes'] });
            queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activity-votes'] });
            queryClient.invalidateQueries({ queryKey: ['activity-votes', 'trips'] });
            queryClient.invalidateQueries({ queryKey: ['activity-votes-batch'] });
            queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'blind-vote-counts'] });
            useToastStore.getState().addToast('success', i18n.t('activities:toast.blindVotesGroupReveal', { title: activity.title }));
          }
        },
      },
      (status) => {
        if (status === 'SUBSCRIBED') {
          backoffIndexRef.current = 0;
          // Only reconcile (invalidate + refetch the activities list) on an
          // actual reconnect. The very first subscribe after mount races
          // against the query's own just-completed fresh fetch — invalidating
          // again here was a redundant refetch on every single mount, for no
          // benefit (nothing could have been missed before the channel even
          // existed). It also risked interrupting the deep-link scroll/highlight
          // sequence, which schedules its own delayed visual cues right in this
          // same post-mount window.
          if (hasSubscribedBeforeRef.current) {
            reconcile();
          }
          hasSubscribedBeforeRef.current = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          const delay = BACKOFF_DELAYS[Math.min(backoffIndexRef.current, BACKOFF_DELAYS.length - 1)];
          backoffIndexRef.current++;
          reconnectTimerRef.current = setTimeout(() => {
            subscribe();
            reconcile();
          }, delay);
        }
      },
    );

    channelRef.current = channel;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, queryClient, cleanup, reconcile]);

  useAppForeground(() => {
    subscribe();
    reconcile();
  }, !!tripId);

  useEffect(() => {
    if (!tripId) return;
    subscribe();
    return cleanup;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, subscribe, cleanup]);
}
