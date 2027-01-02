import { useState } from 'react';
import { View, Text, Pressable, TouchableOpacity, Linking, Animated, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { dayjs, formatCurrency, isBlindVotingHidden, isMysteryMaskedForUser, isMysteryRevealed, getMysteryRevealDateTime, type CoAuthorInfo } from '@vacationist/utils';
import type { Activity, ActivityVote } from '@vacationist/types';
import { VoteChip, VoteSummary } from './VoteChip';
import { StatusIndicator } from './StatusIndicator';
import { CoAuthorBadge } from '../../../components/CoAuthorBadge';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { VotingDeadlineBadge } from '../../../components/VotingDeadlineBadge';
import { colors, CATEGORY_ICON_COLORS, METADATA_ICON_COLORS, RichText, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { useHighlightAnimation } from '../../../hooks/useHighlightAnimation';
import { getVoteBorderColor } from '../../../utils/voteUtils';

interface ActivityCardProps {
  activity: Activity;
  votes: ActivityVote[];
  currentUserId: string | undefined;
  onPress: () => void;
  onVotePress: () => void;
  detail?: React.ReactNode;
  displayStatus?: string;
  highlight?: boolean;
  coAuthor?: CoAuthorInfo | null;
  blindVoteCount?: number;
  memberCount?: number;
  isOrganizer?: boolean;
  onDelete?: () => void;
}

export function ActivityCard({
  activity,
  votes,
  currentUserId,
  onPress,
  onVotePress,
  detail,
  displayStatus,
  highlight,
  coAuthor,
  blindVoteCount,
  memberCount,
  isOrganizer = false,
  onDelete,
}: ActivityCardProps) {
  const { t } = useTranslation('activities');
  const { t: tCommon } = useTranslation('common');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [confirmingMysteryDelete, setConfirmingMysteryDelete] = useState(false);
  const myVote = votes.find((v) => v.user_id === currentUserId);
  const votingClosed = !activity.voting_open;
  const blindHidden = isBlindVotingHidden(activity);
  const mysteryMasked = isMysteryMaskedForUser(activity, currentUserId);
  const mysteryRevealed = activity.is_mystery && isMysteryRevealed(activity);
  const revealDt = activity.is_mystery ? getMysteryRevealDateTime(activity) : null;
  const revealLabel = revealDt
    ? `${dayjs.utc(revealDt.date).format('ddd, D MMM')} · ${revealDt.time}`
    : null;
  const borderColor = mysteryMasked
    ? colors.primary
    : blindHidden
      ? colors.border
      : getVoteBorderColor(votes, isColorful);

  const { animatedBorderColor } = useHighlightAnimation(highlight, borderColor);
  const categoryIcon = activity.category ? CATEGORY_ICON_COLORS[activity.category] : null;

  if (mysteryMasked) {
    return (
      <Animated.View
        className="bg-surface rounded-md"
        style={{
          borderWidth: isColorful ? 2 : 1,
          borderColor: animatedBorderColor,
          ...(Platform.OS === 'web' ? { borderStyle: 'solid' as const, backgroundColor: colors.surface, borderRadius: 12 } : {}),
          ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
        }}
      >
        <View className="p-md gap-sm">
          <View className="flex-row items-start justify-between gap-sm">
            <View className="flex-row items-center gap-sm flex-1">
              <View className="w-[36px] h-[36px] rounded-full bg-primary/15 items-center justify-center">
                <ThemedIcon name="gift-outline" size={18} color={colors.primary} />
              </View>
              <View className="flex-1">
                <Text className="text-body text-text-primary font-semibold">
                  {t('mystery.title')}
                </Text>
                <Text className="text-body-small text-text-muted">
                  {revealLabel ? t('mystery.revealsAt', { when: revealLabel }) : t('mystery.revealsSoon')}
                </Text>
              </View>
            </View>
            <View className="flex-row items-center gap-xs">
              <View className="px-sm py-xs rounded-full bg-primary/10">
                <Text className="text-primary text-label font-medium">{t('mystery.badge')}</Text>
              </View>
              {isOrganizer && onDelete && (
                <Pressable
                  onPress={() => setConfirmingMysteryDelete((v) => !v)}
                  hitSlop={8}
                  className="p-xs"
                >
                  <ThemedIcon name="trash-outline" size={16} color={colors.danger} />
                </Pressable>
              )}
            </View>
          </View>

          {confirmingMysteryDelete && onDelete && (
            <View className="flex-row items-center justify-end gap-sm pt-xs border-t border-border">
              <Text className="text-text-secondary text-body-small flex-1">{t('confirm.delete')}</Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setConfirmingMysteryDelete(false)}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 }}
              >
                <Text className="text-text-secondary text-body-small">{tCommon('button.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => { setConfirmingMysteryDelete(false); onDelete(); }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: 'rgba(255, 92, 92, 0.2)' }}
              >
                <Text className="text-danger text-body-small font-semibold">{tCommon('button.yes')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {activity.mystery_hint ? (
            <View className="bg-background/60 border border-border rounded-sm px-sm py-xs">
              <Text className="text-body-small text-text-secondary italic">
                &ldquo;{activity.mystery_hint}&rdquo;
              </Text>
            </View>
          ) : null}

          <View className="flex-row flex-wrap items-center gap-sm">
            {activity.activity_date ? (
              <View className="flex-row items-center gap-xs">
                <ThemedIcon name="calendar-outline" size={14} color={METADATA_ICON_COLORS.calendar.color} />
                <Text className="text-body-small text-text-secondary">
                  {dayjs.utc(activity.activity_date).format('ddd, D MMM')}
                </Text>
              </View>
            ) : null}
            {activity.start_time ? (
              <View className="flex-row items-center gap-xs">
                <ThemedIcon name="time-outline" size={14} color={METADATA_ICON_COLORS.time.color} />
                <Text className="text-body-small text-text-secondary">
                  {activity.start_time.slice(0, 5)}
                  {activity.end_time ? ` – ${activity.end_time.slice(0, 5)}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      className={`bg-surface ${detail ? 'rounded-t-md' : 'rounded-md'}`}
      style={{
        borderWidth: isColorful ? 2 : 1,
        borderColor: animatedBorderColor,
        ...(Platform.OS === 'web' ? { borderStyle: 'solid' as const, backgroundColor: colors.surface, ...(detail ? { borderTopLeftRadius: 12, borderTopRightRadius: 12 } : { borderRadius: 12 }) } : {}),
        ...(isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : {}),
      }}
    >
      <Pressable
        onPress={onPress}
        className="p-md gap-sm"
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
      <View className="flex-row items-start justify-between">
        <View className="flex-1 gap-xs">
          <Text className="text-body text-text-primary font-semibold" numberOfLines={2}>
            {activity.title}
          </Text>
          {activity.category ? (
            <View className="flex-row items-center gap-xs">
              {categoryIcon ? <ThemedIcon name={categoryIcon.icon} size={12} color={categoryIcon.color} /> : null}
              <Text className="text-body-small text-text-secondary">
                {t(`category.${activity.category}`, { defaultValue: activity.category })}
              </Text>
            </View>
          ) : null}
        </View>
        <StatusIndicator status={displayStatus ?? activity.status} votingOpen={activity.voting_open} />
      </View>

      {activity.is_mystery && (
        <View className="flex-row items-center gap-xs self-start px-sm py-xs rounded-full bg-primary/10">
          <ThemedIcon name={mysteryRevealed ? 'sparkles' : 'eye-off-outline'} size={12} color={colors.primary} />
          <Text className="text-primary text-label font-medium">
            {mysteryRevealed
              ? t('mystery.revealedBadge')
              : revealLabel
                ? t('mystery.organizerHiddenUntil', { when: revealLabel })
                : t('mystery.organizerHidden')}
          </Text>
        </View>
      )}

      {activity.description ? (
        <RichText className="text-body-small text-text-secondary" numberOfLines={2} linksInteractive={false}>
          {activity.description}
        </RichText>
      ) : null}

      {activity.link_preview && activity.external_url && !detail ? (
        <LinkPreviewCard preview={activity.link_preview} compact />
      ) : null}

      {coAuthor ? <CoAuthorBadge author={coAuthor} /> : null}

      <View className="flex-row flex-wrap items-center gap-sm">
        {activity.activity_date ? (
          <View className="flex-row items-center gap-xs">
            <ThemedIcon name="calendar-outline" size={14} color={METADATA_ICON_COLORS.calendar.color} />
            <Text className="text-body-small text-text-secondary">
              {/* .utc(), not a bare dayjs(activity_date) parse — activity_date is a date-only
                  'YYYY-MM-DD' string, which parses as UTC midnight; formatting without .utc()
                  converts to the device's local timezone first, rolling the displayed date back
                  a day on any device behind UTC (task 12). */}
              {dayjs.utc(activity.activity_date).format('ddd, D MMM')}
            </Text>
          </View>
        ) : null}
        {activity.start_time ? (
          <View className="flex-row items-center gap-xs">
            <ThemedIcon name="time-outline" size={14} color={METADATA_ICON_COLORS.time.color} />
            <Text className="text-body-small text-text-secondary">
              {activity.start_time.slice(0, 5)}
              {activity.end_time ? ` – ${activity.end_time.slice(0, 5)}` : ''}
            </Text>
          </View>
        ) : null}
        {activity.cost_estimate != null && (
          <View className="flex-row items-center gap-xs">
            <ThemedIcon name="wallet-outline" size={14} color={METADATA_ICON_COLORS.cost.color} />
            <Text className="text-body-small text-text-secondary">
              {formatCurrency(Number(activity.cost_estimate), activity.currency)}
            </Text>
          </View>
        )}
        {activity.reservation_required && (
          <View className="flex-row items-center gap-xs">
            <ThemedIcon name="ticket-outline" size={14} color={colors.warning} />
            <Text className="text-body-small" style={{ color: colors.warning }}>
              {t('field.reservationRequired')}
            </Text>
          </View>
        )}
        {activity.maps_url && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => activity.maps_url?.startsWith('https://') && Linking.openURL(activity.maps_url)}
            className="flex-row items-center gap-xs"
          >
            <ThemedIcon name="location-outline" size={14} color={METADATA_ICON_COLORS.location.color} />
            <Text className="text-primary text-body-small underline" numberOfLines={1}>
              {t('field.mapsUrl')}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Vote section */}
      {!activity.is_mystery && (
      <View className="mt-xs gap-xs">
        <View className="flex-row flex-wrap items-center gap-sm">
          {blindHidden ? (
            <View className="flex-row items-center gap-xs px-sm py-xs rounded-full bg-surface-elevated border border-border">
              <ThemedIcon name="eye-off-outline" size={13} color={colors.textSecondary} />
              <Text className="text-text-secondary text-label font-medium">
                {memberCount != null
                  ? t('blind.badgeProgress', { count: blindVoteCount ?? votes.length, total: memberCount })
                  : t('blind.badge')}
              </Text>
            </View>
          ) : (
            votes.length > 0 && <VoteSummary votes={votes} myVote={myVote?.vote ?? null} />
          )}
          {votingClosed ? null : myVote ? (
            <VoteChip vote={myVote.vote} size="sm" onPress={onVotePress} />
          ) : (
            <Pressable
              onPress={onVotePress}
              className="flex-row items-center gap-xs px-md py-sm rounded-full bg-primary/10"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <ThemedIcon name="hand-left-outline" size={14} color={colors.primary} />
              <Text className="text-primary text-body-small font-medium">{t('vote.button')}</Text>
            </Pressable>
          )}
        </View>
        <VotingDeadlineBadge votingClosesAt={activity.voting_closes_at} votingOpen={activity.voting_open} />
        {blindHidden ? (
          <Pressable
            onPress={onVotePress}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="text-primary text-body-small font-medium">
              {myVote ? t('blind.viewStatusVoted') : t('blind.viewStatus')}
            </Text>
          </Pressable>
        ) : votes.length > 0 ? (
          <Pressable
            onPress={onVotePress}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="text-primary text-body-small font-medium">
              {t('vote.showCount', { count: votes.length })}
            </Text>
          </Pressable>
        ) : null}
      </View>
      )}
      </Pressable>
      {detail}
    </Animated.View>
  );
}



