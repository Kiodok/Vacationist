import { useState, useMemo } from 'react';
import { View, Text, Pressable, RefreshControl, SectionList, Platform, Linking } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ROADMAP_BASE_URL } from '../../src/features/roadmap/utils/roadmapHelpers';
import { dayjs } from '@vacationist/utils';
import { useTrips, useMyTripsUnreadSummary } from '../../src/features/trips/hooks/useTrips';
import { TripCard, getEffectiveStatus } from '../../src/features/trips/components/TripCard';
import { TripListSkeleton } from '../../src/features/trips/components/TripListSkeleton';
import { EmptyTrips } from '../../src/features/trips/components/EmptyTrips';
import { useAuthStore } from '../../src/stores/authStore';
import { useCollapsibleSections } from '../../src/hooks/useCollapsibleSections';
import { CollapsibleSectionHeader } from '../../src/components/CollapsibleSectionHeader';
import { SearchInput } from '../../src/components/SearchInput';
import { StoreBadges } from '../../src/components/StoreBadges';
import { OfflineIndicator } from '../../src/components/OfflineIndicator';
import type { Trip } from '@vacationist/types';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { getQueryDisplayState } from '../../src/hooks/useOfflineAwareQuery';
import { OfflineEmptyState } from '../../src/components/OfflineEmptyState';
import { QueryErrorState } from '../../src/components/QueryErrorState';
import { useStoreReviewNudge } from '../../src/hooks/useStoreReviewNudge';
import { isGuest } from '@vacationist/types';
import { usePostUpgradeCtaStore } from '../../src/stores/postUpgradeCtaStore';
import { PostUpgradeBanner } from '../../src/features/profile/components/PostUpgradeBanner';
import { GuestStartupBanner } from '../../src/features/profile/components/GuestStartupBanner';
import { GuestUpgradeSheet } from '../../src/features/profile/components/GuestUpgradeSheet';
import { getAppOpenCount, isGuestStartupBannerSnoozed, snoozeGuestStartupBanner } from '../../src/utils/appOpenCounter';
import { trackFeatureEvent } from '../../src/utils/trackFeatureEvent';

type TripWithCount = Trip & { member_count: number };
type YearDivider = { __type: 'year_divider'; year: number; sectionKey: string };
type FlexibleDivider = { __type: 'flexible_divider'; sectionKey: string };
type SectionItem = TripWithCount | YearDivider | FlexibleDivider;

function insertYearDividers(
  trips: TripWithCount[],
  dateField: 'start_date' | 'end_date',
  descending: boolean,
  sectionKey: string,
): SectionItem[] {
  if (trips.length === 0) return [];
  const undated = trips.filter((t) => !t[dateField]);
  const dated = trips.filter((t) => !!t[dateField]);
  const sorted = [...dated].sort((a, b) => {
    const diff = a[dateField]!.localeCompare(b[dateField]!);
    return descending ? -diff : diff;
  });
  const years = new Set(sorted.map((t) => dayjs(t[dateField]!).year()));
  const items: SectionItem[] = [];
  if (undated.length > 0) {
    if (dated.length > 0) {
      items.push({ __type: 'flexible_divider', sectionKey });
    }
    items.push(...undated);
  }
  if (years.size <= 1) {
    items.push(...sorted);
    return items;
  }
  let currentYear: number | null = null;
  for (const trip of sorted) {
    const year = dayjs(trip[dateField]!).year();
    if (year !== currentYear) {
      items.push({ __type: 'year_divider', year, sectionKey });
      currentYear = year;
    }
    items.push(trip);
  }
  return items;
}

