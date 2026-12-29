import type {
  Activity,
  Accommodation,
  ActivityVote,
  AccommodationVote,
  BlindVoteCount,
  HighlightFormat,
  ShareCardMode,
} from '@vacationist/types';
import {
  dayjs,
  formatCurrency,
  isActivityAutoCompleted,
  isActivityOngoing,
  isBlindVotingHidden,
  getBlindVoteCount,
  isMysteryMaskedForUser,
} from '@vacationist/utils';

export const VOTE_CARD_ITEM_LIMITS: Record<HighlightFormat, number> = {
  square: 4,
  story: 7,
};

export interface VoteCardItem {
  id: string;
  kind: 'activity' | 'accommodation';
  title: string;
  subtitle: string | null;
  votedCount: number;
  memberCount: number;
  isBlindHidden: boolean;
  topVoteLabel: 'must_do' | 'like' | 'open' | 'skip' | 'group_blocker' | null;
}

export interface VoteCardRenderData {
  tripTitle: string;
  destinationName: string | null;
  startDate: string | null;
  endDate: string | null;
  memberCount: number;
  totalOpenVotes: number;
  items: VoteCardItem[];
  overflowCount: number;
  joinBadgeText: string | null;
}

export interface BuildVoteCardInput {
  tripTitle: string;
  destinationName?: string | null;
  startDate: string | null;
  endDate: string | null;
  memberCount: number;
  activities: Activity[];
  accommodations: Accommodation[];
  activityVotes: ActivityVote[];
  accommodationVotesById?: Record<string, AccommodationVote[]>;
  blindVoteCounts?: BlindVoteCount[];
  format: HighlightFormat;
  currentUserId?: string;
  isOrganizer?: boolean;
  joinBadgeText?: string | null;
  now?: Date;
}

const POSITIVE_PRIORITY: Record<string, number> = {
  group_blocker: 5,
  must_do: 4,
  like: 3,
  open: 2,
  skip: 1,
};

function computeTopVoteLabel(
  votes: { vote: VoteCardItem['topVoteLabel'] & string }[],
): VoteCardItem['topVoteLabel'] {
  if (votes.length === 0) return null;
  if (votes.some((v) => v.vote === 'group_blocker')) return 'group_blocker';
  const counts = new Map<string, number>();
  for (const v of votes) {
    counts.set(v.vote, (counts.get(v.vote) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = -1;
  let bestPriority = -1;
  for (const [label, count] of counts) {
    const priority = POSITIVE_PRIORITY[label] ?? 0;
    if (count > bestCount || (count === bestCount && priority > bestPriority)) {
      best = label;
      bestCount = count;
      bestPriority = priority;
    }
  }
  return best as VoteCardItem['topVoteLabel'];
}

export function buildVoteCardData(input: BuildVoteCardInput): VoteCardRenderData {
  const {
    tripTitle,
    destinationName = null,
    startDate,
    endDate,
    memberCount,
    activities,
    accommodations,
    activityVotes,
    accommodationVotesById = {},
    blindVoteCounts,
    format,
    currentUserId,
    joinBadgeText = null,
    now,
  } = input;

  const votesByActivity = new Map<string, ActivityVote[]>();
  for (const v of activityVotes) {
    const arr = votesByActivity.get(v.activity_id) ?? [];
    arr.push(v);
    votesByActivity.set(v.activity_id, arr);
  }

  const allItems: VoteCardItem[] = [];

  for (const acc of accommodations) {
    if (acc.deleted_at || !acc.voting_open || acc.status === 'completed' || acc.status === 'booked') continue;
    const accVotes = accommodationVotesById[acc.id] ?? [];
    const blindHidden = isBlindVotingHidden(acc);
    const votedCount = blindHidden
      ? getBlindVoteCount(blindVoteCounts, 'accommodation', acc.id, accVotes.length)
      : accVotes.length;

    allItems.push({
      id: acc.id,
      kind: 'accommodation',
      title: acc.title,
      subtitle: acc.price_total != null ? formatCurrency(Number(acc.price_total), acc.currency) : null,
      votedCount,
      memberCount,
      isBlindHidden: blindHidden,
      topVoteLabel: blindHidden ? null : computeTopVoteLabel(accVotes),
    });
  }

  for (const act of activities) {
    if (act.deleted_at || !act.voting_open) continue;
    if (act.status === 'completed' || act.status === 'skipped') continue;
    if (isActivityAutoCompleted(act) || isActivityOngoing(act)) continue;
    if (isMysteryMaskedForUser(act, currentUserId, now)) continue;
    const actVotes = votesByActivity.get(act.id) ?? [];
    const blindHidden = isBlindVotingHidden(act);
    if (!blindHidden && actVotes.some((v) => v.vote === 'group_blocker')) continue;
    const votedCount = blindHidden
      ? getBlindVoteCount(blindVoteCounts, 'activity', act.id, actVotes.length)
      : actVotes.length;

    allItems.push({
      id: act.id,
      kind: 'activity',
      title: act.title,
      subtitle: act.activity_date ? dayjs.utc(act.activity_date).format('D MMM') : null,
      votedCount,
      memberCount,
      isBlindHidden: blindHidden,
      topVoteLabel: blindHidden ? null : computeTopVoteLabel(actVotes),
    });
  }

  const limit = VOTE_CARD_ITEM_LIMITS[format];
  const visible = allItems.slice(0, limit);
  const overflowCount = Math.max(0, allItems.length - visible.length);

  return {
    tripTitle,
    destinationName,
    startDate,
    endDate,
    memberCount,
    totalOpenVotes: allItems.length,
    items: visible,
    overflowCount,
    joinBadgeText,
  };
}

export interface WhatsAppCaptionInput {
  mode: ShareCardMode;
  tripTitle: string;
  dateRange: string;
  openVoteCount?: number;
  joinUrl?: string | null;
  locale?: string;
}

export function buildWhatsAppShareMessage(input: WhatsAppCaptionInput): string {
  const { mode, tripTitle, dateRange, openVoteCount = 0, joinUrl, locale = 'en' } = input;
  const isDe = locale.startsWith('de');

  const lines: string[] = [];
  if (mode === 'votes') {
    if (isDe) {
      lines.push(`🗳️ ${tripTitle} (${dateRange})`);
      lines.push(
        openVoteCount === 1
          ? '1 offene Abstimmung wartet auf eure Stimme!'
          : `${openVoteCount} offene Abstimmungen warten auf eure Stimmen!`,
      );
      if (joinUrl) {
        lines.push('');
        lines.push(`Jetzt abstimmen: ${joinUrl}`);
      }
    } else {
      lines.push(`🗳️ ${tripTitle} (${dateRange})`);
      lines.push(
        openVoteCount === 1
          ? '1 open vote is waiting for your pick!'
          : `${openVoteCount} open votes are waiting for the group!`,
      );
      if (joinUrl) {
        lines.push('');
        lines.push(`Vote now: ${joinUrl}`);
      }
    }
  } else {
    if (isDe) {
      lines.push(`✈️ ${tripTitle} (${dateRange})`);
      lines.push('Unsere aktuellen Reise-Highlights im Überblick.');
      if (joinUrl) {
        lines.push('');
        lines.push(`Reise ansehen & mitplanen: ${joinUrl}`);
      }
    } else {
      lines.push(`✈️ ${tripTitle} (${dateRange})`);
      lines.push('Here is a snapshot of our trip highlights.');
      if (joinUrl) {
        lines.push('');
        lines.push(`View & join the trip: ${joinUrl}`);
      }
    }
  }
  return lines.join('\n');
}
