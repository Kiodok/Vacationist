import { describe, it, expect } from 'vitest';
import {
  splitLocalDeadline,
  combineLocalDeadline,
  isDeadlineClosingSoon,
  isDeadlinePassed,
  formatVotingDeadline,
} from './votingDeadline';

describe('votingDeadline', () => {
  it('round-trips local date and time through UTC ISO string', () => {
    const iso = combineLocalDeadline('2027-03-15', '18:30');
    expect(iso).not.toBeNull();
    expect(splitLocalDeadline(iso)).toEqual({ date: '2027-03-15', time: '18:30' });
  });

  it('defaults time to 23:59 when only date is provided', () => {
    const iso = combineLocalDeadline('2027-03-15', null);
    expect(iso).not.toBeNull();
    expect(splitLocalDeadline(iso)).toEqual({ date: '2027-03-15', time: '23:59' });
  });

  it('returns null/nulls for empty or malformed inputs', () => {
    expect(combineLocalDeadline(null, '12:00')).toBeNull();
    expect(combineLocalDeadline('bad-date', '12:00')).toBeNull();
    expect(splitLocalDeadline(null)).toEqual({ date: null, time: null });
    expect(splitLocalDeadline('not-a-date')).toEqual({ date: null, time: null });
  });

  it('detects closing soon (<= 3h) and passed states', () => {
    const now = Date.parse('2027-01-10T12:00:00.000Z');
    const inTwoHours = new Date(now + 2 * 60 * 60 * 1000).toISOString();
    const inFourHours = new Date(now + 4 * 60 * 60 * 1000).toISOString();
    const past = new Date(now - 60_000).toISOString();

    expect(isDeadlineClosingSoon(inTwoHours, now)).toBe(true);
    expect(isDeadlineClosingSoon(inFourHours, now)).toBe(false);
    expect(isDeadlineClosingSoon(past, now)).toBe(false);
    expect(isDeadlinePassed(past, now)).toBe(true);
    expect(isDeadlinePassed(inTwoHours, now)).toBe(false);
  });

  it('formats EN and DE countdowns and future dates', () => {
    const now = Date.parse('2027-01-10T12:00:00.000Z');
    const in2h15m = new Date(now + (2 * 60 + 15) * 60_000).toISOString();
    const in45m = new Date(now + 45 * 60_000).toISOString();
    const in5h = new Date(now + 5 * 60 * 60_000).toISOString();
    const in3d = new Date(now + 3 * 24 * 60 * 60_000).toISOString();
    const past = new Date(now - 10_000).toISOString();

    expect(formatVotingDeadline(in2h15m, 'en', now)).toEqual({
      label: 'Closes in 2h 15m',
      isUrgent: true,
      isPassed: false,
    });
    expect(formatVotingDeadline(in2h15m, 'de', now)).toEqual({
      label: 'Endet in 2 Std. 15 Min.',
      isUrgent: true,
      isPassed: false,
    });
    expect(formatVotingDeadline(in45m, 'en', now).label).toBe('Closes in 45m');
    expect(formatVotingDeadline(in45m, 'de', now).label).toBe('Endet in 45 Min.');
    expect(formatVotingDeadline(in5h, 'en', now)).toEqual({
      label: 'Closes in 5h',
      isUrgent: false,
      isPassed: false,
    });
    expect(formatVotingDeadline(past, 'en', now)).toEqual({
      label: 'Closing soon',
      isUrgent: true,
      isPassed: true,
    });
    expect(formatVotingDeadline(past, 'de', now)).toEqual({
      label: 'Schließt gleich',
      isUrgent: true,
      isPassed: true,
    });
    expect(formatVotingDeadline(in3d, 'en', now).label).toMatch(/^Closes .+ · \d{2}:\d{2}$/);
    expect(formatVotingDeadline(in3d, 'de', now).label).toMatch(/^Endet .+ · \d{2}:\d{2}$/);
  });
});