export default function TripsScreen() {
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { t } = useTranslation('trips');
  const { t: tRoadmap } = useTranslation('roadmap');
  const router = useRouter();
  const tripsQuery = useTrips();
  const { data: trips, refetch } = tripsQuery;
  const { data: unreadSummaries } = useMyTripsUnreadSummary();
  const unreadByTripId = useMemo(() => {
    const map = new Map<string, { hasUnread: boolean; hasUnreadChat: boolean }>();
    for (const row of unreadSummaries ?? []) {
      map.set(row.trip_id, {
        hasUnread: row.has_any_unread,
        hasUnreadChat: row.has_unread_chat,
      });
    }
    return map;
  }, [unreadSummaries]);
  const ux = getQueryDisplayState(tripsQuery);
  const user = useAuthStore((s) => s.user);
  const [avatarError, setAvatarError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { toggle, isCollapsed } = useCollapsibleSections({ defaultCollapsed: ['completed'] });
  const [guestUpgradeSheetVisible, setGuestUpgradeSheetVisible] = useState(false);
  const [startupBannerDismissed, setStartupBannerDismissed] = useState(false);
  const showPostUpgradeCta = usePostUpgradeCtaStore((s) => s.shouldShow);
  const clearPostUpgradeCta = usePostUpgradeCtaStore((s) => s.clear);

  // Growth Loop batch (v1.41.0), Item 2.3 — guest-only, starting with the 3rd app open,
  // snoozable for 2 weeks. Re-evaluated once per mount rather than reactively, since
  // app-open count and the snooze timestamp only change on the next cold start/dismiss.
  const showGuestStartupBanner =
    !!user && isGuest(user) && !startupBannerDismissed &&
    getAppOpenCount() >= 3 && !isGuestStartupBannerSnoozed();

  useStoreReviewNudge(
    trips as TripWithCount[] | undefined,
    showPostUpgradeCta || showGuestStartupBanner,
  );

  const SECTIONS = useMemo(() => [
    {
      key: 'active' as const,
      title: t('section.ongoing'),
      icon: 'airplane-outline' as const,
      iconColor: colors.success,
      textClass: 'text-success',
    },
    {
      key: 'planning' as const,
      title: t('section.inPlanning'),
      icon: 'calendar-outline' as const,
      iconColor: colors.primary,
      textClass: 'text-primary',
    },
    {
      key: 'completed' as const,
      title: t('section.completed'),
      icon: 'checkmark-done-outline' as const,
      iconColor: colors.textMuted,
      textClass: 'text-text-muted',
    },
  ] as const, [t]);

  const filteredTrips = useMemo(() => {
    if (!trips) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return trips as TripWithCount[];
    return (trips as TripWithCount[]).filter(
      (trip) =>
        trip.title.toLowerCase().includes(q) ||
        trip.description?.toLowerCase().includes(q) ||
        trip.destination_name?.toLowerCase().includes(q),
    );
  }, [trips, searchQuery]);

  const sections = useMemo(() => {
    const buckets: Record<'planning' | 'active' | 'completed', TripWithCount[]> = {
      planning: [],
      active: [],
      completed: [],
    };
    for (const trip of filteredTrips) {
      const s = getEffectiveStatus(trip);
      if (s === 'active') {
        buckets.active.push(trip);
      } else if (s === 'completed' || s === 'archived') {
        buckets.completed.push(trip);
      } else {
        buckets.planning.push(trip);
      }
    }
    return SECTIONS
      .filter((cfg) => buckets[cfg.key].length > 0)
      .map((cfg) => {
        const tripCount = buckets[cfg.key].length;
        let items: SectionItem[];
        if (cfg.key === 'completed') {
          items = insertYearDividers(buckets[cfg.key], 'end_date', true, cfg.key);
        } else if (cfg.key === 'planning') {
          items = insertYearDividers(buckets[cfg.key], 'start_date', false, cfg.key);
        } else {
          items = buckets[cfg.key];
        }
        return {
          ...cfg,
          originalCount: tripCount,
          data: isCollapsed(cfg.key) ? [] : items,
        };
      });
  }, [filteredTrips, SECTIONS, isCollapsed]);

  function handleCreateTrip() {
    router.push('/trip/create' as never);
  }

  function handleOpenRoadmapRequest() {
    if (Platform.OS === 'web') {
      router.push('/roadmap?request=1' as never);
    } else {
      void Linking.openURL(`${ROADMAP_BASE_URL}?request=1`);
    }
  }

  function handleTripPress(tripId: string) {
    router.push({ pathname: '/trip/[id]', params: { id: tripId } } as never);
  }

  if (ux.showSkeleton) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <TripListSkeleton />
      </SafeAreaView>
    );
  }
  if (ux.showOfflineEmpty) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <OfflineEmptyState onRetry={refetch} />
      </SafeAreaView>
    );
  }
  if (ux.showError) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <QueryErrorState onRetry={refetch} />
      </SafeAreaView>
    );
  }

  if (!trips || trips.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <EmptyTrips onCreateTrip={handleCreateTrip} />
        <Pressable
          onPress={handleOpenRoadmapRequest}
          accessibilityRole="button"
          accessibilityLabel={tRoadmap('fab.label')}
          testID="roadmap-fab"
          className="absolute right-md w-[48px] h-[48px] rounded-full bg-surface-elevated border border-border items-center justify-center"
          style={{
            bottom: 84,
            zIndex: 10,
            elevation: 4,
            ...Platform.select({
              web: { boxShadow: '0 2px 8px rgba(0,0,0,0.16)' },
              default: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 4 },
            }),
          }}
        >
          <ThemedIcon name="color-wand-outline" size={22} color={colors.primary} />
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => {
          if ('__type' in item) {
            return item.__type === 'flexible_divider'
              ? `${item.sectionKey}-flexible`
              : `${item.sectionKey}-year-${item.year}`;
          }
          return item.id;
        }}
        stickySectionHeadersEnabled={false}
        windowSize={5}
        maxToRenderPerBatch={10}
        initialNumToRender={10}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 140 }}
        ListHeaderComponent={
          <View className="pt-md pb-sm gap-sm">
            <View className="flex-row items-center justify-between gap-sm">
              <View className="flex-row items-center gap-sm shrink">
                <Pressable
                  onPress={() => router.navigate('/(tabs)/profile' as never)}
                  className="w-[40px] h-[40px] rounded-full bg-surface items-center justify-center overflow-hidden"
                >
                  {user?.avatar_url && !avatarError ? (
                    <Image
                      source={{ uri: user.avatar_url }}
                      style={{ width: '100%', height: '100%' }}
                      cachePolicy="disk"
                      recyclingKey={user.avatar_url}
                      contentFit="cover"
                      onError={() => setAvatarError(true)}
                    />
                  ) : (
                    <ThemedIcon name="person" size={20} color={colors.textMuted} />
                  )}
                </Pressable>
                <StoreBadges />
              </View>
              <Text className="text-heading-xl text-text-primary" numberOfLines={1}>{t('screen.title')}</Text>
              <View className="w-[40px] items-end justify-center"><OfflineIndicator /></View>
            </View>
            <SearchInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('search.placeholder')}
            />
            {showPostUpgradeCta && (
              <PostUpgradeBanner
                onPress={() => {
                  clearPostUpgradeCta();
                  router.push('/trip/create' as never);
                }}
                onDismiss={clearPostUpgradeCta}
              />
            )}
            {!showPostUpgradeCta && showGuestStartupBanner && (
              <GuestStartupBanner
                onPress={() => {
                  trackFeatureEvent('guest_upgrade_prompted');
                  setGuestUpgradeSheetVisible(true);
                }}
                onDismiss={() => {
                  snoozeGuestStartupBanner(14);
                  setStartupBannerDismissed(true);
                }}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          searchQuery.trim() ? (
            <View className="py-xl items-center gap-sm">
              <ThemedIcon name="search-outline" size={32} color={colors.textMuted} />
              <Text className="text-text-secondary text-body">
                {t('search.noResults', { query: searchQuery.trim() })}
              </Text>
            </View>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <CollapsibleSectionHeader
            icon={section.icon}
            iconColor={section.iconColor}
            textClass={section.textClass}
            title={section.title}
            count={section.originalCount}
            collapsed={isCollapsed(section.key)}
            onToggle={() => toggle(section.key)}
          />
        )}
        renderItem={({ item }) => {
          if ('__type' in item) {
            return (
              <Text className="text-label text-text-muted font-semibold uppercase px-xs pt-sm pb-xs tracking-widest">
                {item.__type === 'flexible_divider' ? t('dates.flexible') : item.year}
              </Text>
            );
          }
          const unread = unreadByTripId.get(item.id);
          return (
            <View className="mb-sm">
              <TripCard
                trip={item}
                hasUnread={unread?.hasUnread ?? false}
                hasUnreadChat={unread?.hasUnreadChat ?? false}
                onPress={() => handleTripPress(item.id)}
              />
            </View>
          );
        }}
        refreshControl={
          <RefreshControl
            refreshing={ux.refreshing}
            onRefresh={() => { void refetch(); }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

      <View
        className="absolute bottom-md right-md items-center gap-sm"
        style={{ zIndex: 10 }}
      >
        <Pressable
          onPress={handleOpenRoadmapRequest}
          accessibilityRole="button"
          accessibilityLabel={tRoadmap('fab.label')}
          testID="roadmap-fab"
          className="w-[48px] h-[48px] rounded-full bg-surface-elevated border border-border items-center justify-center"
          style={{
            elevation: 4,
            ...Platform.select({
              web: { boxShadow: '0 2px 8px rgba(0,0,0,0.16)' },
              default: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 4 },
            }),
          }}
        >
          <ThemedIcon name="color-wand-outline" size={22} color={colors.primary} />
        </Pressable>

        <Pressable
          onPress={handleCreateTrip}
          testID="create-trip-fab"
          className="w-[56px] h-[56px] rounded-full bg-primary items-center justify-center"
          style={{ elevation: 6, ...Platform.select({ web: { boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }, default: { shadowColor: colors.primary, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 } }) }}
        >
          <ThemedIcon name="add" size={28} color={isColorful ? colors.surfaceElevated : '#FFFFFF'} />
        </Pressable>
      </View>

      <GuestUpgradeSheet
        visible={guestUpgradeSheetVisible}
        onClose={() => setGuestUpgradeSheetVisible(false)}
      />
    </SafeAreaView>
  );
}
