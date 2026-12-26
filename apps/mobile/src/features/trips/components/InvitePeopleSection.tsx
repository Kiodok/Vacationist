import { useState, useMemo } from 'react';
import { View, Text, Pressable, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ThemedIcon, useThemeColors } from '@vacationist/ui';
import { useAuthStore } from '../../../stores/authStore';
import { useToastStore } from '../../../stores/toastStore';
import { useTrips } from '../hooks/useTrips';
import { useRecentCollaborators } from '../hooks/useInvites';
import { MemberAvatar } from './MemberAvatar';
import { RecentCollaboratorsSheet } from './RecentCollaboratorsSheet';
import { PastTripPickerSheet } from './PastTripPickerSheet';

const MAX_INVITEES = 20;

interface InvitePeopleSectionProps {
  selectedUserIds: string[];
  onChange: (userIds: string[]) => void;
  /** Optional userId -> display name map for pre-selected crew members (e.g. Next-Trip Spark). */
  initialNames?: Record<string, string>;
}

export function InvitePeopleSection({ selectedUserIds, onChange, initialNames }: InvitePeopleSectionProps) {
  const { t } = useTranslation('trips');
  const tc = useThemeColors();
  const addToast = useToastStore((s) => s.addToast);
  const currentUser = useAuthStore((s) => s.user);
  const { data: collaborators = [] } = useRecentCollaborators();
  const { data: trips = [] } = useTrips();
  const [recentSheetVisible, setRecentSheetVisible] = useState(false);
  const [pastTripSheetVisible, setPastTripSheetVisible] = useState(false);
  const [extraNames, setExtraNames] = useState<Map<string, string>>(new Map());

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    if (initialNames) {
      for (const [id, name] of Object.entries(initialNames)) map.set(id, name);
    }
    for (const [id, name] of extraNames) map.set(id, name);
    for (const c of collaborators) map.set(c.user_id, c.name);
    return map;
  }, [collaborators, extraNames, initialNames]);

  function applyCap(next: string[]): string[] {
    if (next.length <= MAX_INVITEES) return next;
    addToast('warning', t('invite.capReached', { count: MAX_INVITEES }));
    return next.slice(0, MAX_INVITEES);
  }

  function handleRecentConfirm(userIds: string[]) {
    const recentIds = new Set(collaborators.map((c) => c.user_id));
    // Keep everything not sourced from the recent-collaborators list untouched (e.g. people
    // added via the past-trip picker), replace only the recent-collaborators subset.
    const kept = selectedUserIds.filter((id) => !recentIds.has(id));
    onChange(applyCap([...kept, ...userIds]));
    setRecentSheetVisible(false);
  }

  function handlePastTripPick(users: { userId: string; name: string }[]) {
    const merged = new Set(selectedUserIds);
    for (const u of users) merged.add(u.userId);
    setExtraNames((prev) => {
      const next = new Map(prev);
      for (const u of users) next.set(u.userId, u.name);
      return next;
    });
    onChange(applyCap([...merged]));
  }

  function removeUser(userId: string) {
    onChange(selectedUserIds.filter((id) => id !== userId));
  }

  return (
    <View className="gap-sm">
      <Text className="text-label text-text-secondary uppercase">{t('invite.sectionTitle')}</Text>

      <View className="flex-row gap-sm">
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setRecentSheetVisible(true)}
          className="bg-surface border border-border rounded-sm px-sm py-sm flex-row items-center justify-between gap-xs min-h-[48px]"
          style={{ flex: 1 }}
        >
          <ThemedIcon name="people-outline" size={16} color={tc.primary} />
          <Text className="text-body-small text-text-primary flex-1" numberOfLines={2}>
            {t('invite.recentCollaboratorsTrigger')}
          </Text>
          <ThemedIcon name="chevron-down" size={14} color={tc.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setPastTripSheetVisible(true)}
          className="bg-surface border border-border rounded-sm px-sm py-sm flex-row items-center justify-between gap-xs min-h-[48px]"
          style={{ flex: 1 }}
        >
          <ThemedIcon name="time-outline" size={16} color={tc.primary} />
          <Text className="text-body-small text-text-primary flex-1" numberOfLines={2}>
            {t('invite.pastTripTrigger')}
          </Text>
          <ThemedIcon name="chevron-down" size={14} color={tc.textSecondary} />
        </TouchableOpacity>
      </View>

      {selectedUserIds.length > 0 && (
        <View className="flex-row flex-wrap gap-xs mt-xs">
          {selectedUserIds.map((userId) => {
            const name = nameById.get(userId) ?? t('invite.member');
            return (
              <Pressable
                key={userId}
                onPress={() => removeUser(userId)}
                className="flex-row items-center gap-xs bg-surface border border-border rounded-full pl-xs pr-sm py-xs"
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <MemberAvatar name={name} avatarUrl={null} size="sm" />
                <Text className="text-body-small text-text-primary" numberOfLines={1}>{name}</Text>
                <ThemedIcon name="close" size={12} color={tc.textMuted} />
              </Pressable>
            );
          })}
        </View>
      )}

      <RecentCollaboratorsSheet
        visible={recentSheetVisible}
        onClose={() => setRecentSheetVisible(false)}
        collaborators={collaborators}
        selectedUserIds={selectedUserIds.filter((id) => collaborators.some((c) => c.user_id === id))}
        onConfirm={handleRecentConfirm}
      />

      <PastTripPickerSheet
        visible={pastTripSheetVisible}
        onClose={() => setPastTripSheetVisible(false)}
        trips={trips}
        excludeUserIds={[...(currentUser ? [currentUser.id] : []), ...selectedUserIds]}
        onPick={(users, tripTitle) => {
          handlePastTripPick(users);
          addToast('success', t('invite.pastTrip.added', { count: users.length, trip: tripTitle }));
          setPastTripSheetVisible(false);
        }}
      />
    </View>
  );
}
