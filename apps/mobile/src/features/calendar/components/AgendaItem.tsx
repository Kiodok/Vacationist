import { useState, useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Activity } from '@vacationist/types';
import { formatActivityTime, isActivityHappeningNow, isMysteryMaskedForUser, getMysteryRevealDateTime, dayjs } from '@vacationist/utils';
import { StatusIndicator } from '../../activities/components/StatusIndicator';
import { colors, METADATA_ICON_COLORS, CATEGORY_ICON_COLORS , ThemedIcon } from '@vacationist/ui';

interface AgendaItemProps {
  activity: Activity;
  onPress: (activity: Activity) => void;
  attendees?: string[];
  isOrganizer?: boolean;
  currentUserId?: string;
}

export function AgendaItem({ activity, onPress, attendees, currentUserId }: AgendaItemProps) {
  const { t } = useTranslation('calendar');
  const { t: tActivities } = useTranslation('activities');
  const timeLabel = formatActivityTime(activity.start_time, activity.end_time, t('allDay'));
  const [showAttendees, setShowAttendees] = useState(false);
  const categoryIcon = activity.category ? CATEGORY_ICON_COLORS[activity.category] : null;
  const [, setTick] = useState(0);
  // Times float: compared with the device's own clock (see utils/activityStatus.ts).
  const ongoing = isActivityHappeningNow(activity);
  const mysteryMasked = isMysteryMaskedForUser(activity, currentUserId);
  const revealDt = mysteryMasked ? getMysteryRevealDateTime(activity) : null;
  const revealLabel = revealDt ? `${dayjs.utc(revealDt.date).format('D MMM')} · ${revealDt.time}` : null;

  // Re-evaluate ongoing/reveal status every minute so changes appear without a manual refresh.
  useEffect(() => {
    if (!activity.activity_date && !activity.mystery_reveal_date) return;
    const id = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [activity.activity_date, activity.start_time, activity.mystery_reveal_date, activity.mystery_reveal_time]);

  if (mysteryMasked) {
    return (
      <View
        className="bg-surface rounded-md overflow-hidden"
        style={{ borderWidth: ongoing ? 2 : 1, borderColor: colors.primary }}
      >
        <Pressable
          onPress={() => onPress(activity)}
          className="p-md flex-row items-center gap-md"
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
        >
          <View className="bg-surface-elevated rounded-sm px-sm py-xs min-w-[64px] items-center">
            <ThemedIcon name="time-outline" size={12} color={METADATA_ICON_COLORS.time.color} />
            <Text className="text-body-small text-text-secondary font-medium mt-xs">
              {timeLabel}
            </Text>
          </View>

          <View className="flex-1 gap-xs">
            <View className="flex-row items-center gap-xs">
              <ThemedIcon name="gift-outline" size={14} color={colors.primary} />
              <Text className="text-body text-text-primary font-semibold flex-1" numberOfLines={1}>
                {tActivities('mystery.title')}
              </Text>
            </View>
            <Text className="text-body-small text-text-muted" numberOfLines={1}>
              {activity.mystery_hint ?? (revealLabel ? tActivities('mystery.revealsAt', { when: revealLabel }) : tActivities('mystery.revealsSoon'))}
            </Text>
          </View>

          <View className="px-sm py-xs rounded-full bg-primary/10">
            <Text className="text-primary text-label font-medium">{tActivities('mystery.badge')}</Text>
          </View>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      className="bg-surface rounded-md overflow-hidden"
      style={{ borderWidth: ongoing ? 2 : 1, borderColor: ongoing ? colors.primary : colors.border }}
    >
      <Pressable
        onPress={() => onPress(activity)}
        className="p-md flex-row items-center gap-md"
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        <View className="bg-surface-elevated rounded-sm px-sm py-xs min-w-[64px] items-center">
          <ThemedIcon name="time-outline" size={12} color={METADATA_ICON_COLORS.time.color} />
          <Text className="text-body-small text-text-secondary font-medium mt-xs">
            {timeLabel}
          </Text>
        </View>

        <View className="flex-1 gap-xs">
          <Text className="text-body text-text-primary font-semibold" numberOfLines={1}>
            {activity.title}
          </Text>
          {activity.category && (
            <View className="flex-row items-center gap-xs">
              {categoryIcon ? <ThemedIcon name={categoryIcon.icon} size={12} color={categoryIcon.color} /> : null}
              <Text className="text-body-small text-text-secondary capitalize" numberOfLines={1}>
                {activity.category}
              </Text>
            </View>
          )}
        </View>

        <StatusIndicator status={activity.status} votingOpen={activity.voting_open} />
      </Pressable>

      {attendees && attendees.length > 0 && (
        <View className="border-t border-border px-md">
          <Pressable
            onPress={() => setShowAttendees(!showAttendees)}
            className="flex-row items-center gap-xs py-sm"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <ThemedIcon name="people" size={14} color={colors.primary} />
            <Text className="text-primary text-body-small font-medium">
              {t('attendeeCount', { count: attendees.length })}
            </Text>
            <ThemedIcon
              name={showAttendees ? 'chevron-up' : 'chevron-down'}
              size={12}
              color={colors.primary}
            />
          </Pressable>
          {showAttendees && (
            <View className="flex-row flex-wrap gap-xs pb-sm">
              {attendees.map((name, i) => (
                <View key={i} className="bg-primary/10 rounded-full px-sm py-xs">
                  <Text className="text-primary text-body-small">{name}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
