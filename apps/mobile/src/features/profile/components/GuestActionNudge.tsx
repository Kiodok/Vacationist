import { Pressable, Text, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface Props {
  onPress: () => void;
}

/**
 * Guest Conversion batch (v1.40.0), Item 1 — drop-in replacement for a silently hidden
 * guest-restricted control (a create button, an archive/delete action row). Reuses the same
 * 'profile' i18n copy as GuestUpgradeBanner/GuestUpgradeSheet rather than per-screen strings,
 * since the message is identical everywhere this appears.
 */
export function GuestActionNudge({ onPress }: Props) {
  const { t } = useTranslation('profile');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-xs px-md py-sm rounded-sm bg-surface border border-primary"
      style={isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : undefined}
    >
      <ThemedIcon name="person-add-outline" size={16} color={colors.primary} />
      <Text className="text-body-small text-primary font-medium">{t('guest.actionNudge')}</Text>
    </Pressable>
  );
}
