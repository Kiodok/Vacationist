import { useState } from 'react';
import { View, Text, Pressable, Modal, TextInput, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { formatDateRange } from '@vacationist/utils';
import { getTripMembers } from '@vacationist/api';
import type { Trip } from '@vacationist/types';
import { colors, ThemedIcon } from '@vacationist/ui';
import { BoundedVirtualList } from '../../../components/BoundedVirtualList';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { useToastStore } from '../../../stores/toastStore';

interface PastTripPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  trips: Trip[];
  excludeUserIds: string[];
  onPick: (users: { userId: string; name: string }[], tripTitle: string) => void;
}

export function PastTripPickerSheet({ visible, onClose, trips, excludeUserIds, onPick }: PastTripPickerSheetProps) {
  const { t } = useTranslation('trips');
  const insets = useSafeAreaInsets();
  const addToast = useToastStore((s) => s.addToast);
  const [query, setQuery] = useState('');
  const [loadingTripId, setLoadingTripId] = useState<string | null>(null);

  const filtered = query.trim()
    ? trips.filter((trip) => trip.title.toLowerCase().includes(query.trim().toLowerCase()))
    : trips;

  async function handlePick(trip: Trip) {
    if (loadingTripId) return;
    setLoadingTripId(trip.id);
    try {
      const members = await getTripMembers(trip.id);
      const users = members
        .filter((m) => m.user_id !== '00000000-0000-0000-0000-000000000000' && !excludeUserIds.includes(m.user_id))
        .map((m) => ({ userId: m.user_id, name: m.user?.name ?? t('invite.member') }));
      onPick(users, trip.title);
      onClose();
    } catch {
      addToast('error', t('invite.pastTrip.loadFailed'));
    } finally {
      setLoadingTripId(null);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SwipeToDismiss
        onDismiss={onClose}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[75%]"
        style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
      >
        <View className="items-center mb-md">
          <View className="w-[36px] h-[4px] rounded-full bg-border" />
        </View>

        <View className="flex-row items-center justify-between mb-md">
          <Text className="text-heading-m text-text-primary">{t('invite.pastTrip.title')}</Text>
          <Pressable onPress={onClose} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Text className="text-text-secondary text-body">{t('invite.cancel')}</Text>
          </Pressable>
        </View>

        <View className="bg-surface border border-border rounded-sm px-sm py-xs mb-md flex-row items-center gap-xs">
          <ThemedIcon name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            className="flex-1 text-body text-text-primary py-xs"
            placeholder={t('invite.pastTrip.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
          />
        </View>

        {filtered.length === 0 ? (
          <Text className="text-body-small text-text-muted text-center py-lg">{t('invite.pastTrip.empty')}</Text>
        ) : (
          <BoundedVirtualList
            data={filtered}
            keyExtractor={(trip) => trip.id}
            itemHeight={64}
            scrollable
            renderItem={(trip) => (
              <Pressable
                onPress={() => handlePick(trip)}
                disabled={!!loadingTripId}
                className="flex-row items-center justify-between px-md py-sm rounded-md border border-border bg-surface mb-xs"
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, minHeight: 56 })}
              >
                <View className="flex-1">
                  <Text className="text-body text-text-primary font-medium" numberOfLines={1}>{trip.title}</Text>
                  <Text className="text-body-small text-text-muted">
                    {formatDateRange(trip.start_date, trip.end_date, t('dates.flexible'))}
                  </Text>
                </View>
                {loadingTripId === trip.id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <ThemedIcon name="chevron-forward" size={16} color={colors.textMuted} />
                )}
              </Pressable>
            )}
          />
        )}
      </SwipeToDismiss>
    </Modal>
  );
}
