import { describe, it, expect } from 'vitest';
import {
  DELETED_USER_ID,
  isWinningActivity,
  isWinningAccommodation,
  resolveCoAuthor,
} from './coAuthorCredit';

const members = [
  { user_id: 'u1', user: { name: 'Alex Rivera', avatar_url: 'https://cdn.example.com/a.jpg' } },
  { user_id: 'u2', user: { name: 'Maya', avatar_url: null } },
];

describe('isWinningActivity', () => {
  it('marks closed, non-skipped, unblocked activities as winners', () => {
    expect(isWinningActivity({ voting_open: false, status: 'planned' }, false)).toBe(true);
    expect(isWinningActivity({ voting_open: false, status: 'reserved' }, false)).toBe(true);
    expect(isWinningActivity({ voting_open: false, status: 'completed' }, false)).toBe(true);
  });

  it('excludes open voting, skipped, and blocked activities', () => {
    expect(isWinningActivity({ voting_open: true, status: 'planned' }, false)).toBe(false);
    expect(isWinningActivity({ voting_open: false, status: 'skipped' }, false)).toBe(false);
    expect(isWinningActivity({ voting_open: false, status: 'planned' }, true)).toBe(false);
  });
});

describe('isWinningAccommodation', () => {
  it('marks closed voting or booked/reserved/completed accommodations as winners', () => {
    expect(isWinningAccommodation({ voting_open: false, status: 'suggested' })).toBe(true);
    expect(isWinningAccommodation({ voting_open: true, status: 'booked' })).toBe(true);
    expect(isWinningAccommodation({ voting_open: true, status: 'reserved' })).toBe(true);
    expect(isWinningAccommodation({ voting_open: true, status: 'completed' })).toBe(true);
    expect(isWinningAccommodation({ voting_open: true, status: 'suggested' })).toBe(false);
  });
});

describe('resolveCoAuthor', () => {
  it('returns null on solo trips, deleted users, and former members', () => {
    expect(resolveCoAuthor('u1', [members[0]], 'u1')).toBeNull();
    expect(resolveCoAuthor(DELETED_USER_ID, members, 'u1')).toBeNull();
    expect(resolveCoAuthor('former-id', members, 'u1')).toBeNull();
  });

  it('resolves firstName and isCurrentUser flag for active co-members', () => {
    expect(resolveCoAuthor('u1', members, 'u2')).toEqual({
      id: 'u1',
      name: 'Alex Rivera',
      firstName: 'Alex',
      avatarUrl: 'https://cdn.example.com/a.jpg',
      isCurrentUser: false,
    });
    expect(resolveCoAuthor('u2', members, 'u2')).toEqual({
      id: 'u2',
      name: 'Maya',
      firstName: 'Maya',
      avatarUrl: null,
      isCurrentUser: true,
    });
  });
});
