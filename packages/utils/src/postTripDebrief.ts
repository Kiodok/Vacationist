import type {
  Trip,
  Activity,
  Accommodation,
  ActivityVote,
  MemberBalance,
  VoteType,
} from '@vacationist/types';
import { dayjs } from './dayjs';
import { isActivityAutoCompleted } from './activityStatus';
import { DELETED_USER_ID } from './coAuthorCredit';
import { isMysteryMaskedForUser } from './mysteryActivity';
import { computeSettlements } from './settlements';
import { BALANCE_THRESHOLD } from './format';

const VOTE_SCORE: Record<VoteType, number> = {
  must_do: 2,
  like: 1,
  open: 0,
  skip: -1,
  group_blocker: -3,
};

export interface PostTripDebriefMember {
  user_id: string;
}

export interface PostTripDebriefInput {
  trip: Pick<Trip, 'start_date' | 'end_date' | 'base_currency'> & { member_count?: number };
  members: PostTripDebriefMember[];
  activities: Activity[];
  accommodations: Accommodation[];
  activityVotes: ActivityVote[];
  balances: MemberBalance[];
  currentUserId: string | undefined;
  isOrganizer: boolean;
  now?: Date;
}

export interface PostTripDebriefResult {
  durationDays: number | null;
  memberCount: number;
  completedActivityCount: number;
  topActivityTitle: string | null;
  bookedAccommodationTitle: string | null;
  isSettled: boolean;
  settlementsRemainingCount: number;
  currentUserNetBalance: number;
  currency: Trip['base_currency'];
  nextTripCrewIds: string[];
}

export function computePostTripDebrief(input: PostTripDebriefInput): PostTripDebriefResult {
  const {
    trip,
    members,
    activities,
    accommodations,
    activityVotes,
    balances,
    currentUserId,
    isOrganizer,
    now,
  } = input;

  const durationDays =
    trip.start_date && trip.end_date
      ? dayjs.utc(trip.end_date).diff(dayjs.utc(trip.start_date), 'day') + 1
      : null;

  const memberCount = members.length > 0 ? members.length : (trip.member_count ?? 0);

  const visibleActivities = activities.filter(
    (a) => !a.deleted_at && a.status !== 'skipped' && !isMysteryMaskedForUser(a, isOrganizer, now),
  );

  const completedActivityCount = visibleActivities.filter(
    (a) => a.status === 'completed' || isActivityAutoCompleted(a),
  ).length;

  // Pick the activity with the highest positive vote score (with >=1 vote).
  const voteStatsByActivity = new Map<string, { score: number; count: number }>();
  for (const v of activityVotes) {
    const prev = voteStatsByActivity.get(v.activity_id) ?? { score: 0, count: 0 };
    prev.score += VOTE_SCORE[v.vote] ?? 0;
    prev.count += 1;
    voteStatsByActivity.set(v.activity_id, prev);
  }

  let topActivityTitle: string | null = null;
  let bestScore = -Infinity;
  let bestCount = 0;
  for (const a of visibleActivities) {
    const stats = voteStatsByActivity.get(a.id);
    if (!stats || stats.count === 0) continue;
    if (stats.score > bestScore || (stats.score === bestScore && stats.count > bestCount)) {
      bestScore = stats.score;
      bestCount = stats.count;
      topActivityTitle = a.title;
    }
  }
  if (!topActivityTitle && visibleActivities.length > 0) {
    const firstCompleted = visibleActivities.find((a) => a.status === 'completed' || isActivityAutoCompleted(a));
    topActivityTitle = firstCompleted?.title ?? null;
  }

  const activeAccommodations = accommodations.filter((a) => !a.deleted_at);
  const bookedAccommodation = activeAccommodations.find(
    (a) => a.status === 'booked' || a.status === 'completed' || a.status === 'reserved',
  );

  // Follow the canonical creditor-AND-debtor rule via computeSettlements (never check any net != 0).
  const settlements = computeSettlements(balances);
  const isSettled = settlements.length === 0;
  const rawNet = balances.find((b) => b.user_id === currentUserId)?.net_balance ?? 0;
  const currentUserNetBalance = Math.abs(rawNet) < BALANCE_THRESHOLD ? 0 : rawNet;

  const nextTripCrewIds = members
    .map((m) => m.user_id)
    .filter((uid) => uid !== currentUserId && uid !== DELETED_USER_ID);

  return {
    durationDays,
    memberCount,
    completedActivityCount,
    topActivityTitle,
    bookedAccommodationTitle: bookedAccommodation?.title ?? null,
    isSettled,
    settlementsRemainingCount: settlements.length,
    currentUserNetBalance,
    currency: trip.base_currency,
    nextTripCrewIds,
  };
}
