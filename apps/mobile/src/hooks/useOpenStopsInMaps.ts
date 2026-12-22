import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import { i18n } from '@vacationist/i18n';
import type { DayMapStop } from '@vacationist/utils';
import {
  getSavedMapsProvider,
  saveMapsProvider,
  openStopsInMaps,
  type MapsProvider,
} from '../utils/mapsLauncher';
import { useToastStore } from '../stores/toastStore';

interface PendingLaunch {
  stops: DayMapStop[];
  startFromCurrentLocation: boolean;
}

/**
 * Platform-aware multi-stop Maps launcher:
 * - Android & Web: opens Google Maps directly in one tap.
 * - iOS: uses saved preference if set, otherwise opens MapsProviderSheet.
 */
export function useOpenStopsInMaps() {
  const [pending, setPending] = useState<PendingLaunch | null>(null);

  const launchWithProvider = useCallback(
    async (stops: DayMapStop[], startFromCurrentLocation: boolean, provider: MapsProvider) => {
      const res = await openStopsInMaps(stops, { startFromCurrentLocation, provider });
      if (res.truncatedCount > 0) {
        useToastStore
          .getState()
          .addToast('warning', i18n.t('common:maps.truncatedNotice', { count: res.includedCount }));
      }
    },
    [],
  );

  const triggerOpenStops = useCallback(
    (stops: DayMapStop[], startFromCurrentLocation: boolean) => {
      if (stops.length === 0) return;
      if (Platform.OS !== 'ios') {
        void launchWithProvider(stops, startFromCurrentLocation, 'google');
        return;
      }
      const saved = getSavedMapsProvider();
      if (saved) {
        void launchWithProvider(stops, startFromCurrentLocation, saved);
        return;
      }
      setPending({ stops, startFromCurrentLocation });
    },
    [launchWithProvider],
  );

  const handleSelectProvider = useCallback(
    (provider: MapsProvider, remember: boolean) => {
      if (remember) saveMapsProvider(provider);
      const current = pending;
      setPending(null);
      if (current) {
        void launchWithProvider(current.stops, current.startFromCurrentLocation, provider);
      }
    },
    [pending, launchWithProvider],
  );

  const handleCloseSheet = useCallback(() => {
    setPending(null);
  }, []);

  return {
    triggerOpenStops,
    providerSheetVisible: pending !== null,
    handleSelectProvider,
    handleCloseSheet,
  };
}
