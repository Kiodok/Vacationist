import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatVotingDeadline } from '@vacationist/utils';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';

interface VotingDeadlineBadgeProps {
  votingClosesAt: string | null | undefined;
  votingOpen: boolean;
}

export function VotingDeadlineBadge({
  votingClosesAt,
  votingOpen,
}: Readonly<VotingDeadlineBadgeProps>) {
  const { i18n } = useTranslation();
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';

  if (!votingOpen || !votingClosesAt) return null;

  const { label, isUrgent, isPassed } = formatVotingDeadline(
    votingClosesAt,
    i18n.language ?? 'en',
  );

  const tintColor = isPassed
    ? colors.danger
    : isUrgent
      ? colors.warning
      : colors.textSecondary;
  const borderColor = isPassed
    ? colors.danger
    : isUrgent
      ? colors.warning
      : colors.border;

  return (
    <View
      className="flex-row items-center gap-[4px] self-start px-sm py-[3px] rounded-full bg-surface-elevated"
      style={{
        borderWidth: isColorful && (isUrgent || isPassed) ? 2 : 1,
        borderColor,
      }}
    >
      <ThemedIcon name="hourglass-outline" size={12} color={tintColor} />
      <Text className="text-label font-medium" style={{ color: tintColor }}>
        {label}
      </Text>
    </View>
  );
}
