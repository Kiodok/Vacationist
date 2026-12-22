import type { Accommodation, Activity } from '@vacationist/types';

export const DELETED_USER_ID = '00000000-0000-0000-0000-000000000000';

export interface CoAuthorMember {
  user_id: string;
  user: {
    name: string;
    avatar_url: string | null;
  };
}

export interface CoAuthorInfo {
  id: string;
  name: string;
  firstName: string;
  avatarUrl: string | null;
  isCurrentUser: boolean;
}

const WINNING_ACCOMMODATION_STATUSES = new Set<Accommodation['status']>([
  'booked',
  'reserved',
  'completed',
]);

/**
 * An activity counts as a "winning pick" once voting has closed, it was not
 * skipped, and it has no active group blocker.
 */
export function isWinningActivity(
  activity: Pick<Activity, 'voting_open' | 'status'>,
  isBlocked: boolean,
): boolean {
  return !activity.voting_open && activity.status !== 'skipped' && !isBlocked;
}

/**
 * An accommodation counts as a "winning pick" once voting has closed OR it has
 * been reserved/booked/completed.
 */
export function isWinningAccommodation(
  accommodation: Pick<Accommodation, 'voting_open' | 'status'>,
): boolean {
  return !accommodation.voting_open || WINNING_ACCOMMODATION_STATUSES.has(accommodation.status);
}

/**
 * Resolves the co-author badge details from the trip's cached member list.
 * Returns null on solo trips, for the deleted-user sentinel, or for former
 * members who are no longer in `trip_members`.
 */
export function resolveCoAuthor(
  createdBy: string,
  members: CoAuthorMember[],
  currentUserId?: string,
): CoAuthorInfo | null {
  if (members.length <= 1) return null;
  if (!createdBy || createdBy === DELETED_USER_ID) return null;

  const member = members.find((m) => m.user_id === createdBy);
  if (!member) return null;

  const trimmed = member.user.name.trim();
  const firstName = trimmed.split(/\s+/)[0] || trimmed;

  return {
    id: member.user_id,
    name: member.user.name,
    firstName,
    avatarUrl: member.user.avatar_url,
    isCurrentUser: member.user_id === currentUserId,
  };
}
