import { View, Text, Pressable, TouchableOpacity, Linking, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { dayjs, formatCurrency, isBlindVotingHidden, type CoAuthorInfo } from '@vacationist/utils';
import type { Accommodation, AccommodationVote } from '@vacationist/types';
import { VoteChip, VoteSummary } from '../../activities/components/VoteChip';
import { CoAuthorBadge } from '../../../components/CoAuthorBadge';
import { LinkPreviewCard } from '../../../components/LinkPreviewCard';
import { VotingDeadlineBadge } from '../../../components/VotingDeadlineBadge';
import { colors, METADATA_ICON_COLORS, RichText, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { getVoteBorderColor } from '../../../utils/voteUtils';

interface AccommodationCardProps {
  accommodation: Accommodation;
  votes: AccommodationVote[];
  currentUserId: string | undefined;
  onPress: () => void;
  onVotePress: () => void;
  detail?: React.ReactNode;
  coAuthor?: CoAuthorInfo | null;
  blindVoteCount?: number;
  memberCount?: number;
}

export function AccommodationCard({ accommodation, votes, currentUserId, onPress, onVotePress, detail, coAuthor, blindVoteCount, memberCount }: AccommodationCardProps) {
  const { t, i18n } = useTranslation('accommodations');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const dateFormat = i18n.language?.startsWith('de') ? 'DD.MM.YYYY' : 'DD/MM/YYYY';
  const formatDate = (d: string) => dayjs(d).format(dateFormat);
  const myVote = votes.find((v) => v.user_id === currentUserId);
  const votingClosed = !accommodation.voting_open;
  const blindHidden = isBlindVotingHidden(accommodation);
  const borderColor = blindHidden ? colors.border : getVoteBorderColor(votes, isColorful);

  return (
    <View
      className={`bg-surface ${detail ? 'rounded-t-md' : 'rounded-md'}`}
      style={{
        borderWidth: isColorful ? 2 : 1,
        borderColor,
        ...(Platform.OS === 'web' ? { borderStyle: 'solid' as const } : {}),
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
            <View className="flex-row items-center gap-xs">
              <Text className="text-body text-text-primary font-semibold flex-1" numberOfLines={1}>
                {accommodation.title}
              </Text>
              {accommodation.is_business && (
                <View
                  className="w-[22px] h-[22px] rounded-full bg-primary/10 items-center justify-center"
                  accessibilityLabel={t('field.businessExpense')}
                >
                  <ThemedIcon name="briefcase-outline" size={12} color={colors.primary} />
                </View>
              )}
            </View>
            {accommodation.price_total != null && (
              <Text className="text-body-small text-text-secondary">
                {formatCurrency(Number(accommodation.price_total), accommodation.currency)}
              </Text>
            )}
          </View>
          <StatusIndicator status={accommodation.status} votingOpen={accommodation.voting_open} />
        </View>

        {accommodation.description && (
          <RichText className="text-body-small text-text-secondary" numberOfLines={2} linksInteractive={false}>
            {accommodation.description}
          </RichText>
        )}

        {accommodation.check_in_date && accommodation.check_out_date && (
          <View className="flex-row items-center gap-xs">
            <ThemedIcon
              name="calendar-outline"
              size={14}
              color={accommodation.status === 'booked' ? colors.success : colors.primary}
            />
            <Text
              className={`text-body-small ${accommodation.status === 'booked' ? 'text-success' : 'text-primary'}`}
              numberOfLines={1}
            >
              {formatDate(accommodation.check_in_date)} → {formatDate(accommodation.check_out_date)}
            </Text>
          </View>
        )}

        {accommodation.external_url && (
          accommodation.link_preview ? (
            <LinkPreviewCard preview={accommodation.link_preview} compact />
          ) : (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => accommodation.external_url?.startsWith('https://') && Linking.openURL(accommodation.external_url)}
              className="flex-row items-center gap-xs self-start"
            >
              <ThemedIcon name="link-outline" size={14} color={METADATA_ICON_COLORS.link.color} />
              <Text className="text-primary text-body-small underline" numberOfLines={1}>
                {t('field.externalLink')}
              </Text>
            </TouchableOpacity>
          )
        )}

        {coAuthor ? <CoAuthorBadge author={coAuthor} /> : null}

        {accommodation.maps_url && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => accommodation.maps_url?.startsWith('https://') && Linking.openURL(accommodation.maps_url)}
            className="flex-row items-center gap-xs self-start"
          >
            <ThemedIcon name="location-outline" size={14} color={METADATA_ICON_COLORS.location.color} />
            <Text className="text-primary text-body-small underline" numberOfLines={1}>
              {t('field.mapsUrl')}
            </Text>
          </TouchableOpacity>
        )}

        {/* Vote section */}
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
          <VotingDeadlineBadge votingClosesAt={accommodation.voting_closes_at} votingOpen={accommodation.voting_open} />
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
      </Pressable>
      {detail}
    </View>
  );
}



function StatusIndicator({ status, votingOpen }: { status: string; votingOpen: boolean }) {
  const { t } = useTranslation('accommodations');

  if (votingOpen) {
    return (
      <View className="flex-row items-center gap-xs px-sm py-xs rounded-full bg-primary/10">
        <View className="w-[6px] h-[6px] rounded-full bg-primary" />
        <Text className="text-primary text-label font-medium" numberOfLines={1}>{t('status.voting')}</Text>
      </View>
    );
  }

  const statusConfig: Record<string, { bg: string; text: string; key: string }> = {
    suggested: { bg: 'bg-primary/10', text: 'text-primary', key: 'status.suggested' },
    requested: { bg: 'bg-warning/10', text: 'text-warning', key: 'status.requested' },
    reserved: { bg: 'bg-success/10', text: 'text-success', key: 'status.reserved' },
    booked: { bg: 'bg-success/10', text: 'text-success', key: 'status.booked' },
    completed: { bg: 'bg-border/50', text: 'text-text-muted', key: 'status.done' },
  };

  const cfg = statusConfig[status] ?? statusConfig.suggested;

  return (
    <View className={`px-sm py-xs rounded-full ${cfg.bg}`}>
      <Text className={`${cfg.text} text-label font-medium`} numberOfLines={1}>{t(cfg.key as any)}</Text>
    </View>
  );
}
