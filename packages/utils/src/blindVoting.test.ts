import { describe, it, expect } from 'vitest';
import { isBlindVotingHidden, getBlindVoteCount } from './blindVoting';

describe('isBlindVotingHidden', () => {
  it('returns true only when blind_voting is true, voting is open, and votes_revealed_at is null', () => {
    expect(isBlindVotingHidden({ blind_voting: true, voting_open: true, votes_revealed_at: null })).toBe(true);
    expect(isBlindVotingHidden({ blind_voting: true, voting_open: true, votes_revealed_at: '2026-12-26T12:00:00Z' })).toBe(false);
    expect(isBlindVotingHidden({ blind_voting: true, voting_open: false, votes_revealed_at: null })).toBe(false);
    expect(isBlindVotingHidden({ blind_voting: false, voting_open: true, votes_revealed_at: null })).toBe(false);
    expect(isBlindVotingHidden({ voting_open: true })).toBe(false);
  });
});

describe('getBlindVoteCount', () => {
  const counts = [
    { entity_type: 'activity' as const, entity_id: 'a1', vote_count: 3 },
    { entity_type: 'accommodation' as const, entity_id: 'acc1', vote_count: 2 },
  ];

  it('returns the matching aggregate count when present', () => {
    expect(getBlindVoteCount(counts, 'activity', 'a1', 1)).toBe(3);
    expect(getBlindVoteCount(counts, 'accommodation', 'acc1', 0)).toBe(2);
  });

  it('prefers fallbackOwnCount if local optimistic vote is ahead of stale RPC', () => {
    expect(getBlindVoteCount(counts, 'accommodation', 'acc1', 3)).toBe(3);
  });

  it('falls back to fallbackOwnCount when counts are missing', () => {
    expect(getBlindVoteCount(undefined, 'activity', 'a1', 1)).toBe(1);
    expect(getBlindVoteCount(counts, 'activity', 'missing', 1)).toBe(1);
  });
});
