import { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { HighlightFormat } from '@vacationist/types';
import { dayjs } from '@vacationist/utils';
import { useThemeColors, ThemedIcon } from '@vacationist/ui';
import type { VoteCardRenderData } from '../utils/voteCardData';

interface VoteSummaryCardProps {
  data: VoteCardRenderData;
  format: HighlightFormat;
  width: number;
}

export function VoteSummaryCard({ data, format, width }: VoteSummaryCardProps) {
  const { t } = useTranslation('sharing');
  const { t: tTrips } = useTranslation('trips');
  const { t: tActivities } = useTranslation('activities');
  const colors = useThemeColors();
  const height = format === 'square' ? width : Math.round(width * (16 / 9));

  const dateLabel =
    data.startDate && data.endDate
      ? `${dayjs.utc(data.startDate).format('D MMM')} - ${dayjs.utc(data.endDate).format('D MMM YYYY')}`
      : tTrips('dates.flexible');

  const s = useMemo(() => StyleSheet.create({
    card: {
      width,
      height,
      backgroundColor: colors.background,
      borderRadius: 16,
      padding: 20,
      justifyContent: 'space-between',
      overflow: 'hidden',
    },
    accentBar: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 4,
      backgroundColor: colors.primary,
    },
    eyebrow: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginTop: 4,
    },
    title: {
      fontSize: format === 'square' ? 22 : 26,
      fontWeight: '800',
      color: colors.textPrimary,
      lineHeight: format === 'square' ? 27 : 32,
      marginTop: 2,
    },
    meta: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
      marginTop: 2,
    },
    list: {
      flex: 1,
      justifyContent: 'center',
      gap: format === 'square' ? 6 : 8,
      marginVertical: 8,
    },
    row: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: format === 'square' ? 7 : 9,
      gap: 5,
    },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    rowTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
      flex: 1,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.primaryMuted,
      borderRadius: 10,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    pillText: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.primary,
    },
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    track: {
      flex: 1,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.border,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    progressLabel: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    moreText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: 2,
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center',
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    joinPill: {
      backgroundColor: colors.primaryMuted,
      borderRadius: 12,
      paddingHorizontal: 9,
      paddingVertical: 4,
      flexShrink: 1,
    },
    joinText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.primary,
    },
    branding: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginLeft: 'auto',
    },
    brandingDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    brandingText: {
      fontSize: 10,
      color: colors.textMuted,
      fontWeight: '500',
    },
  }), [colors, format, width, height]);

  return (
    <View style={s.card}>
      <View style={s.accentBar} />

      <View>
        <Text style={s.eyebrow}>{t('votes.header')}</Text>
        <Text style={s.title} numberOfLines={1}>
          {data.tripTitle}
        </Text>
        <Text style={s.meta} numberOfLines={1}>
          {dateLabel} · {t('votes.openCount', { count: data.totalOpenVotes })}
        </Text>
      </View>

      <View style={s.list}>
        {data.items.length === 0 ? (
          <Text style={s.emptyText}>{t('votes.empty')}</Text>
        ) : (
          <>
            {data.items.map((item) => {
              const pct = item.memberCount > 0 ? Math.min(100, Math.round((item.votedCount / item.memberCount) * 100)) : 0;
              const pillLabel = item.isBlindHidden
                ? t('votes.blindBadge')
                : item.topVoteLabel
                  ? tActivities(`voteType.${item.topVoteLabel}`)
                  : item.kind === 'accommodation'
                    ? t('votes.stayLabel')
                    : t('votes.activityLabel');
              return (
                <View key={`${item.kind}-${item.id}`} style={s.row}>
                  <View style={s.rowTop}>
                    <Text style={s.rowTitle} numberOfLines={1}>{item.title}</Text>
                    <View style={s.pill}>
                      {item.isBlindHidden && (
                        <ThemedIcon name="eye-off-outline" size={10} color={colors.primary} />
                      )}
                      <Text style={s.pillText}>{pillLabel}</Text>
                    </View>
                  </View>
                  <View style={s.progressRow}>
                    <View style={s.track}>
                      <View style={[s.fill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={s.progressLabel}>
                      {t('votes.progress', { count: item.votedCount, total: item.memberCount })}
                    </Text>
                  </View>
                </View>
              );
            })}
            {data.overflowCount > 0 && (
              <Text style={s.moreText}>{t('votes.more', { count: data.overflowCount })}</Text>
            )}
          </>
        )}
      </View>

      <View style={s.footer}>
        {data.joinBadgeText ? (
          <View style={s.joinPill}>
            <Text style={s.joinText} numberOfLines={1}>{data.joinBadgeText}</Text>
          </View>
        ) : null}
        <View style={s.branding}>
          <View style={s.brandingDot} />
          <Text style={s.brandingText}>{t('highlights.poweredBy')}</Text>
        </View>
      </View>
    </View>
  );
}
