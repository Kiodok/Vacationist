import { Pressable, View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { dayjs, formatDateRange, countryCodeToFlag } from '@vacationist/utils';
import type { Trip, TripStatus } from '@vacationist/types';
import { colors, RichText, ThemedIcon } from '@vacationist/ui';
import { StatusBadge } from './StatusBadge';

interface TripCardProps {
  trip: Trip & { member_count: number };
  onPress: () => void;
}

export function getEffectiveStatus(trip: Trip): TripStatus {
  if (trip.status === 'archived' || trip.status === 'completed') return trip.status;
  if (!trip.start_date || !trip.end_date) return trip.status;
  const today = dayjs().format('YYYY-MM-DD');
  if (trip.end_date < today) return 'completed';
  if (trip.start_date <= today) return 'active';
  return trip.status;
}

export function TripCard({ trip, onPress }: TripCardProps) {
  const { t } = useTranslation('trips');
  return (
    <Pressable
      onPress={onPress}
      className="bg-surface border border-border rounded-md p-md active:opacity-80"
    >
      <View className="flex-row items-center justify-between mb-sm">
        <Text className="text-heading-m text-text-primary flex-1 mr-sm" numberOfLines={1}>
          {trip.title}
        </Text>
        <StatusBadge status={getEffectiveStatus(trip)} />
      </View>

      {trip.description ? (
        <RichText className="text-body-small text-text-secondary mb-sm" numberOfLines={2} linksInteractive={false}>
          {trip.description}
        </RichText>
      ) : null}

      {trip.destination_name ? (
        <View className="flex-row items-center gap-xs mb-sm">
          {trip.destination_country_code ? (
            <Text className="text-body-small">{countryCodeToFlag(trip.destination_country_code)}</Text>
          ) : (
            <ThemedIcon name="location-outline" size={14} color={colors.primary} />
          )}
          <Text className="text-body-small text-text-secondary flex-1" numberOfLines={1}>
            {trip.destination_name}
          </Text>
        </View>
      ) : null}

      <View className="flex-row items-center gap-lg">
        <View className="flex-row items-center gap-xs">
          <ThemedIcon name="calendar-outline" size={14} color={colors.info} />
          <Text className="text-body-small text-text-secondary">
            {formatDateRange(trip.start_date, trip.end_date, t('dates.flexible'))}
          </Text>
        </View>

        <View className="flex-row items-center gap-xs">
          <ThemedIcon name="people-outline" size={14} color={colors.primary} />
          <Text className="text-body-small text-text-secondary">
            {trip.member_count}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
