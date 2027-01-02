import { View, Text, Pressable, Modal, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { VOTE_TYPE, type VoteType } from '@vacationist/types';
import { colors, ThemedIcon, useResolvedTheme } from '@vacationist/ui';
import { VoteChip } from './VoteChip';
import { BoundedVirtualList } from '../../../components/BoundedVirtualList';
import { SwipeToDismiss } from '../../../components/SwipeToDismiss';
import { VotingDeadlineBadge } from '../../../components/VotingDeadlineBadge';

interface VoteRecord {
  user_id: string;
  vote: VoteType;
}

interface VoteSheetProps {
  visible: boolean;
  onClose: () => void;
  votes: VoteRecord[];
  currentUserId: string | undefined;
  votingOpen: boolean;
  onCastVote: (vote: VoteType) => void;
  onRemoveVote: () => void;
  isPending: boolean;
  /** userId → display name; when provided the breakdown shows who voted what */
  memberMap?: Map<string, string>;
  blindHidden?: boolean;
  blindVoteCount?: number;
  memberCount?: number;
  canReveal?: boolean;
  onRevealVotes?: () => void;
  isRevealing?: boolean;
  votingClosesAt?: string | null;
}

export function VoteSheet({
  visible,
  onClose,
  votes,
  currentUserId,
  votingOpen,
  onCastVote,
  onRemoveVote,
  isPending,
  memberMap,
  blindHidden = false,
  blindVoteCount,
  memberCount,
  canReveal = false,
  onRevealVotes,
  isRevealing = false,
  votingClosesAt,
}: VoteSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('activities');
  const theme = useResolvedTheme();
  const isColorful = theme === 'colorful';
  const myVote = votes.find((v) => v.user_id === currentUserId);
  const effectiveBlindCount = blindVoteCount ?? votes.length;
  const buttonTextColor = isColorful ? colors.surface : '#FFFFFF';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <SwipeToDismiss
          onDismiss={onClose}
          className="bg-surface-elevated rounded-t-lg px-md pt-md"
          style={{ paddingBottom: Math.max(insets.bottom, 32) + 16 }}
        >
          {/* Handle bar */}
          <View className="items-center mb-md">
            <View className="w-[36px] h-[4px] rounded-full bg-border" />
          </View>

          {/* Casting controls — only shown while voting is open */}
          {votingOpen && (
            <>
              <View className="flex-row items-center justify-between gap-sm mb-md">
                <Text className="text-heading-m text-text-primary">{t('vote.castTitle')}</Text>
                <VotingDeadlineBadge votingClosesAt={votingClosesAt} votingOpen={votingOpen} />
              </View>
              <View className="gap-sm mb-md">
                {myVote && (
                  <Pressable
                    onPress={() => { if (!isPending) onRemoveVote(); }}
                    disabled={isPending}
                    className="mb-xs items-center py-sm"
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <Text className="text-danger text-body-small">{t('vote.removeVote')}</Text>
                  </Pressable>
                )}

                {VOTE_TYPE.map((voteType) => (
                  <Pressable
                    key={voteType}
                    onPress={() => { if (!isPending) onCastVote(voteType); }}
                    disabled={isPending}
                    className="flex-row items-center gap-md"
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <VoteChip
                      vote={voteType}
                      selected={myVote?.vote === voteType}
                      size="md"
                    />
                  </Pressable>
                ))}
              </View>

              {/* Divider before breakdown */}
              {(blindHidden || votes.length > 0) && (
                <View className="border-t border-border mb-md" />
              )}
            </>
          )}

          {/* Blind voting lock panel OR normal vote breakdown */}
          {blindHidden ? (
            <View className="bg-surface border border-border rounded-md p-md gap-sm items-center">
              <View className="w-[40px] h-[40px] rounded-full bg-primary/10 items-center justify-center">
                <ThemedIcon name="eye-off-outline" size={20} color={colors.primary} />
              </View>
              <Text className="text-body font-semibold text-text-primary text-center">
                {memberCount != null
                  ? t('blind.sheetProgress', { count: effectiveBlindCount, total: memberCount })
                  : t('blind.sheetTitle')}
              </Text>
              <Text className="text-body-small text-text-secondary text-center">
                {t('blind.sheetExplanation')}
              </Text>
              {memberCount != null && memberCount > 0 && (
                <View className="w-full h-[6px] rounded-full bg-border overflow-hidden mt-xs">
                  <View
                    style={{
                      width: `${Math.min(100, Math.round((effectiveBlindCount / memberCount) * 100))}%`,
                      height: '100%',
                      backgroundColor: colors.primary,
                    }}
                  />
                </View>
              )}
              {canReveal && onRevealVotes && (
                <Pressable
                  onPress={onRevealVotes}
                  disabled={isRevealing}
                  className="w-full py-sm rounded-md bg-primary items-center mt-xs"
                  style={({ pressed }) => ({ opacity: pressed || isRevealing ? 0.7 : 1 })}
                >
                  {isRevealing ? (
                    <ActivityIndicator size="small" color={buttonTextColor} />
                  ) : (
                    <Text className="text-body-small font-semibold" style={{ color: buttonTextColor }}>
                      {t('blind.revealNow')}
                    </Text>
                  )}
                </Pressable>
              )}
            </View>
          ) : votes.length > 0 ? (
            <>
              <Text className="text-heading-m text-text-primary mb-md">
                {votingOpen ? t('vote.whoVoted') : t('vote.breakdown')}
              </Text>
              <VoteBreakdown votes={votes} memberMap={memberMap} />
            </>
          ) : !votingOpen ? (
            <Text className="text-body text-text-muted text-center py-md">{t('vote.noVotes')}</Text>
          ) : null}
        </SwipeToDismiss>
    </Modal>
  );
}

