import type { Accommodation } from '@vacationist/types';

export type ReadinessItemKey =
  | 'set_dates'
  | 'invite_friends'
  | 'choose_accommodation'
  | 'add_activities'
  | 'set_budget';

export interface TripReadinessInput {
  hasDates: boolean;
  memberCount: number;
  accommodations: Pick<Accommodation, 'status' | 'deleted_at'>[];
  hasActivities: boolean;
  budgetPerPerson: number | null;
}

export interface TripReadinessItem {
  key: ReadinessItemKey;
  completed: boolean;
}

export interface TripReadinessResult {
  items: TripReadinessItem[];
  completedCount: number;
  totalCount: number;
  percent: number;
  isComplete: boolean;
}

const CHOSEN_ACCOMMODATION_STATUSES = new Set<Accommodation['status']>([
  'booked',
  'reserved',
  'completed',
]);

/**
 * Computes the Trip Overview readiness checklist progress.
 *
 * Includes the 4 core items (invite friends, choose accommodation, add
 * activities, set a budget), plus a conditional 5th item ("set_dates") while a
 * No-Date Dream Draft has not yet locked in its start/end dates.
 */
export function computeTripReadiness(input: TripReadinessInput): TripReadinessResult {
  const items: TripReadinessItem[] = [
    { key: 'invite_friends', completed: input.memberCount > 1 },
  ];

  if (!input.hasDates) {
    items.push({ key: 'set_dates', completed: false });
  }

  const hasChosenAccommodation = input.accommodations.some(
    (a) => !a.deleted_at && CHOSEN_ACCOMMODATION_STATUSES.has(a.status),
  );

  items.push(
    { key: 'choose_accommodation', completed: hasChosenAccommodation },
    { key: 'add_activities', completed: input.hasActivities },
    { key: 'set_budget', completed: input.budgetPerPerson != null && input.budgetPerPerson > 0 },
  );

  const completedCount = items.filter((item) => item.completed).length;
  const totalCount = items.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    items,
    completedCount,
    totalCount,
    percent,
    isComplete: completedCount === totalCount,
  };
}
