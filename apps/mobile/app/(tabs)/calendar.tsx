import { useState, useMemo, useEffect } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { dayjs, generateDateRange, isBlindVotingHidden } from '@vacationist/utils';
import type { Activity, UpdateActivityInput, Currency } from '@vacationist/types';
import { useUpdateActivity } from '../../src/features/activities/hooks/useActivities';
import { useActivityVotesForTrips } from '../../src/features/activities/hooks/useVotes';
import { EditActivitySheet } from '../../src/features/activities/components/EditActivitySheet';
import { useTrips } from '../../src/features/trips/hooks/useTrips';
import { useCurrentMemberRole } from '../../src/features/trips/hooks/useMembers';
import { useAuthStore } from '../../src/stores/authStore';
import { useGlobalCalendarActivities } from '../../src/features/calendar/hooks/useGlobalCalendarActivities';
import { useMonthNavigation } from '../../src/features/calendar/hooks/useMonthNavigation';
import { MonthGrid } from '../../src/features/calendar/components/MonthGrid';
import { YearGrid } from '../../src/features/calendar/components/YearGrid';
import { CalendarActivitySheet } from '../../src/features/calendar/components/CalendarActivitySheet';
import { GlobalCalendarTripSection } from '../../src/features/calendar/components/GlobalCalendarTripSection';
import { colors , ThemedIcon } from '@vacationist/ui';
import { isMutationBusy } from '../../src/utils/mutationStatus';
import { getQueryDisplayState } from '../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../src/components/QueryErrorState';

