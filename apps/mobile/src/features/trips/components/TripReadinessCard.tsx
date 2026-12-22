import { useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ReadinessItemKey, TripReadinessResult } from '@vacationist/utils';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface TripReadinessCardProps {
  readiness: TripReadinessResult;
  isOrganizer: boolean;
  onNavigateTab: (tab: string) => void;
  onOpenEditTrip: () => void;
  onDismiss: () => void;
}

export function TripReadinessCard({
  readiness,
  isOrganizer,
  onNavigateTab,
  onOpenEditTrip,
  onDismiss,
}: TripReadinessCardProps) {
  const { t } = useTranslation('trips');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const [expanded, setExpanded] = useState(!readiness.isComplete);

  const labelFor = (key: ReadinessItemKey): string => {
    switch (key) {
      case 'set_dates': return t('overview.readiness.setDates');
      case 'invite_friends': return t('overview.readiness.inviteFriends');
      case 'choose_accommodation': return t('overview.readiness.chooseAccommodation');
      case 'add_activities': return t('overview.readiness.addActivities');
      case 'set_budget': return t('overview.readiness.setBudget');
    }
  };

  const canActOn = (key: ReadinessItemKey): boolean => {
    if (key === 'set_dates' || key === 'set_budget') return isOrganizer;
    return true;
  };

  const handleItemPress = (key: ReadinessItemKey) => {
    switch (key) {
      case 'set_dates':
      case 'set_budget':
        if (isOrganizer) onOpenEditTrip();
        break;
      case 'invite_friends':
        onNavigateTab('Settings');
        break;
      case 'choose_accommodation':
        onNavigateTab('Base');
        break;
      case 'add_activities':
        onNavigateTab('Activities');
        break;
    }
  };

  const barColor = readiness.isComplete ? colors.success : colors.primary;

  return (
    <View
      className="bg-surface border border-border rounded-md p-md gap-sm"
      style={isColorful && Platform.OS === 'web' ? { boxShadow: '0 1px 4px rgba(0,0,0,0.12)' } : undefined}
    >
      {/* Header */}
      <View className="flex-row items-center justify-between gap-sm">
        <Pressable
          onPress={() => setExpanded((prev) => !prev)}
          className="flex-1 flex-row items-center gap-xs"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <ThemedIcon
            name={readiness.isComplete ? 'checkmark-circle' : 'checkbox-outline'}
            size={18}
            color={readiness.isComplete ? colors.success : colors.primary}
          />
          <Text className="text-body font-semibold text-text-primary flex-shrink" numberOfLines={1}>
            {t('overview.readiness.title')}
          </Text>
          <Text className="text-body-small text-text-secondary">
            {t('overview.readiness.progress', { done: readiness.completedCount, total: readiness.totalCount })}
          </Text>
          {!readiness.isComplete && (
            <ThemedIcon
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.textMuted}
            />
          )}
        </Pressable>

        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityLabel={t('overview.readiness.dismiss')}
          className="p-xs"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <ThemedIcon name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {/* Progress bar */}
      <View className="h-[6px] rounded-full bg-border overflow-hidden">
        <View
          style={{
            width: `${readiness.percent}%`,
            height: '100%',
            backgroundColor: barColor,
          }}
        />
      </View>

      {readiness.isComplete ? (
        <Text className="text-body-small text-success font-medium">
          {t('overview.readiness.allSet')}
        </Text>
      ) : expanded ? (
        <View className="gap-xs pt-xs">
          {readiness.items.map((item) => {
            const actionable = !item.completed && canActOn(item.key);
            const rowContent = (
              <View className="flex-row items-center gap-sm py-xs">
                <ThemedIcon
                  name={item.completed ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18}
                  color={item.completed ? colors.success : actionable ? colors.primary : colors.textMuted}
                />
                <Text
                  className={`flex-1 text-body-small ${
                    item.completed
                      ? 'text-text-muted line-through'
                      : actionable
                        ? 'text-text-primary font-medium'
                        : 'text-text-muted'
                  }`}
                >
                  {labelFor(item.key)}
                </Text>
                {!item.completed && !actionable && (
                  <Text className="text-label text-text-muted">
                    {t('overview.readiness.organizerOnly')}
                  </Text>
                )}
                {actionable && (
                  <ThemedIcon name="chevron-forward" size={14} color={colors.textMuted} />
                )}
              </View>
            );

            if (!actionable) {
              return <View key={item.key}>{rowContent}</View>;
            }

            return (
              <Pressable
                key={item.key}
                onPress={() => handleItemPress(item.key)}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                {rowContent}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
