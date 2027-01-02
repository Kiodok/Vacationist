import { describe, it, expect } from 'vitest';
import { dayjs } from './dayjs';
import { isActivityHappeningNow } from './activityStatus';
import { combineLocalDeadline } from './votingDeadline';

describe('security & correctness regression tests', () => {
  describe('isActivityHappeningNow overnight crossing', () => {
    it('stays live after midnight for an overnight activity', () => {
      const club = { activity_date: '2026-07-10', start_time: '23:00', end_time: '02:00' };
      expect(isActivityHappeningNow(club, dayjs('2026-07-10T22:59'))).toBe(false);
      expect(isActivityHappeningNow(club, dayjs('2026-07-10T23:00'))).toBe(true);
      expect(isActivityHappeningNow(club, dayjs('2026-07-10T23:45'))).toBe(true);
      expect(isActivityHappeningNow(club, dayjs('2026-07-11T00:30'))).toBe(true);
      expect(isActivityHappeningNow(club, dayjs('2026-07-11T01:59'))).toBe(true);
      expect(isActivityHappeningNow(club, dayjs('2026-07-11T02:00'))).toBe(false);
    });
  });

  describe('combineLocalDeadline calendar overflow rejection', () => {
    it('rejects nonexistent calendar dates instead of rolling forward', () => {
      expect(combineLocalDeadline('2026-02-29', '12:00')).toBeNull();
      expect(combineLocalDeadline('2026-02-31', '12:00')).toBeNull();
      expect(combineLocalDeadline('2026-04-31', '12:00')).toBeNull();
      expect(combineLocalDeadline('2026-13-01', '12:00')).toBeNull();
      expect(combineLocalDeadline('2026-05-10', '25:00')).toBeNull();
    });

    it('accepts valid leap-day and standard dates', () => {
      expect(combineLocalDeadline('2028-02-29', '12:30')).not.toBeNull();
      expect(combineLocalDeadline('2026-07-10', null)).not.toBeNull();
    });
  });
});
