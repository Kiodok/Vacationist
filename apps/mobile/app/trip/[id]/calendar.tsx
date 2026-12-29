import { useState, useMemo } from 'react';
import { View, Text, Pressable, ActivityIndicator, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dayjs, generateDateRange, getDayMapStops, isBlindVotingHidden, isMysteryMaskedForUser } from '@vacationist/utils';
import type { Activity, UpdateActivityInput, Currency } from '@vacationist/types';
import { useTrip } from '../../../src/features/trips/hooks/useTrips';
import { useTripMembers, useCurrentMemberRole } from '../../../src/features/trips/hooks/useMembers';
import { useAuthStore } from '../../../src/stores/authStore';
import { useUpdateActivity } from '../../../src/features/activities/hooks/useActivities';
import { useTripActivityVotes } from '../../../src/features/activities/hooks/useVotes';
import { useCalendarActivities } from '../../../src/features/calendar/hooks/useCalendarActivities';
import { useCalendarRealtime } from '../../../src/features/calendar/hooks/useCalendarRealtime';
import { useCalendarNavigation } from '../../../src/features/calendar/hooks/useCalendarNavigation';
import { DayStrip } from '../../../src/features/calendar/components/DayStrip';
import { AgendaList } from '../../../src/features/calendar/components/AgendaList';
import { CalendarActivitySheet } from '../../../src/features/calendar/components/CalendarActivitySheet';
import { EditActivitySheet } from '../../../src/features/activities/components/EditActivitySheet';
import { MapsProviderSheet } from '../../../src/components/MapsProviderSheet';
import { useOpenStopsInMaps } from '../../../src/hooks/useOpenStopsInMaps';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { isMutationBusy } from '../../../src/utils/mutationStatus';
import { getQueryDisplayState } from '../../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../../src/components/QueryErrorState';

interface CalendarTabProps {
  onTabChange?: (tab: string) => void;
}

