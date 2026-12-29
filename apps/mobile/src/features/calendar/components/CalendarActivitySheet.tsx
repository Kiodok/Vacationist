import { useState, useMemo } from 'react';
import { View, Text, Pressable, Modal, ScrollView, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { Activity, VoteType } from '@vacationist/types';
import { formatActivityTime, dayjs, isWinningActivity, resolveCoAuthor, isBlindVotingHidden, isMysteryMaskedForUser, canRevealMysteryActivity, getMysteryRevealDateTime } from '@vacationist/utils';
import { StatusIndicator } from '../../activities/components/StatusIndicator';
import { VoteSummary } from '../../activities/components/VoteChip';
import { CoAuthorBadge } from '../../../components/CoAuthorBadge';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { useActivityVotes } from '../../activities/hooks/useVotes';
import { useRevealMysteryActivity } from '../../activities/hooks/useActivities';
import { useTripMembers, useCurrentMemberRole } from '../../trips/hooks/useMembers';
import { useAuthStore } from '../../../stores/authStore';
import { colors, METADATA_ICON_COLORS, RichText, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import type { IoniconsName } from '@vacationist/ui';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { SheetScrollArea } from '../../../components/SheetScrollArea';

interface CalendarActivitySheetProps {
  visible: boolean;
  onClose: () => void;
  activity: Activity | null;
  onViewFullDetails: (activityId: string) => void;
  onEdit?: (activity: Activity) => void;
}

export function CalendarActivitySheet({
  visible,
  onClose,
  activity,
  onViewFullDetails,
  onEdit,
}: CalendarActivitySheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('calendar');
  const { t: tActivities } = useTranslation('activities');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const { data: votes, isLoading: votesLoading } = useActivityVotes(activity?.id ?? '');
  const { data: members } = useTripMembers(activity?.trip_id ?? '');
  const { data: role } = useCurrentMemberRole(activity?.trip_id ?? '');
  const revealMystery = useRevealMysteryActivity();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [showVotes, setShowVotes] = useState(false);

  const isOrganizer = role === 'organizer';
  const isCreator = Boolean(currentUserId && activity?.created_by === currentUserId);
  const mysteryMasked = activity ? isMysteryMaskedForUser(activity, currentUserId) : false;
  const blindHidden = activity ? isBlindVotingHidden(activity) : false;
  const canRevealMystery = activity ? canRevealMysteryActivity(activity, currentUserId) : false;
  const revealDt = activity?.is_mystery ? getMysteryRevealDateTime(activity) : null;
  const revealLabel = revealDt ? `${dayjs.utc(revealDt.date).format('ddd, D MMM')} · ${revealDt.time}` : null;

  const canEdit =
    !mysteryMasked &&
    (isOrganizer ||
      (isCreator && (role === 'participant' || Boolean(activity?.is_mystery))));

  const { attendees, voterDetails } = useMemo(() => {
    if (!members) return { attendees: [], voterDetails: [] };
    const memberMap = new Map(members.map((m) => [m.user_id, m.user.name]));
    const voterIds = new Set((votes ?? []).map((v) => v.user_id));
    const skipUserIds = new Set(
      (votes ?? []).filter((v) => v.vote === 'skip').map((v) => v.user_id),
    );
    const attending = members
      .filter((m) => voterIds.has(m.user_id) && !skipUserIds.has(m.user_id))
      .map((m) => m.user.name);
    const details = (votes ?? []).map((v) => ({
      name: memberMap.get(v.user_id) ?? 'Unknown',
      vote: v.vote,
    }));
    return { attendees: attending, voterDetails: details };
  }, [votes, members]);

  const hasBlocker = votes?.some((v) => v.vote === 'group_blocker');
  const displayStatus = hasBlocker && !activity?.voting_open ? 'blocked' : activity?.status;
  const coAuthor =
    activity && isWinningActivity(activity, !!hasBlocker)
      ? resolveCoAuthor(activity.created_by, members ?? [], currentUserId)
      : null;

  if (!activity) return null;

  const timeLabel = formatActivityTime(activity.start_time, activity.end_time, t('allDay'));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <SwipeToDismiss
        onDismiss={onClose}
        className="bg-surface-elevated rounded-t-lg px-md pt-md max-h-[85%]"
        style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
      >
          {/* Handle bar */}
          <View className="items-center mb-md">
            <View className="w-[36px] h-[4px] rounded-full bg-border" />
          </View>

          <SheetScrollArea>
          <ScrollView showsVerticalScrollIndicator={false}>
          {/* Time and status */}
          <View className="flex-row items-center justify-between mb-sm">
            <View className="flex-row items-center gap-xs">
              <ThemedIcon name="time-outline" size={16} color={METADATA_ICON_COLORS.time.color} />
              <Text className="text-body text-text-secondary">{timeLabel}</Text>
            </View>
            {mysteryMasked ? (
              <View className="px-sm py-xs rounded-full bg-primary/10">
                <Text className="text-primary text-label font-medium">{tActivities('mystery.badge')}</Text>
              </View>
            ) : (
              <StatusIndicator status={displayStatus ?? activity.status} votingOpen={activity.voting_open} />
            )}
          </View>

          {mysteryMasked ? (
            <View className="gap-sm pb-md">
              <View className="flex-row items-center gap-sm">
                <View className="w-[40px] h-[40px] rounded-full bg-primary/15 items-center justify-center">
                  <ThemedIcon name="gift-outline" size={20} color={colors.primary} />
                </View>
                <View className="flex-1">
                  <Text className="text-heading-m text-text-primary">{tActivities('mystery.title')}</Text>
                  <Text className="text-body-small text-text-muted">
                    {revealLabel ? tActivities('mystery.revealsAt', { when: revealLabel }) : tActivities('mystery.revealsSoon')}
                  </Text>
                </View>
              </View>
              {activity.activity_date ? (
                <View className="flex-row items-center gap-xs">
                  <ThemedIcon name="calendar-outline" size={14} color={METADATA_ICON_COLORS.calendar.color} />
                  <Text className="text-body-small text-text-secondary">
                    {dayjs.utc(activity.activity_date).format('dddd, D MMMM YYYY')}
                  </Text>
                </View>
              ) : null}
              {activity.mystery_hint ? (
                <View className="bg-surface border border-border rounded-md p-md">
                  <Text className="text-body-small text-text-secondary italic">
                    &ldquo;{activity.mystery_hint}&rdquo;
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
          <>
          {/* Title */}
          <Text className="text-heading-m text-text-primary mb-xs">{activity.title}</Text>

          {canRevealMystery && (
            <View className="flex-row items-center justify-between bg-primary/10 rounded-md px-sm py-xs mb-sm gap-sm">
              <Text className="text-body-small text-primary font-medium flex-1">
                {revealLabel ? tActivities('mystery.organizerHiddenUntil', { when: revealLabel }) : tActivities('mystery.organizerHidden')}
              </Text>
              <Pressable
                onPress={() => revealMystery.mutate({ activityId: activity.id, tripId: activity.trip_id })}
                className="px-sm py-xs rounded-sm bg-primary"
                style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
              >
                <Text className="text-label font-semibold" style={{ color: isColorful ? colors.surface : '#FFFFFF' }}>
                  {tActivities('action.revealMystery')}
                </Text>
              </Pressable>
            </View>
          )}

          {/* Category */}
          {activity.category ? (
            <Text className="text-body-small text-text-secondary capitalize mb-sm">
              {activity.category}
            </Text>
          ) : null}

          {/* Date */}
          {activity.activity_date ? (
            <View className="flex-row items-center gap-xs mb-sm">
              <ThemedIcon name="calendar-outline" size={14} color={METADATA_ICON_COLORS.calendar.color} />
              <Text className="text-body-small text-text-secondary">
                {dayjs.utc(activity.activity_date).format('dddd, D MMMM YYYY')}
              </Text>
            </View>
          ) : null}

          {/* Description */}
          {activity.description ? (
            // selectable={false}: a selectable native Text competes with SheetScrollArea's scroll
            // gesture for the initial touch, making a scroll drag over the text fight the sheet's
            // own swipe-to-dismiss pan instead of scrolling (see VehicleCard's identical fix).
            <RichText className="text-body-small text-text-secondary mb-sm">
              {activity.description}
            </RichText>
          ) : null}

          {coAuthor ? (
            <View className="mb-sm">
              <CoAuthorBadge author={coAuthor} />
            </View>
          ) : null}

          {activity.link_preview && activity.external_url ? (
            <View className="mb-sm">
              <LinkPreviewCard preview={activity.link_preview} />
            </View>
          ) : null}

          {/* Attendees */}
          {attendees.length > 0 && (
            <View className="mb-md">
              <View className="flex-row items-center gap-xs mb-sm">
                <ThemedIcon name="people" size={16} color={colors.primary} />
                <Text className="text-primary text-body-small font-semibold">
                  {t('attendeeCount', { count: attendees.length })}
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-xs">
                {attendees.map((name, i) => (
                  <View key={i} className="bg-primary/10 rounded-full px-sm py-xs">
                    <Text className="text-primary text-body-small font-medium">{name}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Vote summary (collapsible) */}
          {!activity.is_mystery && (
          <View className="mb-md">
            {blindHidden ? (
              <View className="flex-row items-center gap-xs">
                <ThemedIcon name="eye-off-outline" size={16} color={colors.textSecondary} />
                <Text className="text-body-small text-text-secondary">{tActivities('blind.badge')}</Text>
              </View>
            ) : votesLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : votes && votes.length > 0 ? (
              <View>
                <Pressable
                  onPress={() => setShowVotes(!showVotes)}
                  className="flex-row items-center gap-xs"
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                >
                  <VoteSummary votes={votes} />
                  <Text className="text-body-small text-text-muted ml-xs">
                    {t('voteCount', { count: votes.length })}
                  </Text>
                  <ThemedIcon
                    name={showVotes ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color={METADATA_ICON_COLORS.chevron.color}
                  />
                </Pressable>
                {showVotes && (
                  <ScrollView className="mt-sm" style={{ maxHeight: 140 }} nestedScrollEnabled>
                    {voterDetails.map((v, i) => (
                      <View key={i} className="flex-row items-center gap-sm py-xs">
                        <VoteIcon vote={v.vote} />
                        <Text className="text-body-small text-text-primary">{v.name}</Text>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            ) : (
              <Text className="text-body-small text-text-muted">{t('noVotes')}</Text>
            )}
          </View>
          )}
          </>
          )}
          </ScrollView>
          </SheetScrollArea>

          {/* Action buttons */}
          {!mysteryMasked && (
          <View className="flex-row gap-sm">
            {onEdit && canEdit && (
              <Pressable
                onPress={() => onEdit(activity)}
                className="bg-primary/10 rounded-md py-md items-center justify-center px-md"
                style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
              >
                <ThemedIcon name="create-outline" size={20} color={colors.primary} />
              </Pressable>
            )}
            <Pressable
              onPress={() => onViewFullDetails(activity.id)}
              className="bg-primary rounded-md py-md items-center flex-1"
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
            >
              <Text className="text-white text-body font-semibold" style={isColorful ? { color: colors.surface } : undefined}>{t('viewFullDetails')}</Text>
            </Pressable>
          </View>
          )}
      </SwipeToDismiss>
    </Modal>
  );
}

const VOTE_ICONS: Record<VoteType, { name: IoniconsName; color: string }> = {
  must_do: { name: 'heart', color: colors.danger },
  like: { name: 'thumbs-up', color: colors.success },
  open: { name: 'remove-outline', color: colors.textSecondary },
  skip: { name: 'thumbs-down', color: colors.warning },
  group_blocker: { name: 'chatbubbles', color: colors.danger },
};

function VoteIcon({ vote }: { vote: VoteType }) {
  const config = VOTE_ICONS[vote];
  return <ThemedIcon name={config.name} size={14} color={config.color} />;
}
