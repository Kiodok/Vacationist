import { View, Text, Pressable, Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { useTranslation } from 'react-i18next';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { useNotificationPermission } from '../hooks/useNotificationPermission';
import { registerForPushNotificationsAsync } from '../utils/registerForPushNotifications';
import { registerForWebPushAsync } from '../utils/registerForWebPush';

/**
 * Self-hiding Profile-tab recovery row for a denied/un-asked OS or browser notification
 * permission — added when the first-launch tutorial was removed (it used to sit over the
 * boot-time permission prompt, and a rushed "Skip" tap could dismiss that dialog too, leaving
 * users with no way back). Renders nothing once permission is granted.
 */
export function NotificationPermissionBanner() {
  const { t } = useTranslation('profile');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { state, refresh } = useNotificationPermission();

  if (state === 'granted' || state === 'unknown') return null;

  async function handleEnable() {
    if (Platform.OS === 'web') {
      await registerForWebPushAsync();
    } else {
      await registerForPushNotificationsAsync();
    }
    refresh();
  }

  return (
    <View
      className="gap-xs bg-surface border border-primary rounded-md px-md py-sm"
      style={isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } as object : undefined}
    >
      <View className="flex-row items-center gap-sm">
        <ThemedIcon name="notifications-off-outline" size={20} color={colors.primary} />
        <View className="flex-1">
          <Text className="text-body text-text-primary font-semibold">{t('notificationPermission.title')}</Text>
          <Text className="text-body-small text-text-muted">{t('notificationPermission.body')}</Text>
        </View>
      </View>

      {state === 'askable' ? (
        <Pressable
          onPress={handleEnable}
          className="self-start bg-primary rounded-sm px-md py-xs"
        >
          <Text
            className="text-body-small font-semibold"
            style={{ color: isColorful ? colors.surface : '#ffffff' }}
          >
            {t('notificationPermission.enable')}
          </Text>
        </Pressable>
      ) : Platform.OS === 'web' ? (
        <Text className="text-body-small text-text-muted">{t('notificationPermission.webHint')}</Text>
      ) : (
        <Pressable
          onPress={() => Linking.openSettings()}
          className="self-start bg-primary rounded-sm px-md py-xs"
        >
          <Text
            className="text-body-small font-semibold"
            style={{ color: isColorful ? colors.surface : '#ffffff' }}
          >
            {t('notificationPermission.openSettings')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
