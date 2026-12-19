import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
  Linking,
  useWindowDimensions,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Head from 'expo-router/head';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { persistLocale } from '@vacationist/i18n';
import { Button, ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import { ROADMAP_STATUS } from '@vacationist/types';
import type { RoadmapFeature, RoadmapFeatureRequest, RoadmapStatus, SupportedLocale } from '@vacationist/types';
import { SearchInput } from '../../src/components/SearchInput';
import { RoadmapRateLimitError } from '@vacationist/api';
import { getQueryDisplayState } from '../../src/hooks/useOfflineAwareQuery';
import { savePostAuthRedirect } from '../../src/features/roadmap/utils/postAuthRedirect';
import { useAuthStore } from '../../src/stores/authStore';
import { useToastStore } from '../../src/stores/toastStore';
import { shareText } from '../../src/utils/share';
import { isMutationBusy } from '../../src/utils/mutationStatus';
import {
  useDeleteRoadmapFeature,
  useIsRoadmapAdmin,
  useRoadmapFeatureRequests,
  useRoadmapFeatures,
  useToggleRoadmapUpvote,
  useUpdateRoadmapFeature,
} from '../../src/features/roadmap/hooks/useRoadmap';
import {
  buildRoadmapShareText,
  extractTargetVersions,
  getLocalizedFeatureTitle,
  groupFeaturesByStatus,
} from '../../src/features/roadmap/utils/roadmapHelpers';
import { RoadmapFeatureCard } from '../../src/features/roadmap/components/RoadmapFeatureCard';
import { FeatureRequestSheet } from '../../src/features/roadmap/components/FeatureRequestSheet';
import { RoadmapFeatureFormSheet } from '../../src/features/roadmap/components/RoadmapFeatureFormSheet';
import { PendingRequestsSheet } from '../../src/features/roadmap/components/PendingRequestsSheet';
import { RoadmapNativeFallback } from '../../src/features/roadmap/components/RoadmapNativeFallback';

export default function RoadmapScreen() {
  if (Platform.OS !== 'web') {
    return <RoadmapNativeFallback />;
  }
  return <RoadmapWebScreen />;
}

function RoadmapWebScreen() {
  const { t, i18n } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';
  const router = useRouter();
  const params = useLocalSearchParams<{ request?: string }>();
  const { width } = useWindowDimensions();

  const hasSession = useAuthStore((s) => s.hasSession);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const addToast = useToastStore((s) => s.addToast);

  const featuresQuery = useRoadmapFeatures();
  const featuresUx = getQueryDisplayState(featuresQuery);
  const isAdminQuery = useIsRoadmapAdmin();
  const isAdmin = Boolean(isAdminQuery.data);
  const requestsQuery = useRoadmapFeatureRequests(isAdmin);

  const toggleUpvote = useToggleRoadmapUpvote();
  const updateFeature = useUpdateRoadmapFeature();
  const deleteFeature = useDeleteRoadmapFeature();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [activeMobileStatus, setActiveMobileStatus] = useState<RoadmapStatus>('idea');

  const [requestSheetVisible, setRequestSheetVisible] = useState(false);
  const [formSheetVisible, setFormSheetVisible] = useState(false);
  const [editingFeature, setEditingFeature] = useState<RoadmapFeature | null>(null);
  const [promotingRequest, setPromotingRequest] = useState<RoadmapFeatureRequest | null>(null);
  const [requestsSheetVisible, setRequestsSheetVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoadmapFeature | null>(null);

  const autoOpenHandledRef = useRef(false);
  useEffect(() => {
    if (params.request === '1' && !autoOpenHandledRef.current) {
      autoOpenHandledRef.current = true;
      setRequestSheetVisible(true);
      // Clear ?request=1 directly via History API on web so a cold load never
      // invokes router.setParams before Expo Router finishes mounting navigation.
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('request');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch {
          // non-fatal
        }
      }
    }
  }, [params.request]);

  const currentLocale: SupportedLocale = i18n.language?.startsWith('de') ? 'de' : 'en';
  const features = featuresQuery.data ?? [];
  const versions = useMemo(() => extractTargetVersions(features), [features]);
  useEffect(() => {
    if (selectedVersion !== null && !versions.includes(selectedVersion)) {
      setSelectedVersion(null);
    }
  }, [selectedVersion, versions]);
  const grouped = useMemo(
    () => groupFeaturesByStatus(features, { targetVersion: selectedVersion, query: searchQuery }),
    [features, selectedVersion, searchQuery],
  );
  const pendingCount = useMemo(
    () => (requestsQuery.data ?? []).filter((r) => r.status === 'pending').length,
    [requestsQuery.data],
  );

  const isDesktop = width >= 960;
  const isTablet = width >= 640 && width < 960;

  function handleLanguageSwitch(nextLocale: SupportedLocale) {
    persistLocale(nextLocale);
  }

  function handleSignInPress() {
    if (Platform.OS === 'web') {
      savePostAuthRedirect('/roadmap');
    }
    router.push('/(auth)/login' as never);
  }

  async function handleShare(feature: RoadmapFeature) {
    const text = buildRoadmapShareText(feature, currentLocale);
    const result = await shareText({ text, title: getLocalizedFeatureTitle(feature, currentLocale) });
    if (result === 'copied') {
      addToast('success', t('card.shareCopied'));
    }
  }

  async function handleUpvote(featureId: string) {
    try {
      await toggleUpvote.mutateAsync(featureId);
    } catch (err) {
      if (err instanceof RoadmapRateLimitError) {
        addToast('error', t('board.upvoteRateLimitError'));
      } else {
        addToast('error', t('board.upvoteError'));
      }
    }
  }

  async function handleMoveStatus(feature: RoadmapFeature, nextStatus: RoadmapStatus) {
    try {
      await updateFeature.mutateAsync({ id: feature.id, input: { status: nextStatus } });
      addToast('success', t('admin.updatedToast'));
    } catch {
      addToast('error', t('admin.saveError'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteFeature.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      addToast('success', t('admin.deletedToast'));
    } catch {
      addToast('error', t('admin.deleteError'));
    }
  }

  function renderColumn(status: RoadmapStatus) {
    const columnFeatures = grouped[status];
    const dotColor =
      status === 'shipped'
        ? (isColorful ? '#00A864' : tc.success)
        : status === 'in_progress'
          ? tc.warning
          : status === 'planned'
            ? tc.primary
            : tc.textMuted;

    return (
      <View
        key={status}
        style={
          isDesktop
            ? { flex: 1, minWidth: 220 }
            : isTablet
              ? { width: '48.5%' }
              : { width: '100%' }
        }
        className="gap-sm"
      >
        <View
          className="flex-row items-center justify-between px-sm py-xs rounded-md"
          style={{
            backgroundColor: tc.surface,
            borderColor: tc.border,
            borderWidth: isColorful ? 1.5 : 1,
            ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
          }}
        >
          <View className="flex-row items-center gap-xs">
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: dotColor,
              }}
            />
            <Text className="text-body font-bold text-text-primary">
              {t(`status.${status}`)}
            </Text>
          </View>
          <View
            className="px-xs py-[1px] rounded-full"
            style={{ backgroundColor: tc.background }}
          >
            <Text className="text-caption font-semibold text-text-secondary">
              {columnFeatures.length}
            </Text>
          </View>
        </View>

        {columnFeatures.length === 0 ? (
          <View
            className="rounded-md p-md items-center justify-center"
            style={{
              backgroundColor: tc.surface,
              borderColor: tc.border,
              borderWidth: 1,
              borderStyle: 'dashed',
              minHeight: 88,
              ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
            }}
          >
            <Text className="text-body-small text-text-muted text-center">
              {searchQuery.trim() || selectedVersion
                ? t('board.emptyFilter')
                : t('board.emptyColumn')}
            </Text>
          </View>
        ) : (
          <View className="gap-sm">
            {columnFeatures.map((feature) => (
              <RoadmapFeatureCard
                key={feature.id}
                feature={feature}
                isAdmin={isAdmin}
                isUpvoting={toggleUpvote.isFeatureUpvoting(feature.id)}
                onPress={() => router.push(`/roadmap/feature/${feature.id}` as never)}
                onUpvote={() => {
                  void handleUpvote(feature.id);
                }}
                onShare={() => {
                  void handleShare(feature);
                }}
                onMoveStatus={
                  isAdmin
                    ? (nextStatus) => {
                        void handleMoveStatus(feature, nextStatus);
                      }
                    : undefined
                }
                onEdit={
                  isAdmin
                    ? () => {
                        setEditingFeature(feature);
                        setPromotingRequest(null);
                        setFormSheetVisible(true);
                      }
                    : undefined
                }
                onDelete={
                  isAdmin
                    ? () => setDeleteTarget(feature)
                    : undefined
                }
              />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <>
      <Head>
        <title>{t('pageTitle')}</title>
      </Head>
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <ScrollView
          contentContainerStyle={{
            maxWidth: 1320,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: width < 640 ? 16 : 24,
            paddingTop: 20,
            paddingBottom: 48,
            gap: 20,
          }}
        >
          {/* Top navigation & branding bar */}
          <View className="flex-row items-center justify-between flex-wrap gap-sm">
            <View className="flex-row items-center gap-sm">
              <Pressable
                onPress={() => {
                  if (hasSession) {
                    router.push('/' as never);
                  } else {
                    void Linking.openURL('https://vacationist.app');
                  }
                }}
                className="flex-row items-center gap-xs"
              >
                <ThemedIcon name="color-wand-outline" size={24} color={tc.primary} />
                <Text className="text-heading-md font-bold text-text-primary">Vacationist</Text>
              </Pressable>
              {isAdmin && (
                <View
                  className="px-sm py-[2px] rounded-full"
                  style={{ backgroundColor: tc.primary }}
                >
                  <Text
                    className="text-caption font-semibold"
                    style={{ color: isColorful ? tc.surface : '#FFFFFF' }}
                  >
                    {t('admin.badge')}
                  </Text>
                </View>
              )}
            </View>

            <View className="flex-row items-center gap-sm flex-wrap">
              {/* Language switcher: DE first (DACH-first rule) */}
              <View
                className="flex-row rounded-full overflow-hidden"
                style={{ borderWidth: 1, borderColor: tc.border, backgroundColor: tc.surface }}
              >
                {(['de', 'en'] as const).map((loc) => {
                  const active = currentLocale === loc;
                  return (
                    <Pressable
                      key={loc}
                      onPress={() => handleLanguageSwitch(loc)}
                      accessibilityRole="button"
                      className="px-sm py-[5px]"
                      style={{
                        backgroundColor: active ? tc.primary : 'transparent',
                      }}
                    >
                      <Text
                        className="text-caption font-bold uppercase"
                        style={{
                          color: active
                            ? (isColorful ? tc.surface : '#FFFFFF')
                            : tc.textSecondary,
                        }}
                      >
                        {loc}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {hasSession ? (
                <Button
                  label={t('header.backToTrips')}
                  variant="secondary"
                  onPress={() => router.push('/' as never)}
                />
              ) : (
                <Button
                  label={t('header.signIn')}
                  variant="secondary"
                  onPress={handleSignInPress}
                />
              )}
            </View>
          </View>

          {/* Hero header & primary CTAs */}
          <View
            style={
              width < 640
                ? { flexDirection: 'column', alignItems: 'stretch', gap: 16 }
                : { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }
            }
          >
            <View
              className="gap-xs"
              style={{
                maxWidth: 680,
                width: width < 640 ? '100%' : undefined,
                flexShrink: 1,
                minWidth: 0,
              }}
            >
              <Text className="text-heading-xl text-text-primary">{t('header.title')}</Text>
              <Text className="text-body text-text-secondary" style={{ flexShrink: 1 }}>
                {t('header.subtitle')}
              </Text>
            </View>

            <View className="flex-row items-center gap-sm flex-wrap">
              {isAdmin && (
                <>
                  <Button
                    label={
                      pendingCount > 0
                        ? `${t('admin.pendingRequests')} (${pendingCount})`
                        : t('admin.pendingRequests')
                    }
                    variant="secondary"
                    onPress={() => setRequestsSheetVisible(true)}
                  />
                  <Button
                    label={t('admin.addFeature')}
                    variant="secondary"
                    onPress={() => {
                      setEditingFeature(null);
                      setPromotingRequest(null);
                      setFormSheetVisible(true);
                    }}
                  />
                </>
              )}
              <Button
                label={t('header.suggestFeature')}
                onPress={() => setRequestSheetVisible(true)}
              />
            </View>
          </View>

          {/* Search & target_version filter chips */}
          <View className="gap-sm">
            <View style={{ maxWidth: 420, width: '100%' }}>
              <SearchInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={t('filter.searchPlaceholder')}
              />
            </View>

            {versions.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: 8, alignItems: 'center' }}
              >
                <Pressable
                  onPress={() => setSelectedVersion(null)}
                  className="px-md py-xs rounded-full"
                  style={{
                    backgroundColor: selectedVersion === null ? tc.primary : tc.surface,
                    borderColor: selectedVersion === null ? tc.primary : tc.border,
                    borderWidth: 1,
                  }}
                >
                  <Text
                    className="text-body-small font-semibold"
                    style={{
                      color:
                        selectedVersion === null
                          ? (isColorful ? tc.surface : '#FFFFFF')
                          : tc.textPrimary,
                    }}
                  >
                    {t('filter.allVersions')}
                  </Text>
                </Pressable>

                {versions.map((ver) => {
                  const active = selectedVersion === ver;
                  return (
                    <Pressable
                      key={ver}
                      onPress={() => setSelectedVersion(active ? null : ver)}
                      className="px-md py-xs rounded-full"
                      style={{
                        backgroundColor: active ? tc.primary : tc.surface,
                        borderColor: active ? tc.primary : tc.border,
                        borderWidth: 1,
                      }}
                    >
                      <Text
                        className="text-body-small font-semibold"
                        style={{
                          color: active
                            ? (isColorful ? tc.surface : '#FFFFFF')
                            : tc.textPrimary,
                        }}
                      >
                        {t('filter.versionPrefix', { version: ver })}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Delete confirmation banner */}
          {deleteTarget && (
            <View
              className="rounded-md p-md flex-row items-center justify-between flex-wrap gap-sm"
              style={{
                backgroundColor: tc.surface,
                borderColor: tc.danger,
                borderWidth: isColorful ? 2 : 1,
                ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <View className="flex-1 gap-[2px]" style={{ minWidth: 220 }}>
                <Text className="text-body font-bold text-text-primary">
                  {t('admin.deleteConfirmTitle')}
                </Text>
                <Text className="text-body-small text-text-secondary">
                  {getLocalizedFeatureTitle(deleteTarget, currentLocale)}: {t('admin.deleteConfirmBody')}
                </Text>
              </View>
              <View className="flex-row gap-xs">
                <Button
                  label={t('request.cancel')}
                  variant="secondary"
                  onPress={() => setDeleteTarget(null)}
                />
                <Pressable
                  onPress={() => {
                    void handleConfirmDelete();
                  }}
                  disabled={isMutationBusy(deleteFeature)}
                  className="min-h-[48px] rounded-md px-lg items-center justify-center flex-row gap-sm"
                  style={{
                    backgroundColor: tc.danger,
                    opacity: isMutationBusy(deleteFeature) ? 0.5 : 1,
                  }}
                >
                  {isMutationBusy(deleteFeature) ? (
                    <ActivityIndicator size="small" color={isColorful ? tc.surface : '#FFFFFF'} />
                  ) : (
                    <Text
                      className="text-body font-semibold"
                      style={{ color: isColorful ? tc.surface : '#FFFFFF' }}
                    >
                      {t('admin.deleteConfirmAction')}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}

          {/* Kanban Board */}
          {featuresUx.showSkeleton || isAuthLoading ? (
            <View className="py-3xl items-center justify-center">
              <ActivityIndicator size="large" color={tc.primary} />
            </View>
          ) : featuresUx.showOfflineEmpty ? (
            <View
              className="rounded-md p-xl items-center gap-sm"
              style={{
                backgroundColor: tc.surface,
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <Text className="text-body text-text-secondary text-center">
                {t('board.offlineError')}
              </Text>
              <Button
                label={t('board.retry')}
                variant="secondary"
                onPress={() => {
                  void featuresQuery.refetch();
                }}
              />
            </View>
          ) : featuresUx.showError ? (
            <View
              className="rounded-md p-xl items-center gap-sm"
              style={{
                backgroundColor: tc.surface,
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <Text className="text-body text-text-secondary text-center">
                {t('board.loadError')}
              </Text>
              <Button
                label={t('board.retry')}
                variant="secondary"
                onPress={() => {
                  void featuresQuery.refetch();
                }}
              />
            </View>
          ) : !isDesktop && !isTablet ? (
            <View className="gap-md">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {ROADMAP_STATUS.map((s) => {
                  const active = activeMobileStatus === s;
                  return (
                    <TouchableOpacity
                      key={s}
                      onPress={() => setActiveMobileStatus(s)}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? tc.primary : tc.surface,
                        borderColor: active ? tc.primary : tc.border,
                        borderWidth: 1,
                      }}
                    >
                      <Text
                        className="text-body-small font-semibold"
                        style={{
                          color: active
                            ? (isColorful ? tc.surface : '#FFFFFF')
                            : tc.textPrimary,
                        }}
                      >
                        {t(`status.${s}`)} ({grouped[s].length})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              {renderColumn(activeMobileStatus)}
            </View>
          ) : (
            <View
              style={
                isDesktop
                  ? { flexDirection: 'row', alignItems: 'flex-start', gap: 16 }
                  : { flexDirection: 'row', flexWrap: 'wrap', gap: 16 }
              }
            >
              {ROADMAP_STATUS.map(renderColumn)}
            </View>
          )}
        </ScrollView>

        <FeatureRequestSheet
          visible={requestSheetVisible}
          onClose={() => setRequestSheetVisible(false)}
        />

        {isAdmin && (
          <>
            <RoadmapFeatureFormSheet
              visible={formSheetVisible}
              editingFeature={editingFeature}
              promotingRequest={promotingRequest}
              onClose={() => {
                setFormSheetVisible(false);
                setEditingFeature(null);
                setPromotingRequest(null);
              }}
            />
            <PendingRequestsSheet
              visible={requestsSheetVisible}
              onClose={() => setRequestsSheetVisible(false)}
              onPromote={(req) => {
                setRequestsSheetVisible(false);
                setEditingFeature(null);
                setPromotingRequest(req);
                setFormSheetVisible(true);
              }}
            />
          </>
        )}
      </SafeAreaView>
    </>
  );
}
