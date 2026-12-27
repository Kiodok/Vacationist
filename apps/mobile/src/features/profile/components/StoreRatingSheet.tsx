import { View, Text, Modal, Pressable, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemedIcon, useResolvedTheme, useThemeColors } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { useStoreRatingSheetStore } from '../../../stores/storeRatingSheetStore';
import { useAuthStore } from '../../../stores/authStore';
import { recordRatedForever, recordSheetSnoozed } from '../../../utils/storeReviewState';
import { openStoreReviewOrFallback } from '../../../utils/openStoreReview';

interface StoreRatingSheetProps {
  visible: boolean;
  onRateNow: () => void;
  onAlreadyRated: () => void;
  onLater: () => void;
}

/**
 * Policy-compliant monthly store rating sheet (v1.42.1, A1).
 *
 * Intentionally has NO custom 1–5 star picker and NO review gating (Apple Guideline 5.6.1 &
 * Google Play In-App Review policy). Opens the store review page directly on explicit tap so
 * OS quotas can never silently swallow the action.
 */
export function StoreRatingSheet({
  visible,
  onRateNow,
  onAlreadyRated,
  onLater,
}: StoreRatingSheetProps) {
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const theme = useResolvedTheme();
  const tc = useThemeColors();
  const isColorful = theme === 'colorful';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onLater}>
      <SwipeToDismiss
        onDismiss={onLater}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
        style={{
          paddingBottom: Math.max(insets.bottom, 24) + 8,
          ...(Platform.OS === 'web' ? { maxWidth: 520, width: '100%', alignSelf: 'center' } : {}),
        }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="items-center gap-sm mb-lg">
          <View
            className="w-[52px] h-[52px] rounded-full items-center justify-center mb-xs"
            style={{ backgroundColor: `${tc.primary}22` }}
          >
            <ThemedIcon name="heart-outline" size={26} color={tc.primary} />
          </View>
          <Text className="text-heading-m text-text-primary text-center">
            {t('storeRating.title')}
          </Text>
          <Text className="text-body text-text-secondary text-center px-sm">
            {t('storeRating.subtitle')}
          </Text>
        </View>

        <View className="gap-sm">
          <Pressable
            onPress={onRateNow}
            className="bg-primary rounded-md py-sm items-center justify-center min-h-[48px]"
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <Text
              className="text-body font-semibold"
              style={{ color: isColorful ? tc.surface : '#FFFFFF' }}
            >
              {t('storeRating.rateNow')}
            </Text>
          </Pressable>

          {Platform.OS === 'android' && (
            <Text className="text-body-small text-text-muted text-center px-sm">
              {t('storeRating.androidHint')}
            </Text>
          )}

          <View className="flex-row gap-sm">
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onAlreadyRated}
              className="bg-surface border border-border rounded-md py-sm px-sm items-center justify-center min-h-[44px]"
              style={{ flex: 1 }}
            >
              <Text className="text-body-small text-text-secondary font-medium text-center" numberOfLines={1}>
                {t('storeRating.alreadyRated')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onLater}
              className="bg-surface border border-border rounded-md py-sm px-sm items-center justify-center min-h-[44px]"
              style={{ flex: 1 }}
            >
              <Text className="text-body-small text-text-secondary font-medium text-center" numberOfLines={1}>
                {t('storeRating.later')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </SwipeToDismiss>
    </Modal>
  );
}

/**
 * Globally mounted StoreRatingSheet wired to useStoreRatingSheetStore and storeReviewState.
 * Guarded on an active loaded session so a cold-start push tap never flashes the sheet over
 * the splash screen or /login.
 */
export function GlobalStoreRatingSheet() {
  const visible = useStoreRatingSheetStore((s) => s.visible);
  const close = useStoreRatingSheetStore((s) => s.close);
  const hasSession = useAuthStore((s) => s.hasSession);
  const isLoading = useAuthStore((s) => s.isLoading);

  const isShown = visible && hasSession && !isLoading;

  function handleRateNow() {
    recordRatedForever();
    close();
    void openStoreReviewOrFallback();
  }

  function handleAlreadyRated() {
    recordRatedForever();
    close();
  }

  function handleLater() {
    recordSheetSnoozed();
    close();
  }

  return (
    <StoreRatingSheet
      visible={isShown}
      onRateNow={handleRateNow}
      onAlreadyRated={handleAlreadyRated}
      onLater={handleLater}
    />
  );
}
