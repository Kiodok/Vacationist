import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Head from 'expo-router/head';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { persistLocale } from '@vacationist/i18n';
import { dayjs } from '@vacationist/utils';
import { Button, ThemedIcon, useThemeColors, useResolvedTheme } from '@vacationist/ui';
import { ROADMAP_STATUS } from '@vacationist/types';
import type { RoadmapStatus, SupportedLocale } from '@vacationist/types';
import { RoadmapRateLimitError } from '@vacationist/api';
import { getQueryDisplayState } from '../../../src/hooks/useOfflineAwareQuery';
import { savePostAuthRedirect } from '../../../src/features/roadmap/utils/postAuthRedirect';
import { useAuthStore } from '../../../src/stores/authStore';
import { useToastStore } from '../../../src/stores/toastStore';
import { shareText } from '../../../src/utils/share';
import { isMutationBusy } from '../../../src/utils/mutationStatus';
import {
  useDeleteRoadmapFeature,
  useIsRoadmapAdmin,
  useRoadmapFeature,
  useToggleRoadmapUpvote,
  useUpdateRoadmapFeature,
} from '../../../src/features/roadmap/hooks/useRoadmap';
import {
  buildRoadmapFeatureUrl,
  buildRoadmapShareText,
  getLocalizedFeatureDescription,
  getLocalizedFeatureTitle,
  isValidUuid,
  normalizeTargetVersion,
} from '../../../src/features/roadmap/utils/roadmapHelpers';
import { RoadmapStatusBadge } from '../../../src/features/roadmap/components/RoadmapStatusBadge';
import { RoadmapFeatureFormSheet } from '../../../src/features/roadmap/components/RoadmapFeatureFormSheet';
import { RoadmapNativeFallback } from '../../../src/features/roadmap/components/RoadmapNativeFallback';

export default function RoadmapFeatureDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const featureId = typeof params.id === 'string' ? params.id.trim() : '';

  if (Platform.OS !== 'web') {
    return <RoadmapNativeFallback path={isValidUuid(featureId) ? `/feature/${featureId}` : ''} />;
  }
  return <RoadmapFeatureDetailWeb featureId={featureId} />;
}

