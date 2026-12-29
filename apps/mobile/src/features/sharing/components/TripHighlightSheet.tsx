import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TouchableOpacity,
  Modal,
  ScrollView,
  ActivityIndicator,
  Switch,
  Linking,
  useWindowDimensions,
  Platform,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQueries } from '@tanstack/react-query';
import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import { getAccommodationVotes } from '@vacationist/api';
import type { AccommodationVote, HighlightFormat, ShareCardMode } from '@vacationist/types';
import { formatDateRange } from '@vacationist/utils';
import { colors, ThemedIcon, useResolvedTheme, useThemeColors } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { useTrip } from '../../trips/hooks/useTrips';
import { useTripMembers, useCurrentMemberRole } from '../../trips/hooks/useMembers';
import { useActiveInvites, useCreateInvite } from '../../trips/hooks/useInvites';
import { useAllActivities } from '../../activities/hooks/useActivities';
import { useAccommodations } from '../../accommodations/hooks/useAccommodations';
import { useTripActivityVotes, useTripBlindVoteCounts } from '../../activities/hooks/useVotes';
import { useHighlightCandidates } from '../hooks/useTripHighlightData';
import { useHighlightSelection } from '../hooks/useHighlightSelection';
import { buildRenderData } from '../utils/highlightSelection';
import { buildVoteCardData, buildWhatsAppShareMessage } from '../utils/voteCardData';
import { renderHighlightCardToBlob, renderVoteCardToBlob, type WebCardLabels } from '../utils/renderCardToPngWeb';
import { HighlightCard } from './HighlightCard';
import { VoteSummaryCard } from './VoteSummaryCard';
import { HighlightContentPicker } from './HighlightContentPicker';

// Gate on the native module before requiring react-native-view-shot.
type CaptureRefFn = (ref: React.RefObject<ViewInstance | null>, options?: { format?: string; quality?: number }) => Promise<string>;
const _viewShotNative = requireOptionalNativeModule('RNViewShot');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const captureRef: CaptureRefFn | null = _viewShotNative ? require('react-native-view-shot').captureRef as CaptureRefFn : null;

interface TripHighlightSheetProps {
  visible: boolean;
  onClose: () => void;
  tripId: string;
  initialMode?: ShareCardMode;
}

