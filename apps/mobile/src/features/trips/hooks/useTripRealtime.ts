import { useEffect, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAppForeground } from '../../../hooks/useAppForeground';
import {
  subscribeToTripRealtime,
  unsubscribeFromTrip,
  subscribeToMysteryChanges,
  unsubscribeFromMysteryChanges,
} from '@vacationist/api';
import { invalidateCostQueries } from '../../../utils/queryClient';
import { evictActivityDetails } from '../../activities/utils/activityCache';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Trip } from '@vacationist/types';

const BACKOFF_DELAYS = [2000, 5000, 10000, 30000];

export function useTripRealtime(tripId: string) {
  const queryClient = useQueryClient();
  const channelRef = useRef<RealtimeChannel | null>(null);
  const mysteryChannelRef = useRef<RealtimeChannel | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mysteryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffIndexRef = useRef(0);
  const mysteryBackoffRef = useRef(0);

  const cleanup = useCallback(() => {
    if (channelRef.current) {
      unsubscribeFromTrip(channelRef.current);
      channelRef.current = null;
    }
    if (mysteryChannelRef.current) {
      unsubscribeFromMysteryChanges(mysteryChannelRef.current);
      mysteryChannelRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (mysteryTimerRef.current) {
      clearTimeout(mysteryTimerRef.current);
      mysteryTimerRef.current = null;
    }
  }, []);

  const reconcile = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['trips', tripId] });
    queryClient.invalidateQueries({ queryKey: ['trips'], exact: true });
  }, [queryClient, tripId]);

  const subscribe = useCallback(() => {
    cleanup();

    const channel = subscribeToTripRealtime(
      tripId,
      {
        onUpdate: (updatedTrip: Trip) => {
          // Surgically update the detail cache, preserving member_count from old data.
          queryClient.setQueryData<Trip & { member_count: number }>(
            ['trips', tripId],
            (old) => (old ? { ...old, ...updatedTrip } : old),
          );
          // Refresh the trip list so the card title/dates stay in sync.
          queryClient.invalidateQueries({ queryKey: ['trips'], exact: true });
        },
      },
      (status) => {
        if (status === 'SUBSCRIBED') {
          backoffIndexRef.current = 0;
          reconcile();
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

    const subscribeMystery = () => {
      if (mysteryChannelRef.current) {
        unsubscribeFromMysteryChanges(mysteryChannelRef.current);
        mysteryChannelRef.current = null;
      }
      mysteryChannelRef.current = subscribeToMysteryChanges(
        tripId,
        (activityId) => {
          evictActivityDetails(queryClient, tripId, activityId);
          invalidateCostQueries(tripId);
        },
        (status) => {
          if (status === 'SUBSCRIBED') {
            mysteryBackoffRef.current = 0;
            queryClient.invalidateQueries({ queryKey: ['trips', tripId, 'activities'] });
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            const delay = BACKOFF_DELAYS[Math.min(mysteryBackoffRef.current, BACKOFF_DELAYS.length - 1)];
            mysteryBackoffRef.current++;
            mysteryTimerRef.current = setTimeout(subscribeMystery, delay);
          }
        },
      );
    };
    subscribeMystery();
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
