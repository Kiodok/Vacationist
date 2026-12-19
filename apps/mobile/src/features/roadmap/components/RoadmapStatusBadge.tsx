import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeColors, useResolvedTheme } from '@vacationist/ui';
import type { RoadmapStatus } from '@vacationist/types';

interface RoadmapStatusBadgeProps {
  status: RoadmapStatus;
}

export function RoadmapStatusBadge({ status }: RoadmapStatusBadgeProps) {
  const { t } = useTranslation('roadmap');
  const tc = useThemeColors();
  const isColorful = useResolvedTheme() === 'colorful';

  const palette = {
    idea: {
      bg: tc.surface,
      border: tc.border,
      text: tc.textSecondary,
    },
    planned: {
      bg: isColorful ? tc.surface : tc.background,
      border: tc.primary,
      text: tc.primary,
    },
    in_progress: {
      bg: isColorful ? tc.surface : tc.background,
      border: tc.warning,
      text: isColorful ? tc.textPrimary : tc.warning,
    },
    shipped: {
      bg: isColorful ? tc.surface : tc.background,
      border: isColorful ? '#00A864' : tc.success,
      text: isColorful ? '#00A864' : tc.success,
    },
  }[status];

  return (
    <View
      className="px-sm py-[3px] rounded-full self-start"
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        borderWidth: isColorful ? 1.5 : 1,
      }}
    >
      <Text className="text-caption font-semibold" style={{ color: palette.text }}>
        {t(`status.${status}`)}
      </Text>
    </View>
  );
}
