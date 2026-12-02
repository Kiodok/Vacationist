import { useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { useGuestNudgeStore } from '../../../stores/guestNudgeStore';
import { GuestUpgradeSheet } from './GuestUpgradeSheet';
import { trackFeatureEvent } from '../../../utils/trackFeatureEvent';

interface Props {
  tripId: string;
}

/**
 * Guest Conversion batch (v1.40.0), Item 2 — mounted once in app/trip/[id]/_layout.tsx so it
 * floats over whichever tab is active, rather than being duplicated per screen. Shown when
 * triggerGuestContributionNudge (apps/mobile/src/utils) marks this trip as pending.
 */
export function GuestContributionNudgeOverlay({ tripId }: Props) {
  const { t } = useTranslation('profile');
  const insets = useSafeAreaInsets();
  const pendingTripId = useGuestNudgeStore((s) => s.pendingTripId);
  const clear = useGuestNudgeStore((s) => s.clear);
  const [sheetVisible, setSheetVisible] = useState(false);
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';

  if (pendingTripId !== tripId) return null;

  return (
    <>
      <View
        className="absolute left-md right-md bg-surface border border-primary rounded-md px-md py-sm flex-row items-center gap-sm"
        style={{
          bottom: insets.bottom + 16,
          ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
        }}
      >
        <ThemedIcon name="save-outline" size={20} color={colors.primary} />
        <View className="flex-1">
          <Text className="text-body-small text-text-primary font-semibold">
            {t('guest.contributionNudge.title')}
          </Text>
          <Text className="text-label text-text-muted">{t('guest.contributionNudge.subtitle')}</Text>
        </View>
        <Pressable
          onPress={() => {
            trackFeatureEvent('guest_upgrade_prompted');
            setSheetVisible(true);
          }}
          hitSlop={8}
        >
          <Text className="text-body-small text-primary font-semibold">
            {t('guest.contributionNudge.cta')}
          </Text>
        </Pressable>
        <Pressable onPress={clear} hitSlop={8}>
          <ThemedIcon name="close" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      <GuestUpgradeSheet
        visible={sheetVisible}
        onClose={() => {
          setSheetVisible(false);
          clear();
        }}
      />
    </>
  );
}
