import { Stack, useLocalSearchParams } from 'expo-router';
import { useThemeColors } from '@vacationist/ui';
import { ThemeVarsProvider } from '../../../src/components/ThemeVarsProvider';
import { useTripOfflinePrefetch } from '../../../src/features/trips/hooks/useTripOfflinePrefetch';
import { GuestContributionNudgeOverlay } from '../../../src/features/profile/components/GuestContributionNudgeOverlay';

export default function TripDetailLayout() {
  const tc = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Warm every tab's data (+ member avatars) into the offline cache while online.
  useTripOfflinePrefetch(id);
  return (
    <Stack
      screenLayout={({ children }) => (
        <ThemeVarsProvider>
          {children}
          {/* Guest Conversion batch (v1.40.0), Item 2 — mounted once here so it floats over
              whichever tab is active instead of being duplicated per screen. */}
          {id && <GuestContributionNudgeOverlay tripId={id} />}
        </ThemeVarsProvider>
      )}
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tc.background },
        animation: 'slide_from_right',
      }}
    />
  );
}
