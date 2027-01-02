import { useCallback, useEffect } from 'react';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useAppForeground } from '../../../hooks/useAppForeground';

/**
 * Global mystery-activity visibility reconciliation on app foreground and
 * reconnect. Per-trip filtered Realtime subscriptions (`mystery-changes:<tripId>`)
 * live in `useTripRealtime(tripId)`.
 */
export function useMysteryVisibility(userId?: string, zone?: string | null) {
  const client = useQueryClient();
  const reconcile = useCallback(() => {
    void client.invalidateQueries({
      predicate: ({ queryKey: key }) =>
        key[0] === 'global-calendar-activities' ||
        (key[0] === 'trips' && key[2] === 'activities') ||
        (key[0] === 'activities' && key.length === 2),
    });
  }, [client]);
  useAppForeground(reconcile, !!userId);
  useEffect(() => {
    if (!userId) return;
    const reconnect = onlineManager.subscribe((online) => {
      if (online) reconcile();
    });
    return () => {
      reconnect();
    };
  }, [client, userId, zone, reconcile]);
}
