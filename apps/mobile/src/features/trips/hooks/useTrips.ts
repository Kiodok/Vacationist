import { onlineManager, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { getTrips, getTrip, getTripTabContent, getTripTabUnread, markTripTabSeen, getMyTripsUnreadSummary, EMPTY_TRIP_TAB_UNREAD, createTrip, createTripFromCalculator, type TripCalculatorImport, softDeleteTrip, TripNotFoundError, looksSessionValid } from '@vacationist/api';
import type { CreateTripInput, Trip, TripTabKey, TripTabUnread, TripUnreadSummary, UpdateTripVariables } from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { trackFeatureEvent } from '../../../utils/trackFeatureEvent';

export function useTrips() {
  const hasSession = useAuthStore((s) => s.hasSession);
  return useQuery({
    queryKey: ['trips'],
    queryFn: getTrips,
    enabled: hasSession,
    retry: 2,
  });
}

export function useTrip(tripId: string) {
  const hasSession = useAuthStore((s) => s.hasSession);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['trips', tripId],
    queryFn: () => getTrip(tripId),
    retry: (failureCount, error) => {
      if (error instanceof TripNotFoundError) return false;
      return failureCount < 2;
    },
    enabled: hasSession && !!tripId,
  });

  // TripNotFoundError means RLS has revoked access (user removed from trip).
  // Purge all cached data for this trip subtree so the user sees a proper error
  // screen instead of stale activities / expenses / members.
  // purgedForTrip tracks which tripId has already been purged to prevent the
  // loop: removeQueries resets state → triggers refetch → same error → repeat.
  const purgedForTrip = useRef<string | null>(null);
  useEffect(() => {
    if (!(query.error instanceof TripNotFoundError) || purgedForTrip.current === tripId) return;
    let cancelled = false;
    void (async () => {
      // `TripNotFoundError` is PGRST116 (0 rows) from `.single()` — genuinely means "removed from
      // the trip", UNLESS the request actually went out on the anon key (an expired token + a
      // failed refresh while offline), which RLS turns into the identical 0-row result. That false
      // negative used to permanently purge — and, within 4s, persist the removal of — a trip the
      // user was never actually removed from (v1.39.0 round 3, "some trips randomly fail to load
      // offline"). Only trust it when the stored session looks like it should have been valid.
      if (!(await looksSessionValid())) return;
      if (cancelled) return;
      purgedForTrip.current = tripId;
      // Cancel any in-flight fetch first so it can't re-insert a stale error
      // entry after the cache is purged.
      await qc.cancelQueries({ queryKey: ['trips', tripId] });
      qc.removeQueries({ queryKey: ['trips', tripId] });
    })();
    return () => {
      cancelled = true;
    };
  }, [query.error, tripId, qc]);

  return query;
}

// "Has data" flags for the tab bar's populated-tab border. Only the active tab
// is ever mounted, so background polling would refresh a flag set nobody is
// looking at — instead this relies on the default staleTime plus an explicit
// invalidate from handleTabChange (index.tsx) each time the user switches tabs.
export function useTripTabContent(tripId: string) {
  const hasSession = useAuthStore((s) => s.hasSession);
  return useQuery({
    queryKey: ['trips', tripId, 'tab-content'],
    queryFn: () => getTripTabContent(tripId),
    enabled: hasSession && !!tripId,
    retry: 2,
  });
}

export function useTripTabUnread(tripId: string) {
  const hasSession = useAuthStore((s) => s.hasSession);
  return useQuery({
    queryKey: ['trips', tripId, 'tab-unread'],
    queryFn: () => getTripTabUnread(tripId),
    enabled: hasSession && !!tripId,
    retry: 2,
    refetchInterval: 30_000,
  });
}

export function useMyTripsUnreadSummary() {
  const hasSession = useAuthStore((s) => s.hasSession);
  return useQuery({
    queryKey: ['trips', 'unread-summary'],
    queryFn: getMyTripsUnreadSummary,
    enabled: hasSession,
    retry: 2,
    refetchInterval: 30_000,
  });
}

// Non-persisted, silent best-effort watermark sync: browsing tabs offline must
// never pause in the cache or spam warning toasts.
export function useMarkTripTabSeen() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { tripId: string; tabKey: TripTabKey }>({
    networkMode: 'always',
    retry: false,
    mutationFn: async ({ tripId, tabKey }) => {
      if (!onlineManager.isOnline()) return;
      await markTripTabSeen(tripId, tabKey);
    },
    onMutate: ({ tripId, tabKey }) => {
      let nextUnread: TripTabUnread | undefined;
      queryClient.setQueryData<TripTabUnread>(
        ['trips', tripId, 'tab-unread'],
        (old) => {
          if (!old || !old[tabKey]) return old;
          nextUnread = { ...old, [tabKey]: false };
          return nextUnread;
        },
      );
      if (nextUnread) {
        const updated = nextUnread;
        const hasAny = Object.values(updated).some(Boolean);
        queryClient.setQueryData<TripUnreadSummary[]>(
          ['trips', 'unread-summary'],
          (old) =>
            old?.map((row) =>
              row.trip_id === tripId
                ? { ...row, has_unread_chat: updated.chat, has_any_unread: hasAny }
                : row,
            ),
        );
      }
    },
    onError: () => {
      // Silent best-effort watermark sync.
    },
  });
}

export { EMPTY_TRIP_TAB_UNREAD };

export function useCreateTrip() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    // A paused non-persisted mutation is removed without resolving mutateAsync.
    // Fail fast so the form can unlock and retry with the same import ID.
    retry: false,
    mutationFn: (input: CreateTripInput & { calculator?: TripCalculatorImport }) => {
      const { calculator, ...trip } = input;
      return calculator ? createTripFromCalculator(trip, calculator) : createTrip(trip);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['trips', data.id], { ...data, member_count: 1 });
      queryClient.invalidateQueries({ queryKey: ['trips'], exact: true });
      addToast('success', i18n.t('trips:toast.created'));
      // A user-created trip is never the demo trip (that's server-side), so no is_example check.
      trackFeatureEvent('trip_created');
    },
    onError: (_error, input) => {
      addToast('error', i18n.t(input.calculator ? 'trips:toast.importFailed' : 'trips:toast.createFailed'));
    },
  });
}

// mutationFn + onSuccess (invalidation + toast) live in mutationDefaults so
// the persisted mutation replays correctly after a cold start.
export function useUpdateTrip() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation<Trip, Error, UpdateTripVariables, { previous: Trip | undefined }>({
    mutationKey: ['updateTrip'],
    onMutate: async ({ tripId, input }) => {
      await queryClient.cancelQueries({ queryKey: ['trips', tripId], exact: true });
      const previous = queryClient.getQueryData<Trip>(['trips', tripId]);
      queryClient.setQueryData<Trip>(
        ['trips', tripId],
        (old) => (old ? { ...old, ...input } : old),
      );
      return { previous };
    },
    onError: (_err, { tripId }, context) => {
      if (context !== undefined) {
        queryClient.setQueryData(['trips', tripId], context.previous);
      }
      addToast('error', i18n.t('trips:toast.updateFailed'));
    },
  });
}

export function useDeleteTrip() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationFn: (tripId: string) => softDeleteTrip(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      addToast('success', i18n.t('trips:toast.deleted'));
    },
    onError: () => {
      addToast('error', i18n.t('trips:toast.deleteFailed'));
    },
  });
}