export default function CalendarTab({ onTabChange }: Readonly<CalendarTabProps>) {
  const { id: tripId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation('calendar');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const {
    triggerOpenStops,
    providerSheetVisible,
    handleSelectProvider,
    handleCloseSheet,
  } = useOpenStopsInMaps();
  const tripQuery = useTrip(tripId!);
  const activitiesQuery = useCalendarActivities(tripId!);
  const { data: trip } = tripQuery;
  const { data: activitiesByDate } = activitiesQuery;
  const tripUx = getQueryDisplayState(tripQuery);
  const activitiesUx = getQueryDisplayState(activitiesQuery);
  useCalendarRealtime(tripId!);

  const { data: role } = useCurrentMemberRole(tripId!);
  const isOrganizer = role === 'organizer';
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: allTripVotes } = useTripActivityVotes(tripId!);
  const blindHiddenActivityIds = useMemo(() => {
    const ids = new Set<string>();
    for (const acts of Object.values(activitiesByDate ?? {})) {
      for (const a of acts) {
        if (isBlindVotingHidden(a)) ids.add(a.id);
      }
    }
    return ids;
  }, [activitiesByDate]);
  const maskedActivityIds = useMemo(() => {
    const ids = new Set<string>();
    for (const acts of Object.values(activitiesByDate ?? {})) {
      for (const a of acts) {
        if (isMysteryMaskedForUser(a, currentUserId)) ids.add(a.id);
      }
    }
    return ids;
  }, [activitiesByDate, currentUserId]);
  const blockedActivityIds = useMemo(() => {
    if (!allTripVotes) return new Set<string>();
    const blocked = new Set<string>();
    for (const v of allTripVotes) {
      if (v.vote === 'group_blocker' && !blindHiddenActivityIds.has(v.activity_id)) {
        blocked.add(v.activity_id);
      }
    }
    return blocked;
  }, [allTripVotes, blindHiddenActivityIds]);

  const dateRange = useMemo(
    () => (trip ? generateDateRange(trip.start_date, trip.end_date) : []),
    [trip?.start_date, trip?.end_date],
  );

  const { selectedDate, setSelectedDate } = useCalendarNavigation(dateRange);

  const selectedActivities = useMemo(
    () => (activitiesByDate?.[selectedDate] ?? []).filter((a) => !blockedActivityIds.has(a.id)),
    [activitiesByDate, selectedDate, blockedActivityIds],
  );

  const activityCountByDate = useMemo(() => {
    if (!activitiesByDate) return {};
    const counts: Record<string, number> = {};
    for (const [date, acts] of Object.entries(activitiesByDate)) {
      const count = acts.filter((a) => !blockedActivityIds.has(a.id)).length;
      if (count > 0) counts[date] = count;
    }
    return counts;
  }, [activitiesByDate, blockedActivityIds]);

  // Derived from the already-fetched trip-wide vote list — no second query needed.
  const batchVotes = useMemo(() => {
    if (!allTripVotes) return allTripVotes;
    const selectedIds = new Set(selectedActivities.map((a) => a.id));
    return allTripVotes.filter((v) => selectedIds.has(v.activity_id));
  }, [allTripVotes, selectedActivities]);
  const { data: members } = useTripMembers(tripId!);

  const attendeesByActivity = useMemo(() => {
    if (!members) return {};
    const result: Record<string, string[]> = {};
    const votesByActivity: Record<string, { user_id: string; vote: string }[]> = {};
    for (const v of batchVotes ?? []) {
      if (!votesByActivity[v.activity_id]) votesByActivity[v.activity_id] = [];
      votesByActivity[v.activity_id].push(v);
    }
    for (const activity of selectedActivities) {
      const actVotes = votesByActivity[activity.id] ?? [];
      const voterIds = new Set(actVotes.map((v) => v.user_id));
      const skipIds = new Set(actVotes.filter((v) => v.vote === 'skip').map((v) => v.user_id));
      result[activity.id] = members
        .filter((m) => voterIds.has(m.user_id) && !skipIds.has(m.user_id))
        .map((m) => m.user.name);
    }
    return result;
  }, [members, batchVotes, selectedActivities]);

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditingActivity] = useState<Activity | null>(null);
  // Resolve open sheets against the latest projection, including conversion and deletion.
  const sheetRows = previewId || editing ? Object.values(activitiesByDate ?? {}).flat() : [];
  const previewActivity = sheetRows.find(a => a.id === previewId) ?? null;
  const editingActivity = editing && sheetRows.some(a => a.id === editing.id && !a.is_masked) ? editing : null;
  const updateActivityMutation = useUpdateActivity();

  const handleUpdate = (input: UpdateActivityInput) => {
    if (!editingActivity) return;
    setEditingActivity(null);
    updateActivityMutation.mutate({ activityId: editingActivity.id, tripId: tripId!, input });
  };

  // A paused (offline) fetch with nothing cached is neither `isLoading` nor data — the old
  // `isLoading` check fell through to the `!trip` spinner and never left it. Show the offline
  // empty state instead (Phase 19 item E3).
  if (tripUx.showOfflineEmpty || activitiesUx.showOfflineEmpty) {
    return (
      <OfflineEmptyState
        onRetry={() => {
          void tripQuery.refetch();
          void activitiesQuery.refetch();
        }}
      />
    );
  }

  if (tripUx.showError || activitiesUx.showError) {
    return (
      <QueryErrorState
        onRetry={() => {
          void tripQuery.refetch();
          void activitiesQuery.refetch();
        }}
      />
    );
  }

  if (tripUx.showSkeleton || activitiesUx.showSkeleton || !trip) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const todayStr = dayjs().format('YYYY-MM-DD');
  const dayStops = useMemo(
    () => getDayMapStops(selectedActivities, selectedDate, blockedActivityIds, trip?.destination_name, maskedActivityIds),
    [selectedActivities, selectedDate, blockedActivityIds, trip?.destination_name, maskedActivityIds],
  );

  if (!trip.start_date || !trip.end_date) {
    return (
      <View className="flex-1 items-center justify-center px-xl gap-md">
        <ThemedIcon name="calendar-outline" size={44} color={colors.textMuted} />
        <Text className="text-heading-m text-text-primary text-center">
          {t('noTripDates.title')}
        </Text>
        <Text className="text-body-small text-text-secondary text-center">
          {t('noTripDates.subtitle')}
        </Text>
        <Pressable
          onPress={() => onTabChange?.('Overview')}
          className="px-lg py-sm rounded-md bg-primary"
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
        >
          <Text
            className="text-body font-semibold text-white"
            style={isColorful ? { color: colors.surface } : undefined}
          >
            {t('noTripDates.setDates')}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1">
      <DayStrip
        dateRange={dateRange}
        selectedDate={selectedDate}
        activityCountByDate={activityCountByDate}
        onSelectDate={setSelectedDate}
      />
      {dayStops.length > 0 && (
        <View className="px-md pt-sm">
          <Pressable
            onPress={() => triggerOpenStops(dayStops, selectedDate === todayStr)}
            className="bg-surface border border-border rounded-md px-md py-sm flex-row items-center justify-center gap-xs"
            style={({ pressed }) => ({
              opacity: pressed ? 0.8 : 1,
              ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
            })}
          >
            <ThemedIcon name="navigate-outline" size={16} color={colors.primary} />
            <Text className="text-body-small font-semibold text-primary">
              {selectedDate === todayStr ? t('maps.openTodayStops') : t('maps.openDayStops')}
            </Text>
          </Pressable>
        </View>
      )}
      <AgendaList
        activities={selectedActivities}
        selectedDate={selectedDate}
        onActivityPress={(activity) => setPreviewId(activity.id)}
        attendeesByActivity={attendeesByActivity}
        isOrganizer={isOrganizer}
        currentUserId={currentUserId}
      />
      <CalendarActivitySheet
        visible={!!previewActivity}
        onClose={() => setPreviewId(null)}
        activity={previewActivity}
        onEdit={(act) => {
          setPreviewId(null);
          setEditingActivity(act);
        }}
        onViewFullDetails={(activityId) => {
          setPreviewId(null);
          router.setParams({ activityId } as never);
          onTabChange?.('Activities');
        }}
      />

      {editingActivity && (
        <EditActivitySheet
          visible={!!editingActivity}
          onClose={() => setEditingActivity(null)}
          onSubmit={handleUpdate}
          isPending={isMutationBusy(updateActivityMutation)}
          activity={editingActivity}
          currency={(trip.base_currency ?? 'EUR') as Currency}
          tripStartDate={trip.start_date}
          tripEndDate={trip.end_date}
          isOrganizer={isOrganizer}
          currentUserId={currentUserId}
        />
      )}

      <MapsProviderSheet
        visible={providerSheetVisible}
        onClose={handleCloseSheet}
        onSelect={handleSelectProvider}
      />
    </View>
  );
}
