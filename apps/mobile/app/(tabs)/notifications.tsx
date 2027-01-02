import { View, Text, Pressable, RefreshControl, Linking } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { Notification } from '@vacationist/types';
import { useNotifications, useMarkNotificationRead, useMarkAllNotificationsRead, useDeleteNotification, useDeleteAllNotifications } from '../../src/features/notifications/hooks/useNotifications';
import { NotificationItem } from '../../src/features/notifications/components/NotificationItem';
import { EmptyNotifications } from '../../src/features/notifications/components/EmptyNotifications';
import { NotificationListSkeleton } from '../../src/features/notifications/components/NotificationListSkeleton';
import { resolveNotificationPath } from '../../src/features/notifications/utils/resolveNotificationPath';
import { triggerReviewNudgeAction } from '../../src/utils/openStoreReview';
import { colors } from '@vacationist/ui';
import { getQueryDisplayState } from '../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../src/components/QueryErrorState';
import { isMutationBusy } from '../../src/utils/mutationStatus';

export default function NotificationsScreen() {
  const { t } = useTranslation('notifications');
  const router = useRouter();
  const notificationsQuery = useNotifications();
  const { data: notifications = [], refetch } = notificationsQuery;
  const ux = getQueryDisplayState(notificationsQuery);
  const { mutate: markRead } = useMarkNotificationRead();
  const markAllReadMutation = useMarkAllNotificationsRead();
  const { mutate: markAllRead } = markAllReadMutation;
  const isMarkingAll = isMutationBusy(markAllReadMutation);
  const { mutate: deleteNotification } = useDeleteNotification();
  const deleteAllMutation = useDeleteAllNotifications();
  const { mutate: deleteAll } = deleteAllMutation;
  const isDeletingAll = isMutationBusy(deleteAllMutation);

  const handlePress = (notification: Notification) => {
    if (!notification.is_read) {
      markRead({ notificationId: notification.id });
    }
    if (notification.related_type === 'review_nudge') {
      void triggerReviewNudgeAction();
      return;
    }
    const path = resolveNotificationPath(notification);
    if (path?.startsWith('https://')) {
      Linking.openURL(path);
    } else if (path) {
      router.push(path as never);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <View className="flex-row items-center justify-between px-lg py-md">
        <Text className="text-heading-l text-text-primary">{t('screen.title')}</Text>
        {notifications.some((n) => !n.is_read) ? (
          <Pressable onPress={() => markAllRead({})} disabled={isMarkingAll} hitSlop={8}>
            <Text className="text-body-small text-primary">
              {isMarkingAll ? t('marking') : t('markAllRead')}
            </Text>
          </Pressable>
        ) : notifications.length > 0 ? (
          <Pressable onPress={() => deleteAll({})} disabled={isDeletingAll} hitSlop={8}>
            <Text className="text-body-small text-danger">
              {isDeletingAll ? t('deleting') : t('deleteAll')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {ux.showSkeleton ? (
        <NotificationListSkeleton />
      ) : ux.showOfflineEmpty ? (
        <OfflineEmptyState onRetry={refetch} />
      ) : ux.showError ? (
        <QueryErrorState onRetry={refetch} />
      ) : (
        <FlashList
          data={notifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}
          renderItem={({ item }) => (
            <NotificationItem
              notification={item}
              onPress={handlePress}
              onDelete={(n) => deleteNotification({ notificationId: n.id })}
            />
          )}
          ListEmptyComponent={<EmptyNotifications />}
          refreshControl={
            <RefreshControl
              refreshing={ux.refreshing}
              onRefresh={() => { void refetch(); }}
              tintColor={colors.primary}
            />
          }
        />
      )}
    </SafeAreaView>
  );
}
