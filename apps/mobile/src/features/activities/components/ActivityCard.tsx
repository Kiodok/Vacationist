import { View, Text, Pressable, TouchableOpacity, Linking, Animated, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { dayjs, formatCurrency, type CoAuthorInfo } from '@vacationist/utils';
import type { Activity, ActivityVote } from '@vacationist/types';
import { VoteChip, VoteSummary } from './VoteChip';
import { StatusIndicator } from './StatusIndicator';
import { CoAuthorBadge } from '../../../components/CoAuthorBadge';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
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
}

export function ActivityCard({ activity, votes, currentUserId, onPress, onVotePress, detail, displayStatus, highlight, coAuthor }: ActivityCardProps) {
  const { t } = useTranslation('activities');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const myVote = votes.find((v) => v.user_id === currentUserId);
  const votingClosed = !activity.voting_open;
  const borderColor = getVoteBorderColor(votes, isColorful);

  const { animatedBorderColor } = useHighlightAnimation(highlight, borderColor);
  const categoryIcon = activity.category ? CATEGORY_ICON_COLORS[activity.category] : null;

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
      <View className="mt-xs gap-xs">
        <View className="flex-row items-center gap-sm">
          {votes.length > 0 && <VoteSummary votes={votes} myVote={myVote?.vote ?? null} />}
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
        {votes.length > 0 && (
          <Pressable
            onPress={onVotePress}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Text className="text-primary text-body-small font-medium">
              {t('vote.showCount', { count: votes.length })}
            </Text>
          </Pressable>
        )}
      </View>
      </Pressable>
      {detail}
    </Animated.View>
  );
}



