import { describe, it, expect } from 'vitest';
import { getMysteryRevealDateTime, isMysteryRevealed, isMysteryMaskedForUser } from './mysteryActivity';

const baseMystery = {
  is_mystery: true,
  mystery_hint: 'Bring sunglasses',
  mystery_reveal_date: null as string | null,
  mystery_reveal_time: null as string | null,
  mystery_revealed_at: null as string | null,
  activity_date: '2026-08-10',
  start_time: '18:30:00',
};

describe('getMysteryRevealDateTime', () => {
  it('falls back to activity_date and start_time when reveal fields are null', () => {
    expect(getMysteryRevealDateTime(baseMystery)).toEqual({ date: '2026-08-10', time: '18:30' });
  });

  it('prefers explicit mystery_reveal_date and mystery_reveal_time', () => {
    expect(
      getMysteryRevealDateTime({
        ...baseMystery,
        mystery_reveal_date: '2026-08-09',
        mystery_reveal_time: '12:00:00',
      }),
    ).toEqual({ date: '2026-08-09', time: '12:00' });
  });

  it('defaults time to 00:00 when start_time and mystery_reveal_time are null', () => {
    expect(getMysteryRevealDateTime({ ...baseMystery, start_time: null })).toEqual({
      date: '2026-08-10',
      time: '00:00',
    });
  });

  it('returns null when neither mystery_reveal_date nor activity_date is set', () => {
    expect(getMysteryRevealDateTime({ ...baseMystery, activity_date: null })).toBeNull();
  });
});

describe('isMysteryRevealed', () => {
  it('is always true for non-mystery activities', () => {
    expect(isMysteryRevealed({ ...baseMystery, is_mystery: false }, new Date(2026, 0, 1, 0, 0))).toBe(true);
  });

  it('is true once manually revealed via mystery_revealed_at', () => {
    expect(
      isMysteryRevealed({ ...baseMystery, mystery_revealed_at: '2026-08-01T10:00:00Z' }, new Date(2026, 7, 1, 10, 0)),
    ).toBe(true);
  });

  it('reveals at floating wall-clock date/time', () => {
    expect(isMysteryRevealed(baseMystery, new Date(2026, 7, 10, 18, 29))).toBe(false);
    expect(isMysteryRevealed(baseMystery, new Date(2026, 7, 10, 18, 30))).toBe(true);
    expect(isMysteryRevealed(baseMystery, new Date(2026, 7, 11, 9, 0))).toBe(true);
  });

  it('stays hidden without a date unless manually revealed', () => {
    expect(isMysteryRevealed({ ...baseMystery, activity_date: null }, new Date(2026, 7, 11, 9, 0))).toBe(false);
  });
});

describe('isMysteryMaskedForUser', () => {
  it('never masks for organizers', () => {
    expect(isMysteryMaskedForUser(baseMystery, true, new Date(2026, 7, 1, 9, 0))).toBe(false);
  });

  it('masks for non-organizers before reveal and unmasks after reveal', () => {
    expect(isMysteryMaskedForUser(baseMystery, false, new Date(2026, 7, 10, 18, 29))).toBe(true);
    expect(isMysteryMaskedForUser(baseMystery, false, new Date(2026, 7, 10, 18, 30))).toBe(false);
  });
});
