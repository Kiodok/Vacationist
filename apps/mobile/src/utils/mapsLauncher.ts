import { Linking, Platform } from 'react-native';
import {
  buildAppleMapsRouteUrl,
  buildGoogleMapsRouteUrl,
  type DayMapStop,
} from '@vacationist/utils';
import { storage } from './mmkvStorage';
import { safeLocalStorageGet, safeLocalStorageSet } from './webLocalStorage';

export type MapsProvider = 'apple' | 'google';

const MAPS_PROVIDER_KEY = 'maps_provider_v1';

export function getSavedMapsProvider(): MapsProvider | null {
  if (Platform.OS === 'web') {
    const val = safeLocalStorageGet(MAPS_PROVIDER_KEY);
    return val === 'apple' || val === 'google' ? val : null;
  }
  const val = storage.getString(MAPS_PROVIDER_KEY);
  return val === 'apple' || val === 'google' ? val : null;
}

export function saveMapsProvider(provider: MapsProvider): void {
  if (Platform.OS === 'web') {
    safeLocalStorageSet(MAPS_PROVIDER_KEY, provider);
  } else {
    storage.set(MAPS_PROVIDER_KEY, provider);
  }
}

export async function openStopsInMaps(
  stops: DayMapStop[],
  options: { startFromCurrentLocation: boolean; provider: MapsProvider },
): Promise<{ opened: boolean; includedCount: number; truncatedCount: number }> {
  const result =
    options.provider === 'apple'
      ? buildAppleMapsRouteUrl(stops, { startFromCurrentLocation: options.startFromCurrentLocation })
      : buildGoogleMapsRouteUrl(stops, { startFromCurrentLocation: options.startFromCurrentLocation });

  if (!result) {
    return { opened: false, includedCount: 0, truncatedCount: 0 };
  }

  await Linking.openURL(result.url);
  return {
    opened: true,
    includedCount: result.includedCount,
    truncatedCount: result.truncatedCount,
  };
}
