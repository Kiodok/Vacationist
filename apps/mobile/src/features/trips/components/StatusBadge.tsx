import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TripStatus } from '@vacationist/types';
import { useResolvedTheme } from '@vacationist/ui';

const statusStyle: Record<TripStatus, { bg: string; text: string }> = {
  planning: { bg: 'bg-primary/10', text: 'text-primary' },
  active: { bg: 'bg-success/10', text: 'text-success' },
  completed: { bg: 'bg-border/50', text: 'text-text-muted' },
  archived: { bg: 'bg-border/20', text: 'text-text-muted' },
};

const colorfulStatusStyle: Record<TripStatus, { bg: string; text: string }> = {
  planning: { bg: 'bg-primary', text: 'text-surface-elevated font-semibold' },
  active: { bg: 'bg-success', text: 'text-surface-elevated font-semibold' },
  completed: { bg: 'bg-surface-elevated border border-border', text: 'text-text-secondary font-medium' },
  archived: { bg: 'bg-surface-elevated border border-border', text: 'text-text-muted font-medium' },
};

interface StatusBadgeProps {
  status: TripStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const { t } = useTranslation('trips');
  const theme = useResolvedTheme();
  const style = theme === 'colorful' ? colorfulStatusStyle[status] : statusStyle[status];
  const labelKey = `status.${status}` as const;

  return (
    <View className={`px-sm py-xs rounded-full ${style.bg}`}>
      <Text className={`text-label ${style.text}`}>{t(labelKey)}</Text>
    </View>
  );
}
