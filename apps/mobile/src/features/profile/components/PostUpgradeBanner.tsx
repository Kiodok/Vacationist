import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon } from '@vacationist/ui';

interface Props {
  onPress: () => void;
  onDismiss: () => void;
}

// Growth Loop batch (v1.41.0), Item 2.1 — one-time banner shown right after a guest's account
// converts to real, distinct from GuestUpgradeBanner (which only shows *while* is_guest) and
// from the planning_nudge/guest_nudge crons.
export function PostUpgradeBanner({ onPress, onDismiss }: Props) {
  const { t } = useTranslation('profile');
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-sm bg-surface border border-primary rounded-md px-md py-sm"
    >
      <ThemedIcon name="sparkles-outline" size={20} color={colors.primary} />
      <View className="flex-1">
        <Text className="text-body text-text-primary font-semibold">{t('guest.postUpgradeCta.title')}</Text>
        <Text className="text-body-small text-text-muted">{t('guest.postUpgradeCta.subtitle')}</Text>
      </View>
      <Pressable onPress={onDismiss} hitSlop={8} className="p-xs">
        <ThemedIcon name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
}