function RoadmapFeatureDetailWeb({ featureId }: { featureId: string }) {
  const { t, i18n } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';
  const router = useRouter();
  const hasSession = useAuthStore((s) => s.hasSession);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const addToast = useToastStore((s) => s.addToast);

  const valid = isValidUuid(featureId);
  const featureQuery = useRoadmapFeature(featureId);
  const featureUx = getQueryDisplayState(featureQuery);
  const isAdminQuery = useIsRoadmapAdmin();
  const isAdmin = Boolean(isAdminQuery.data);

  const toggleUpvote = useToggleRoadmapUpvote();
  const updateFeature = useUpdateRoadmapFeature();
  const deleteFeature = useDeleteRoadmapFeature();

  const [editSheetVisible, setEditSheetVisible] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentLocale: SupportedLocale = i18n.language?.startsWith('de') ? 'de' : 'en';
  const feature = featureQuery.data ?? null;
  const displayTitle = feature ? getLocalizedFeatureTitle(feature, currentLocale) : '';
  const displayDescription = feature ? getLocalizedFeatureDescription(feature, currentLocale) : '';

  function handleLanguageSwitch(nextLocale: SupportedLocale) {
    persistLocale(nextLocale);
  }

  function handleSignIn() {
    if (Platform.OS === 'web') {
      savePostAuthRedirect(valid ? `/roadmap/feature/${featureId}` : '/roadmap');
    }
    router.push('/(auth)/login' as never);
  }

  async function handleShare() {
    if (!feature) return;
    const text = buildRoadmapShareText(feature, currentLocale);
    const result = await shareText({ text, title: displayTitle });
    if (result === 'copied') {
      addToast('success', t('card.shareCopied'));
    }
  }

  async function handleCopyLink() {
    if (!feature) return;
    const url = buildRoadmapFeatureUrl(feature.id);
    const result = await shareText({ text: url, title: displayTitle });
    if (result === 'copied') {
      addToast('success', t('card.linkCopied'));
    }
  }

  async function handleUpvote() {
    if (!feature) return;
    try {
      await toggleUpvote.mutateAsync(feature.id);
    } catch (err) {
      if (err instanceof RoadmapRateLimitError) {
        addToast('error', t('board.upvoteRateLimitError'));
      } else {
        addToast('error', t('board.upvoteError'));
      }
    }
  }

  async function handleStatusChange(nextStatus: RoadmapStatus) {
    if (!feature || feature.status === nextStatus) return;
    try {
      await updateFeature.mutateAsync({ id: feature.id, input: { status: nextStatus } });
      addToast('success', t('admin.updatedToast'));
    } catch {
      addToast('error', t('admin.saveError'));
    }
  }

  async function handleDelete() {
    if (!feature) return;
    try {
      await deleteFeature.mutateAsync(feature.id);
      addToast('success', t('admin.deletedToast'));
      router.replace('/roadmap' as never);
    } catch {
      addToast('error', t('admin.deleteError'));
    }
  }

  const pageTitle = feature
    ? t('featurePageTitle', { title: displayTitle })
    : t('pageTitle');

  const upvoteTextColor = feature?.has_upvoted
    ? (isColorful ? tc.surface : '#FFFFFF')
    : tc.textPrimary;

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
      </Head>
      <SafeAreaView className="flex-1 bg-background" edges={['top']}>
        <ScrollView
          contentContainerStyle={{
            maxWidth: 760,
            width: '100%',
            alignSelf: 'center',
            paddingHorizontal: 20,
            paddingTop: 24,
            paddingBottom: 48,
            gap: 20,
          }}
        >
          {/* Header navigation */}
          <View className="flex-row items-center justify-between flex-wrap gap-sm">
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/roadmap' as never);
                }
              }}
              className="flex-row items-center gap-xs py-xs"
            >
              <ThemedIcon name="arrow-back-outline" size={20} color={tc.primary} />
              <Text className="text-body font-semibold" style={{ color: tc.primary }}>
                {t('header.backToRoadmap')}
              </Text>
            </Pressable>

            <View className="flex-row items-center gap-sm">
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
                      className="px-sm py-[5px]"
                      style={{ backgroundColor: active ? tc.primary : 'transparent' }}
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

              {!hasSession && (
                <Button
                  label={t('header.signIn')}
                  variant="secondary"
                  onPress={handleSignIn}
                />
              )}
            </View>
          </View>

          {!valid ? (
            <View
              className="bg-surface rounded-lg p-xl items-center gap-md"
              style={{
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <ThemedIcon name="compass-outline" size={40} color={tc.textMuted} />
              <Text className="text-heading-lg text-text-primary text-center">
                {t('detail.notFoundTitle')}
              </Text>
              <Text className="text-body text-text-secondary text-center">
                {t('detail.notFoundBody')}
              </Text>
              <Button
                label={t('detail.viewAll')}
                onPress={() => router.replace('/roadmap' as never)}
              />
            </View>
          ) : featureUx.showSkeleton || isAuthLoading ? (
            <View className="py-3xl items-center">
              <ActivityIndicator size="large" color={tc.primary} />
            </View>
          ) : featureUx.showOfflineEmpty ? (
            <View
              className="bg-surface rounded-lg p-xl items-center gap-md"
              style={{
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <Text className="text-body text-text-secondary text-center">
                {t('board.offlineError')}
              </Text>
              <Button
                label={t('board.retry')}
                variant="secondary"
                onPress={() => {
                  void featureQuery.refetch();
                }}
              />
            </View>
          ) : featureUx.showError ? (
            <View
              className="bg-surface rounded-lg p-xl items-center gap-md"
              style={{
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <Text className="text-body text-text-secondary text-center">
                {t('board.loadError')}
              </Text>
              <Button
                label={t('board.retry')}
                variant="secondary"
                onPress={() => {
                  void featureQuery.refetch();
                }}
              />
            </View>
          ) : !feature ? (
            <View
              className="bg-surface rounded-lg p-xl items-center gap-md"
              style={{
                borderColor: tc.border,
                borderWidth: isColorful ? 1.5 : 1,
                ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
              }}
            >
              <ThemedIcon name="compass-outline" size={40} color={tc.textMuted} />
              <Text className="text-heading-lg text-text-primary text-center">
                {t('detail.notFoundTitle')}
              </Text>
              <Text className="text-body text-text-secondary text-center">
                {t('detail.notFoundBody')}
              </Text>
              <Button
                label={t('detail.viewAll')}
                onPress={() => router.replace('/roadmap' as never)}
              />
            </View>
          ) : (
            <>
              <View
                className="bg-surface rounded-lg p-lg gap-md"
                style={{
                  borderColor: tc.border,
                  borderWidth: isColorful ? 1.5 : 1,
                  ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
                }}
              >
                <View className="flex-row items-center flex-wrap gap-sm">
                  <RoadmapStatusBadge status={feature.status} />
                  {normalizeTargetVersion(feature.target_version) && (
                    <View
                      className="px-sm py-[3px] rounded-full"
                      style={{
                        backgroundColor: isColorful ? tc.surfaceElevated : tc.background,
                        borderColor: tc.primary,
                        borderWidth: 1,
                      }}
                    >
                      <Text className="text-caption font-semibold" style={{ color: tc.primary }}>
                        {t('card.targetVersion', { version: normalizeTargetVersion(feature.target_version) })}
                      </Text>
                    </View>
                  )}
                </View>

                <Text className="text-heading-xl text-text-primary">{displayTitle}</Text>

                <View className="gap-xs">
                  <Text className="text-label font-semibold text-text-muted uppercase">
                    {t('detail.descriptionLabel')}
                  </Text>
                  <Text className="text-body text-text-primary" style={{ lineHeight: 24 }}>
                    {displayDescription}
                  </Text>
                </View>

                <Text className="text-caption text-text-muted">
                  {t('detail.updatedLabel', {
                    date: dayjs(feature.updated_at).format(currentLocale === 'de' ? 'DD.MM.YYYY' : 'MMM D, YYYY'),
                  })}
                </Text>

                <View className="flex-row items-center flex-wrap gap-sm pt-sm" style={{ borderTopWidth: 1, borderTopColor: tc.border }}>
                  <Pressable
                    onPress={() => {
                      void handleUpvote();
                    }}
                    disabled={toggleUpvote.isFeatureUpvoting(feature.id)}
                    accessibilityRole="button"
                    className="flex-row items-center gap-xs px-md py-sm rounded-full"
                    style={{
                      backgroundColor: feature.has_upvoted
                        ? tc.primary
                        : (isColorful ? tc.surfaceElevated : tc.background),
                      borderColor: feature.has_upvoted ? tc.primary : tc.border,
                      borderWidth: 1,
                    }}
                  >
                    <ThemedIcon
                      name={feature.has_upvoted ? 'caret-up' : 'caret-up-outline'}
                      size={18}
                      color={upvoteTextColor}
                    />
                    <Text className="text-body font-semibold" style={{ color: upvoteTextColor }}>
                      {feature.has_upvoted ? t('card.upvoted') : t('card.upvote')} ({feature.upvote_count})
                    </Text>
                  </Pressable>

                  <Button
                    label={t('card.share')}
                    onPress={() => {
                      void handleShare();
                    }}
                  />

                  <Button
                    label={t('card.copyLink')}
                    variant="secondary"
                    onPress={() => {
                      void handleCopyLink();
                    }}
                  />
                </View>
              </View>

              {isAdmin && (
                <View
                  className="bg-surface rounded-lg p-lg gap-md"
                  style={{
                    borderColor: tc.primary,
                    borderWidth: isColorful ? 1.5 : 1,
                    ...(isColorful ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
                  }}
                >
                  <Text className="text-heading-sm text-text-primary">{t('detail.adminTitle')}</Text>

                  <View className="flex-row flex-wrap gap-xs">
                    {ROADMAP_STATUS.map((s) => {
                      const active = feature.status === s;
                      return (
                        <Pressable
                          key={s}
                          onPress={() => {
                            void handleStatusChange(s);
                          }}
                          disabled={isMutationBusy(updateFeature)}
                          className="px-md py-xs rounded-full"
                          style={{
                            backgroundColor: active ? tc.primary : tc.background,
                            borderColor: active ? tc.primary : tc.border,
                            borderWidth: 1,
                            opacity: isMutationBusy(updateFeature) ? 0.5 : 1,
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
                            {t(`status.${s}`)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {confirmDelete ? (
                    <View className="flex-row items-center justify-between flex-wrap gap-sm pt-xs">
                      <Text className="text-body-small text-text-secondary flex-1">
                        {t('admin.deleteConfirmTitle')} {t('admin.deleteConfirmBody')}
                      </Text>
                      <View className="flex-row gap-xs">
                        <Button
                          label={t('request.cancel')}
                          variant="secondary"
                          onPress={() => setConfirmDelete(false)}
                        />
                        <Pressable
                          onPress={() => {
                            void handleDelete();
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
                  ) : (
                    <View className="flex-row gap-sm flex-wrap">
                      <Button
                        label={t('admin.editTitle')}
                        variant="secondary"
                        onPress={() => setEditSheetVisible(true)}
                      />
                      <Pressable
                        onPress={() => setConfirmDelete(true)}
                        className="min-h-[48px] rounded-md px-lg items-center justify-center"
                        style={{
                          backgroundColor: 'transparent',
                          borderColor: tc.danger,
                          borderWidth: 1,
                        }}
                      >
                        <Text className="text-body font-semibold" style={{ color: tc.danger }}>
                          {t('admin.delete')}
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              )}
            </>
          )}
        </ScrollView>

        {isAdmin && feature && (
          <RoadmapFeatureFormSheet
            visible={editSheetVisible}
            editingFeature={feature}
            promotingRequest={null}
            onClose={() => setEditSheetVisible(false)}
          />
        )}
      </SafeAreaView>
    </>
  );
}