const VOTE_ORDER: VoteType[] = ['must_do', 'like', 'open', 'skip', 'group_blocker'];

function VoteBreakdown({
  votes,
  memberMap,
}: {
  votes: VoteRecord[];
  memberMap?: Map<string, string>;
}) {
  const { t } = useTranslation('activities');
  if (memberMap && memberMap.size > 0) {
    const orderedVotes = VOTE_ORDER.flatMap((voteType) =>
      votes.filter((v) => v.vote === voteType).map((v) => ({ ...v, vote: voteType })),
    );
    return (
      <View>
        <BoundedVirtualList
          data={orderedVotes}
          keyExtractor={(v) => v.user_id}
          itemHeight={32}
          scrollable
          style={{ maxHeight: 280 }}
          renderItem={(v) => (
            <View className="flex-row items-center gap-sm py-xs">
              <VoteChip vote={v.vote} size="sm" />
              <Text className="text-body-small text-text-primary flex-1">
                {memberMap.get(v.user_id) ?? 'Unknown'}
              </Text>
            </View>
          )}
        />
        <View className="border-t border-border pt-sm mt-xs">
          <Text className="text-text-secondary text-body-small text-center">
            {t('vote.totalCount', { count: votes.length })}
          </Text>
        </View>
      </View>
    );
  }

  // Fallback: count-only view (memberMap not loaded yet)
  const counts = votes.reduce<Partial<Record<VoteType, number>>>((acc, v) => {
    acc[v.vote] = (acc[v.vote] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <View className="gap-sm">
      {VOTE_ORDER.map((voteType) => {
        const count = counts[voteType] ?? 0;
        return (
          <View key={voteType} className="flex-row items-center justify-between">
            <VoteChip vote={voteType} size="md" />
            <Text className="text-text-primary text-body font-semibold">{count}</Text>
          </View>
        );
      })}
      <View className="border-t border-border pt-sm mt-xs">
        <Text className="text-text-secondary text-body-small text-center">
          {t('vote.totalCount', { count: votes.length })}
        </Text>
      </View>
    </View>
  );
}
