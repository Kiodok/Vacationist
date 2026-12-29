import { useCallback, useEffect } from 'react';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { subscribeToMysteryChanges } from '@vacationist/api';
import { useAppForeground } from '../../../hooks/useAppForeground';
import { invalidateCostQueries } from '../../../utils/queryClient';
import { evictActivityDetails } from '../utils/activityCache';

export function useMysteryVisibility(userId?: string, zone?: string | null) {
  const client = useQueryClient();
  const reconcile = useCallback(() => {
    void client.invalidateQueries({
      predicate: ({ queryKey: key }) => key[0] === 'global-calendar-activities' ||
        (key[0] === 'trips' && key[2] === 'activities') ||
        (key[0] === 'activities' && key.length === 2),
    });
  }, [client]);
  useAppForeground(reconcile, !!userId);
  useEffect(() => {
    if (!userId) return;
    const unsubscribe = subscribeToMysteryChanges((tripId, id) => {
      evictActivityDetails(client, tripId, id);
      invalidateCostQueries(tripId);
    }, reconcile);
    const reconnect = onlineManager.subscribe((online) => { if (online) reconcile(); });
    return () => { unsubscribe(); reconnect(); };
  }, [client, userId, zone, reconcile]);
}