export default function GlobalCalendarScreen() {
  const { t } = useTranslation('calendar');
  const router = useRouter();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { date: incomingDate } = useLocalSearchParams<{ date?: string }>();
  const tripsQuery = useTrips();
  const activitiesQuery = useGlobalCalendarActivities();
  const { data: trips } = tripsQuery;
  const { data: globalData } = activitiesQuery;
  const tripsUx = getQueryDisplayState(tripsQuery);
  const activitiesUx = getQueryDisplayState(activitiesQuery);

  const tripIds = useMemo(() => (trips?.map((t) => t.id) ?? []), [trips]);

  const { data: allGlobalVotes } = useActivityVotesForTrips(tripIds);
  const blindHiddenActivityIds = useMemo(() => {
    const ids = new Set<string>();
    for (const gt of globalData ?? []) {
      for (const a of gt.activities) {
        if (isBlindVotingHidden(a)) ids.add(a.id);
      }
    }
    return ids;
  }, [globalData]);
  const blockedActivityIds = useMemo(() => {
    if (!allGlobalVotes) return new Set<string>();
    const blocked = new Set<string>();
    for (const v of allGlobalVotes) {
      if (v.vote === 'group_blocker' && !blindHiddenActivityIds.has(v.activity_id)) {
        blocked.add(v.activity_id);
      }
    }
    return blocked;
  }, [allGlobalVotes, blindHiddenActivityIds]);

  const activityCountByDate = useMemo(() => {
    if (!globalData) return {};
    const counts: Record<string, number> = {};
    for (const gt of globalData) {
      for (const a of gt.activities) {
        if (a.activity_date && !blockedActivityIds.has(a.id)) {
          counts[a.activity_date] = (counts[a.activity_date] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [globalData, blockedActivityIds]);

  const { tripDateSet, monthDots } = useMemo(() => {
    const dates = new Set<string>();
    const dots: Record<string, { activity: number; tripOnly: number }> = {};

    if (trips && globalData) {
      const tripActivityMonths = new Map<string, Set<string>>();
      for (const gt of globalData) {
        const actMonths = new Set<string>();
        for (const a of gt.activities) {
          if (a.activity_date && !blockedActivityIds.has(a.id)) {
            actMonths.add(a.activity_date.slice(0, 7));
          }
        }
        tripActivityMonths.set(gt.trip.id, actMonths);
      }

      for (const trip of trips) {
        if (!trip.start_date || !trip.end_date) continue;
        // Trip start/end are plain DATE strings (no timezone) — parsing them with bare
        // dayjs() reads/writes local device fields against a UTC-midnight instant, which
        // silently drops the end date (or shifts the whole range by a day) on any device
        // with a negative UTC offset. generateDateRange (already correct for the per-trip
        // calendar) and dayjs.utc() below both parse in UTC instead, matching how the date
        // was actually stored. It no longer takes a timezone — see its doc comment for why a
        // named-timezone dependency here was itself an on-device (Hermes) bug, not a fix.
        for (const d of generateDateRange(trip.start_date, trip.end_date)) {
          dates.add(d);
        }
        const end = dayjs.utc(trip.end_date);
        let monthCursor = dayjs.utc(trip.start_date).startOf('month');
        while (monthCursor.isBefore(end) || monthCursor.isSame(end, 'month')) {
          const monthKey = monthCursor.format('YYYY-MM');
          if (!dots[monthKey]) dots[monthKey] = { activity: 0, tripOnly: 0 };
          const hasAct = tripActivityMonths.get(trip.id)?.has(monthKey) ?? false;
          if (hasAct) {
            dots[monthKey].activity++;
          } else {
            dots[monthKey].tripOnly++;
          }
          monthCursor = monthCursor.add(1, 'month');
        }
      }
    }

    return { tripDateSet: dates, monthDots: dots };
  }, [trips, globalData, blockedActivityIds]);

  const {
    year,
    selectedDate,
    monthGrid,
    view,
    selectDate,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    goToPrevYear,
    goToNextYear,
    drillIntoMonth,
    goBackToYear,
    navigateToDate,
  } = useMonthNavigation(activityCountByDate, tripDateSet);

  useEffect(() => {
    if (incomingDate) {
      navigateToDate(incomingDate);
      router.setParams({ date: undefined } as never);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingDate]);

  const tripsForSelectedDate = useMemo(() => {
    if (!globalData) return [];
    return globalData
      .map((gt) => ({
        ...gt,
        activitiesForDate: gt.activities.filter((a) => a.activity_date === selectedDate && !blockedActivityIds.has(a.id)),
      }))
      .filter((gt) => gt.activitiesForDate.length > 0);
  }, [globalData, selectedDate, blockedActivityIds]);

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditingActivity] = useState<Activity | null>(null);
  // Resolve open sheets against the latest projection, including conversion and deletion.
  const sheetRows = previewId || editing ? (globalData ?? []).flatMap(group => group.activities) : [];
  const previewActivity = sheetRows.find(a => a.id === previewId) ?? null;
  const editingActivity = editing && sheetRows.some(a => a.id === editing.id && !a.is_masked) ? editing : null;
  const [editingTripDates, setEditingTripDates] = useState<{ start_date: string | null; end_date: string | null; trip_id: string; base_currency: string } | null>(null);
  const { data: editingTripRole } = useCurrentMemberRole(editingTripDates?.trip_id ?? '');

  const updateActivityMutation = useUpdateActivity();

  const handleUpdate = (input: UpdateActivityInput) => {
    if (!editingActivity) return;
    const tripId = editingActivity.trip_id;
    setEditingActivity(null);
    setEditingTripDates(null);
    updateActivityMutation.mutate({ activityId: editingActivity.id, tripId, input });
  };

  // Nothing cached and the fetch is paused (offline): say so, rather than spinning or — worse —
  // falling through to the "No trips yet" card below, which would tell the user they have no trips.
  if (tripsUx.showOfflineEmpty || activitiesUx.showOfflineEmpty) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <OfflineEmptyState
          onRetry={() => {
            void tripsQuery.refetch();
            void activitiesQuery.refetch();
          }}
        />
      </SafeAreaView>
    );
  }

  if (tripsUx.showError || activitiesUx.showError) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <QueryErrorState
          onRetry={() => {
            void tripsQuery.refetch();
            void activitiesQuery.refetch();
          }}
        />
      </SafeAreaView>
    );
  }

  if (tripsUx.showSkeleton || activitiesUx.showSkeleton) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center" edges={['top']}>
        <ActivityIndicator color={colors.primary} size="large" />
      </SafeAreaView>
    );
  }

  if (!trips || trips.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center px-xl gap-md" edges={['top']}>
        <View className="w-[80px] h-[80px] rounded-full bg-info-muted items-center justify-center">
          <ThemedIcon name="calendar-outline" size={36} color={colors.info} />
        </View>
        <Text className="text-heading-m text-text-primary text-center">{t('noTrips.title')}</Text>
        <Text className="text-body-small text-text-secondary text-center">
          {t('noTrips.subtitle')}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      {view === 'year' ? (
        <YearGrid
          year={year}
          monthDots={monthDots}
          onPrevYear={goToPrevYear}
          onNextYear={goToNextYear}
          onSelectMonth={drillIntoMonth}
        />
      ) : (
        <>
          <MonthGrid
            monthGrid={monthGrid}
            selectedDate={selectedDate}
            onSelectDate={selectDate}
            onPrevMonth={goToPrevMonth}
            onNextMonth={goToNextMonth}
            onTodayPress={goToToday}
            onBackToYear={goBackToYear}
          />

          {tripsForSelectedDate.length === 0 ? (
            <View className="flex-1 items-center justify-center px-xl gap-md py-xl">
              <View className="w-[80px] h-[80px] rounded-full bg-info-muted items-center justify-center">
                <ThemedIcon name="calendar-clear-outline" size={36} color={colors.info} />
              </View>
              <Text className="text-heading-m text-text-primary text-center">{t('noActivities.title')}</Text>
              <Text className="text-body-small text-text-secondary text-center">
                {t('noActivities.subtitle', { date: dayjs(selectedDate).format('dddd, D MMMM') })}
              </Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12, ...(Platform.OS === 'web' ? { maxWidth: 600, width: '100%', alignSelf: 'center' } : {}) }}>
              {tripsForSelectedDate.map(({ trip, activitiesForDate }) => (
                <GlobalCalendarTripSection
                  key={trip.id}
                  trip={trip}
                  activities={activitiesForDate}
                  onActivityPress={(activity) => setPreviewId(activity.id)}
                  onTripPress={(tripId) =>
                    router.push({ pathname: '/trip/[id]', params: { id: tripId } } as never)
                  }
                />
              ))}
            </ScrollView>
          )}
        </>
      )}

      <CalendarActivitySheet
        visible={!!previewActivity}
        onClose={() => setPreviewId(null)}
        activity={previewActivity}
        onEdit={(act) => {
          const trip = trips?.find((t) => t.id === act.trip_id);
          if (!trip) return;
          setEditingActivity(act);
          setEditingTripDates({ start_date: trip.start_date, end_date: trip.end_date, trip_id: trip.id, base_currency: trip.base_currency });
          setPreviewId(null);
        }}
        onViewFullDetails={(activityId) => {
          const tripId = previewActivity?.trip_id;
          setPreviewId(null);
          if (tripId) {
            router.push({
              pathname: '/trip/[id]',
              params: { id: tripId, tab: 'Activities', activityId },
            } as never);
          }
        }}
      />

      {editingActivity && editingTripDates && (
        <EditActivitySheet
          visible={!!editingActivity}
          onClose={() => { setEditingActivity(null); setEditingTripDates(null); }}
          onSubmit={handleUpdate}
          isPending={isMutationBusy(updateActivityMutation)}
          activity={editingActivity}
          currency={(editingTripDates.base_currency ?? 'EUR') as Currency}
          tripStartDate={editingTripDates.start_date}
          tripEndDate={editingTripDates.end_date}
          isOrganizer={editingTripRole === 'organizer'}
          currentUserId={currentUserId}
        />
      )}
    </SafeAreaView>
  );
}