export function TripHighlightSheet({
  visible,
  onClose,
  tripId,
  initialMode = 'highlights',
}: TripHighlightSheetProps) {
  const { t, i18n } = useTranslation('sharing');
  const { t: tTrips } = useTranslation('trips');
  const { t: tActivities } = useTranslation('activities');
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const theme = useResolvedTheme();
  const themeColors = useThemeColors();
  const isColorful = theme === 'colorful';
  const addToast = useToastStore((s) => s.addToast);

  const [mode, setMode] = useState<ShareCardMode>(initialMode);
  const [step, setStep] = useState<'select' | 'preview'>(initialMode === 'votes' ? 'preview' : 'select');
  const [includeJoinLink, setIncludeJoinLink] = useState(true);
  const [isCapturing, setIsCapturing] = useState(false);

  const { data: trip } = useTrip(tripId);
  const { data: members = [] } = useTripMembers(tripId);
  const { data: role } = useCurrentMemberRole(tripId);
  const isOrganizer = role === 'organizer';
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: activeInvites = [] } = useActiveInvites(tripId);
  const createInvite = useCreateInvite(tripId);

  const { data: allActivities = [] } = useAllActivities(tripId, visible && mode === 'votes');
  const { data: allAccommodations = [] } = useAccommodations(tripId);
  const { data: activityVotes = [] } = useTripActivityVotes(tripId);
  const { data: blindVoteCounts } = useTripBlindVoteCounts(tripId);

  const openAccommodations = useMemo(
    () => (visible && mode === 'votes' ? allAccommodations.filter((a) => !a.deleted_at && a.voting_open) : []),
    [visible, mode, allAccommodations],
  );
  const accVoteQueries = useQueries({
    queries: openAccommodations.map((a) => ({
      queryKey: ['accommodations', a.id, 'votes'],
      queryFn: () => getAccommodationVotes(a.id),
      enabled: visible && mode === 'votes',
      retry: 1,
    })),
  });
  const accommodationVotesById = useMemo(() => {
    const out: Record<string, AccommodationVote[]> = {};
    openAccommodations.forEach((a, idx) => {
      const data = accVoteQueries[idx]?.data;
      if (data) out[a.id] = data;
    });
    return out;
  }, [openAccommodations, accVoteQueries]);

  const { candidates, isLoaded } = useHighlightCandidates(tripId);
  const {
    selection,
    format,
    setFormat,
    toggleItem,
    setAccommodation,
    toggleMembers,
    toggleStats,
    toggleShoppingStat,
    resetToDefaults,
    canAdd,
    wasTrimmed,
    slotsUsed,
    slotBudget,
  } = useHighlightSelection(tripId, candidates, isLoaded);

  const cardRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (visible) {
      setMode(initialMode);
      setStep(initialMode === 'votes' ? 'preview' : 'select');
    }
  }, [visible, initialMode]);

  const existingReusableInvite = useMemo(
    () => activeInvites.find((inv) => !inv.revoked_at && inv.max_uses == null),
    [activeInvites],
  );

  const joinBadgeText = includeJoinLink
    ? isOrganizer
      ? t('card.joinBadgeOrganizer')
      : t('card.joinBadgeMember')
    : null;

  const renderData = useMemo(
    () => (candidates && selection ? buildRenderData(candidates, selection) : null),
    [candidates, selection],
  );

  const effectiveFormat: HighlightFormat = mode === 'votes' ? 'square' : format;

  const voteRenderData = useMemo(() => {
    if (!trip) return null;
    return buildVoteCardData({
      tripTitle: trip.title,
      destinationName: trip.destination_name,
      startDate: trip.start_date,
      endDate: trip.end_date,
      memberCount: members.length > 0 ? members.length : trip.member_count,
      activities: allActivities,
      accommodations: allAccommodations,
      activityVotes,
      accommodationVotesById,
      blindVoteCounts,
      format: 'square',
      currentUserId,
      joinBadgeText,
    });
  }, [trip, members, allActivities, allAccommodations, activityVotes, accommodationVotesById, blindVoteCounts, currentUserId, joinBadgeText]);

  const cardWidth = Math.min(screenWidth - 48, 360);
  const buttonTextColor = isColorful ? colors.surface : '#FFFFFF';
  const canRenderCurrentCard = mode === 'votes' ? !!voteRenderData : !!renderData;

  const webLabels: WebCardLabels = useMemo(() => ({
    flexibleDates: tTrips('dates.flexible'),
    accommodation: t('highlights.accommodation'),
    days: t('highlights.days'),
    members: t('highlights.members'),
    shoppingItems: t('highlights.shoppingItems'),
    poweredBy: t('highlights.poweredBy'),
    sections: {
      activities: t('highlights.topActivities'),
      transfers: t('highlights.section.transfers'),
      recipes: t('highlights.section.recipes'),
    },
    votesHeader: t('votes.header'),
    openVotesCount: (count) => t('votes.openCount', { count }),
    votedProgress: (count, total) => t('votes.progress', { count, total }),
    blindVote: t('votes.blindBadge'),
    moreVotes: (count) => t('votes.more', { count }),
    stayLabel: t('votes.stayLabel'),
    activityLabel: t('votes.activityLabel'),
    noOpenVotes: t('votes.empty'),
    voteLabels: {
      must_do: tActivities('voteType.must_do'),
      like: tActivities('voteType.like'),
      open: tActivities('voteType.open'),
      skip: tActivities('voteType.skip'),
      group_blocker: tActivities('voteType.group_blocker'),
    },
  }), [t, tTrips, tActivities]);

  async function resolveJoinUrl(): Promise<string | null> {
    if (!includeJoinLink) return null;
    if (!isOrganizer) {
      return `https://web.vacationist.app/trip/${tripId}`;
    }
    if (existingReusableInvite) {
      return `https://vacationist.app/join?token=${existingReusableInvite.token}`;
    }
    try {
      const created = await createInvite.mutateAsync({ expires_in: '7d' });
      return `https://vacationist.app/join?token=${created.token}`;
    } catch {
      return `https://web.vacationist.app/trip/${tripId}`;
    }
  }

  async function buildCaption(): Promise<string> {
    const joinUrl = await resolveJoinUrl();
    return buildWhatsAppShareMessage({
      mode,
      tripTitle: trip?.title ?? 'Trip',
      dateRange: formatDateRange(trip?.start_date, trip?.end_date, tTrips('dates.flexible')),
      openVoteCount: voteRenderData?.totalOpenVotes ?? 0,
      joinUrl,
      locale: i18n.language,
    });
  }

  async function handleShareCard() {
    if (!canRenderCurrentCard || isCapturing) return;
    setIsCapturing(true);
    try {
      const caption = await buildCaption();
      const filename = mode === 'votes' ? 'trip-votes.png' : 'trip-highlights.png';

      if (Platform.OS === 'web') {
        const blob =
          mode === 'votes' && voteRenderData
            ? await renderVoteCardToBlob(voteRenderData, effectiveFormat, themeColors, webLabels)
            : renderData
              ? await renderHighlightCardToBlob(renderData, effectiveFormat, themeColors, webLabels, joinBadgeText)
              : null;
        if (!blob) throw new Error('Card data missing');

        const file = typeof File !== 'undefined' ? new File([blob], filename, { type: 'image/png' }) : null;
        const nav = typeof navigator !== 'undefined' ? navigator : null;
        if (file && nav && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
          try {
            await nav.share({ files: [file], text: caption });
            onClose();
            addToast('success', t('toast.highlightShared'));
            return;
          } catch (shareErr) {
            if ((shareErr as { name?: string })?.name === 'AbortError') return;
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        try {
          await Clipboard.setStringAsync(caption);
        } catch {
          // Clipboard optional on restricted contexts
        }
        onClose();
        addToast('success', t('toast.cardDownloadedWithCaption'));
      } else {
        if (!captureRef || !cardRef.current) {
          addToast('error', t('toast.highlightFailed'));
          return;
        }
        const uri = await captureRef(cardRef, { format: 'png', quality: 1.0 });
        try {
          await Clipboard.setStringAsync(caption);
        } catch {
          // Non-fatal
        }
        const available = await Sharing.isAvailableAsync();
        if (!available) {
          onClose();
          addToast('error', t('toast.highlightFailed'));
          return;
        }
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: mode === 'votes' ? t('votes.title') : t('highlights.title'),
        });
        onClose();
        addToast('success', t('toast.highlightShared'));
      }
    } catch (e) {
      console.error('[TripHighlightSheet] capture/share failed:', e);
      addToast('error', t('toast.highlightFailed'));
    } finally {
      setIsCapturing(false);
    }
  }

  async function handleOpenWhatsApp() {
    setIsCapturing(true);
    try {
      const caption = await buildCaption();
      const waUrl = `https://wa.me/?text=${encodeURIComponent(caption)}`;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      } else {
        await Linking.openURL(waUrl);
      }
      addToast('success', t('toast.whatsAppOpened'));
    } catch {
      addToast('error', t('toast.highlightFailed'));
    } finally {
      setIsCapturing(false);
    }
  }

  async function handleCopyCaption() {
    setIsCapturing(true);
    try {
      const caption = await buildCaption();
      await Clipboard.setStringAsync(caption);
      addToast('success', t('toast.captionCopied'));
    } catch {
      addToast('error', t('toast.highlightFailed'));
    } finally {
      setIsCapturing(false);
    }
  }

  const canPressShare = canRenderCurrentCard && !isCapturing && (Platform.OS === 'web' || !!captureRef);

  return (
    <>
      {/* Off-screen capture surface for native view-shot */}
      {Platform.OS !== 'web' && (mode === 'votes' ? voteRenderData : renderData) && (
        <View
          ref={cardRef}
          collapsable={false}
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: -(cardWidth + 100) }}
        >
          {mode === 'votes' && voteRenderData ? (
            <VoteSummaryCard data={voteRenderData} format="square" width={cardWidth} />
          ) : renderData ? (
            <HighlightCard data={renderData} format={effectiveFormat} width={cardWidth} joinBadgeText={joinBadgeText} />
          ) : null}
        </View>
      )}

      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <SwipeToDismiss
          onDismiss={onClose}
          className="bg-surface-elevated rounded-t-lg px-md pt-md"
          style={{ paddingBottom: Math.max(insets.bottom, 32), maxHeight: '92%' }}
        >
          <View className="items-center mb-md">
            <View className="w-[36px] h-[4px] rounded-full bg-border" />
          </View>

          <View className="flex-row items-center gap-sm mb-xs">
            {mode === 'highlights' && step === 'preview' && (
              <Pressable
                onPress={() => setStep('select')}
                hitSlop={8}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <ThemedIcon name="chevron-back" size={22} color={colors.primary} />
              </Pressable>
            )}
            <Text className="text-heading-m text-text-primary">
              {mode === 'votes' ? t('votes.title') : t('highlights.title')}
            </Text>
          </View>

          {/* Mode segmented toggle — TouchableOpacity with static flex:1 for Android */}
          <View className="flex-row bg-surface border border-border rounded-md p-xs gap-xs mb-sm">
            {(['highlights', 'votes'] as ShareCardMode[]).map((m) => {
              const active = mode === m;
              return (
                <TouchableOpacity
                  key={m}
                  activeOpacity={0.8}
                  onPress={() => {
                    setMode(m);
                    setStep(m === 'votes' ? 'preview' : 'select');
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 8,
                    alignItems: 'center',
                    backgroundColor: active ? colors.primary : 'transparent',
                  }}
                >
                  <Text
                    className={`text-body-small font-semibold ${!active ? 'text-text-secondary' : ''}`}
                    style={active ? { color: buttonTextColor } : undefined}
                  >
                    {m === 'highlights' ? t('card.modeHighlights') : t('card.modeVotes')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Format + join link row (Square/Story applies to Trip Highlights only) */}
          {mode === 'highlights' ? (
            <View className="flex-row items-center justify-between gap-sm mb-sm flex-wrap">
              <View className="flex-row gap-xs">
                {(['square', 'story'] as HighlightFormat[]).map((fmt) => (
                  <Pressable
                    key={fmt}
                    onPress={() => setFormat(fmt)}
                    className={`px-md py-xs rounded-full ${format === fmt ? 'bg-primary' : 'bg-surface'}`}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <Text
                      className={`text-body-small font-semibold ${format !== fmt ? 'text-text-secondary' : ''}`}
                      style={format === fmt ? { color: buttonTextColor } : undefined}
                    >
                      {fmt === 'square' ? t('highlights.squareFormat') : t('highlights.storyFormat')}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View className="flex-row items-center gap-xs">
                <Text className="text-body-small text-text-secondary">{t('card.includeJoinLink')}</Text>
                <Switch
                  value={includeJoinLink}
                  onValueChange={setIncludeJoinLink}
                  trackColor={{ false: '#3E3E3E', true: isColorful ? colors.surface : colors.primary }}
                  thumbColor={isColorful ? colors.surfaceElevated : '#FFFFFF'}
                  ios_backgroundColor="#3E3E3E"
                />
              </View>
            </View>
          ) : (
            <View className="flex-row items-center justify-between py-xs mb-sm">
              <Text className="text-body-small text-text-secondary">{t('card.includeJoinLink')}</Text>
              <Switch
                value={includeJoinLink}
                onValueChange={setIncludeJoinLink}
                trackColor={{ false: '#3E3E3E', true: isColorful ? colors.surface : colors.primary }}
                thumbColor={isColorful ? colors.surfaceElevated : '#FFFFFF'}
                ios_backgroundColor="#3E3E3E"
              />
            </View>
          )}

          {mode === 'highlights' && step === 'select' ? (
            <>
              <Text className="text-body-small text-text-secondary mb-sm">
                {t('highlights.selectContent')}
              </Text>
              {wasTrimmed && (
                <Text className="text-body-small text-warning mb-sm">{t('highlights.autoTrimmed')}</Text>
              )}

              {selection && (
                <View className="mb-sm">
                  <View className="flex-row items-center justify-between mb-xs">
                    <Text className="text-body-small text-text-secondary">
                      {t('highlights.slotsUsed', { used: slotsUsed, total: slotBudget })}
                    </Text>
                    <Pressable onPress={resetToDefaults} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                      <Text className="text-body-small text-primary font-semibold">
                        {t('highlights.resetDefaults')}
                      </Text>
                    </Pressable>
                  </View>
                  <View className="h-[6px] rounded-full bg-surface border border-border overflow-hidden">
                    <View
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, Math.round((slotsUsed / slotBudget) * 100))}%` }}
                    />
                  </View>
                  {slotsUsed >= slotBudget && (
                    <Text className="text-body-small text-text-muted mt-xs">{t('highlights.spaceFull')}</Text>
                  )}
                </View>
              )}

              <SheetScrollArea>
                <ScrollView showsVerticalScrollIndicator={false} className="mb-md">
                  {candidates && selection ? (
                    <HighlightContentPicker
                      candidates={candidates}
                      selection={selection}
                      canAdd={canAdd}
                      onToggleItem={toggleItem}
                      onSetAccommodation={setAccommodation}
                      onToggleMembers={toggleMembers}
                      onToggleStats={toggleStats}
                      onToggleShoppingStat={toggleShoppingStat}
                    />
                  ) : (
                    <View className="items-center py-xl">
                      <ActivityIndicator color={colors.primary} />
                    </View>
                  )}
                </ScrollView>
              </SheetScrollArea>

              <Pressable
                onPress={() => setStep('preview')}
                disabled={!renderData}
                className="py-md rounded-md bg-primary items-center"
                style={({ pressed }) => ({ opacity: pressed || !renderData ? 0.6 : 1 })}
              >
                <View className="flex-row items-center gap-sm">
                  <Text className="font-semibold text-body" style={{ color: buttonTextColor }}>{t('highlights.previewButton')}</Text>
                  <ThemedIcon name="chevron-forward" size={18} color={buttonTextColor} />
                </View>
              </Pressable>
            </>
          ) : (
            <>
              <SheetScrollArea>
                <ScrollView showsVerticalScrollIndicator={false} className="mb-md">
                  {mode === 'votes' ? (
                    voteRenderData ? (
                      <View style={{ alignItems: 'center' }}>
                        <VoteSummaryCard data={voteRenderData} format="square" width={cardWidth} />
                      </View>
                    ) : (
                      <View className="items-center py-xl">
                        <ActivityIndicator color={colors.primary} />
                      </View>
                    )
                  ) : renderData ? (
                    <View style={{ alignItems: 'center' }}>
                      <HighlightCard data={renderData} format={effectiveFormat} width={cardWidth} joinBadgeText={joinBadgeText} />
                    </View>
                  ) : (
                    <View className="items-center py-xl">
                      <ActivityIndicator color={colors.primary} />
                    </View>
                  )}
                </ScrollView>
              </SheetScrollArea>

              {/* Share actions */}
              <View className="gap-sm">
                <Pressable
                  onPress={handleShareCard}
                  disabled={!canPressShare}
                  className="py-md rounded-md bg-primary items-center"
                  style={({ pressed }) => ({ opacity: pressed || !canPressShare ? 0.6 : 1 })}
                >
                  {isCapturing ? (
                    <View className="flex-row items-center gap-sm">
                      <ActivityIndicator size="small" color={buttonTextColor} />
                      <Text className="font-semibold text-body" style={{ color: buttonTextColor }}>{t('highlights.capturing')}</Text>
                    </View>
                  ) : (
                    <View className="flex-row items-center gap-sm">
                      <ThemedIcon name={Platform.OS === 'web' ? 'download-outline' : 'share-social-outline'} size={18} color={buttonTextColor} />
                      <Text className="font-semibold text-body" style={{ color: buttonTextColor }}>
                        {Platform.OS === 'web' ? t('card.shareOrDownloadWeb') : t('highlights.shareButton')}
                      </Text>
                    </View>
                  )}
                </Pressable>

                <View className="flex-row gap-sm">
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleOpenWhatsApp}
                    disabled={isCapturing}
                    className="bg-surface border border-border"
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 12,
                      borderRadius: 10,
                      opacity: isCapturing ? 0.6 : 1,
                    }}
                  >
                    <ThemedIcon name="chatbubble-outline" size={16} color={colors.primary} />
                    <Text className="text-body-small font-semibold text-primary">
                      {t('card.sendWhatsApp')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleCopyCaption}
                    disabled={isCapturing}
                    className="bg-surface border border-border"
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 12,
                      borderRadius: 10,
                      opacity: isCapturing ? 0.6 : 1,
                    }}
                  >
                    <ThemedIcon name="copy-outline" size={16} color={colors.primary} />
                    <Text className="text-body-small font-semibold text-primary">
                      {t('card.copyTextLink')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}
        </SwipeToDismiss>
      </Modal>
    </>
  );
}
