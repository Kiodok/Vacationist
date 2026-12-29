import type { Activity } from '@vacationist/types';
import { dayjs } from './dayjs';

export type MysteryActivityFields = Pick<
  Activity,
  | 'created_by'
  | 'is_masked'
  | 'is_mystery'
  | 'mystery_hint'
  | 'mystery_reveal_date'
  | 'mystery_reveal_time'
  | 'mystery_revealed_at'
  | 'activity_date'
  | 'start_time'
>;

export interface MysteryRevealDateTime {
  date: string;
  time: string;
}

/**
 * Resolves the floating wall-clock reveal date & time for a mystery activity.
 * Falls back to the activity's scheduled date and start_time (or 00:00).
 */
export function getMysteryRevealDateTime(
  activity: Pick<MysteryActivityFields, 'mystery_reveal_date' | 'mystery_reveal_time' | 'activity_date' | 'start_time'>,
): MysteryRevealDateTime | null {
  const date = activity.mystery_reveal_date ?? activity.activity_date;
  if (!date) return null;
  const rawTime = activity.mystery_reveal_time ?? activity.start_time ?? '00:00';
  return { date, time: rawTime.slice(0, 5) };
}

/**
 * Evaluates whether a mystery activity is revealed on the device's floating
 * wall clock (times float with no manual timezone conversion).
 */
export function isMysteryRevealed(
  activity: MysteryActivityFields,
  now: Date = new Date(),
): boolean {
  if (activity.is_masked) return false;
  if (!activity.is_mystery) return true;
  if (activity.mystery_revealed_at) return true;

  const target = getMysteryRevealDateTime(activity);
  if (!target) return false;

  const revealLocal = dayjs(`${target.date}T${target.time}`);
  if (!revealLocal.isValid()) return false;
  return !dayjs(now).isBefore(revealLocal);
}

/**
 * Returns true when an activity's title and details must stay masked for the
 * current viewer (anyone other than the creator viewing an unrevealed mystery slot).
 */
export function isMysteryMaskedForUser(
  activity: MysteryActivityFields,
  currentUserId: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (activity.is_masked !== undefined) return activity.is_masked;
  const isCreator = Boolean(currentUserId && activity.created_by === currentUserId);
  return Boolean(activity.is_mystery) && !isCreator && !isMysteryRevealed(activity, now);
}

/**
 * Returns true when the current user is allowed to manually reveal the mystery
 * activity early (creator only, while still unrevealed).
 */
export function canRevealMysteryActivity(
  activity: MysteryActivityFields,
  currentUserId: string | null | undefined,
  now: Date = new Date(),
): boolean {
  return Boolean(
    activity.is_mystery &&
      currentUserId &&
      activity.created_by === currentUserId &&
      !activity.mystery_revealed_at &&
      !isMysteryRevealed(activity, now),
  );
}
