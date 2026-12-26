import type { BlindVoteCount } from '@vacationist/types';

export interface BlindVotableEntity {
  blind_voting?: boolean;
  voting_open: boolean;
  votes_revealed_at?: string | null;
}

/**
 * Returns true when an entity's votes must stay hidden from other members
 * (blind mode enabled, voting still open, and not yet revealed).
 */
export function isBlindVotingHidden(entity: BlindVotableEntity): boolean {
  return Boolean(entity.blind_voting) && entity.voting_open && !entity.votes_revealed_at;
}

/**
 * Looks up the server-provided aggregate vote count for a blind-voting entity,
 * falling back to the local visible count (e.g. own vote) when offline or before
 * the count RPC resolves.
 */
export function getBlindVoteCount(
  counts: BlindVoteCount[] | undefined,
  entityType: 'activity' | 'accommodation',
  entityId: string,
  fallbackOwnCount = 0,
): number {
  const match = counts?.find(
    (c) => c.entity_type === entityType && c.entity_id === entityId,
  );
  if (match) {
    return Math.max(match.vote_count, fallbackOwnCount);
  }
  return fallbackOwnCount;
}
