import { View, Text, Pressable, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatCurrency, type PostTripDebriefResult } from '@vacationist/utils';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface PostTripDebriefCardProps {
  debrief: PostTripDebriefResult;
  onShareHighlights: () => void;
  onOpenExpenses: () => void;
  onSparkNextTrip: () => void;
  onDismiss: () => void;
}

export function PostTripDebriefCard({
  debrief,
  onShareHighlights,
  onOpenExpenses,
  onSparkNextTrip,
  onDismiss,
}: PostTripDebriefCardProps) {
  const { t, i18n } = useTranslation('trips');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const buttonTextColor = isColorful ? colors.surface : '#FFFFFF';
  const locale = i18n.language?.startsWith('de') ? 'de-DE' : 'en-US';

  return (
    <View
      className="bg-surface border border-border rounded-md p-md gap-md"
      style={isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : undefined}
    >
      {/* Header */}
      <View className="flex-row items-start justify-between gap-sm">
        <View className="flex-1 gap-xs">
          <View className="flex-row items-center gap-xs">
            <ThemedIcon name="sparkles" size={18} color={colors.primary} />
            <Text className="text-heading-m text-text-primary">{t('debrief.title')}</Text>
          </View>
          <Text className="text-body-small text-text-secondary">{t('debrief.subtitle')}</Text>
        </View>
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel={t('debrief.dismiss')}
          className="p-xs"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <ThemedIcon name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {/* Section 1: Celebrate Highlights */}
      <View className="gap-sm">
        <View className="flex-row flex-wrap gap-sm">
          {debrief.durationDays != null && (
            <View className="bg-background border border-border rounded-sm px-sm py-xs flex-row items-baseline gap-xs">
              <Text className="text-body font-bold text-text-primary">{debrief.durationDays}</Text>
              <Text className="text-label text-text-secondary">{t('overview.days')}</Text>
            </View>
          )}
          <View className="bg-background border border-border rounded-sm px-sm py-xs flex-row items-baseline gap-xs">
            <Text className="text-body font-bold text-text-primary">{debrief.memberCount}</Text>
            <Text className="text-label text-text-secondary">{t('overview.members')}</Text>
          </View>
          <View className="bg-background border border-border rounded-sm px-sm py-xs flex-row items-baseline gap-xs">
            <Text className="text-body font-bold text-text-primary">{debrief.completedActivityCount}</Text>
            <Text className="text-label text-text-secondary">{t('debrief.activitiesDone')}</Text>
          </View>
        </View>

        {(debrief.topActivityTitle || debrief.bookedAccommodationTitle) && (
          <View className="bg-primary/10 rounded-sm px-sm py-sm gap-xs">
            {debrief.topActivityTitle && (
              <View className="flex-row items-center gap-xs">
                <ThemedIcon name="trophy-outline" size={14} color={colors.primary} />
                <Text className="text-body-small text-text-primary flex-1" numberOfLines={1}>
                  <Text className="font-semibold">{t('debrief.topHighlight')}: </Text>
                  {debrief.topActivityTitle}
                </Text>
              </View>
            )}
            {debrief.bookedAccommodationTitle && (
              <View className="flex-row items-center gap-xs">
                <ThemedIcon name="bed-outline" size={14} color={colors.primary} />
                <Text className="text-body-small text-text-primary flex-1" numberOfLines={1}>
                  <Text className="font-semibold">{t('debrief.stayedAt')}: </Text>
                  {debrief.bookedAccommodationTitle}
                </Text>
              </View>
            )}
          </View>
        )}

        <Pressable
          onPress={onShareHighlights}
          className="flex-row items-center justify-center gap-xs py-sm rounded-sm bg-background border border-border"
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
        >
          <ThemedIcon name="image-outline" size={16} color={colors.primary} />
          <Text className="text-body-small font-semibold text-primary">
            {t('debrief.shareRecap')}
          </Text>
        </Pressable>
      </View>

      {/* Section 2: Settle Up Check-in */}
      <Pressable
        onPress={onOpenExpenses}
        className="flex-row items-center justify-between gap-sm bg-background border border-border rounded-sm px-sm py-sm"
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <View className="flex-row items-center gap-xs flex-1">
          <ThemedIcon
            name={debrief.isSettled ? 'checkmark-circle' : 'wallet-outline'}
            size={18}
            color={debrief.isSettled ? colors.success : colors.warning}
          />
          <View className="flex-1">
            <Text
              className={`text-body-small font-semibold ${debrief.isSettled ? 'text-success' : 'text-text-primary'}`}
            >
              {debrief.isSettled
                ? t('debrief.allSettled')
                : t('debrief.settlementsLeft', { count: debrief.settlementsRemainingCount })}
            </Text>
            {!debrief.isSettled && debrief.currentUserNetBalance !== 0 && (
              <Text className="text-label text-text-secondary">
                {debrief.currentUserNetBalance > 0
                  ? t('debrief.youAreOwed', { amount: formatCurrency(debrief.currentUserNetBalance, debrief.currency, locale) })
                  : t('debrief.youOwe', { amount: formatCurrency(Math.abs(debrief.currentUserNetBalance), debrief.currency, locale) })}
              </Text>
            )}
          </View>
        </View>
        {!debrief.isSettled && (
          <Text className="text-body-small font-semibold text-primary">
            {t('debrief.settleCta')}
          </Text>
        )}
      </Pressable>

      {/* Section 3: Next-Trip Spark */}
      <Pressable
        onPress={onSparkNextTrip}
        className="flex-row items-center justify-center gap-xs py-sm rounded-md bg-primary"
        style={({ pressed }) => ({ minHeight: 44, opacity: pressed ? 0.85 : 1 })}
      >
        <ThemedIcon name="airplane-outline" size={16} color={buttonTextColor} />
        <Text className="text-body font-semibold" style={{ color: buttonTextColor }}>
          {t('debrief.sparkNextTrip')}
        </Text>
      </Pressable>
    </View>
  );
}
