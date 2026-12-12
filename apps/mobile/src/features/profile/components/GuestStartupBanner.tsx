import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon } from '@vacationist/ui';

interface Props {
  onPress: () => void;
  onDismiss: () => void;
}

// Growth Loop batch (v1.41.0), Item 2.3 — frequency-capped startup banner for guests, shown
// on the Trips-tab home screen starting with the 3rd app open. Non-blocking, always
// dismissible (dismiss snoozes it for 2 weeks via appOpenCounter.ts) — never a modal.
export function GuestStartupBanner({ onPress, onDismiss }: Props) {
  const { t } = useTranslation('profile');
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-sm bg-surface border border-primary rounded-md px-md py-sm"
    >
      <ThemedIcon name="person-add-outline" size={20} color={colors.primary} />
      <View className="flex-1">
        <Text className="text-body text-text-primary font-semibold">{t('guest.startupBanner.title')}</Text>
        <Text className="text-body-small text-text-muted">{t('guest.startupBanner.subtitle')}</Text>
      </View>
      <Pressable onPress={onDismiss} hitSlop={8} className="p-xs">
        <ThemedIcon name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
}
