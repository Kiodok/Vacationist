import { describe, it, expect } from 'vitest';
import { computeTripReadiness } from './tripReadiness';

describe('computeTripReadiness', () => {
  it('includes conditional 5th set_dates item when trip has no dates', () => {
    const res = computeTripReadiness({
      hasDates: false,
      memberCount: 1,
      accommodations: [],
      hasActivities: false,
      budgetPerPerson: null,
    });

    expect(res.totalCount).toBe(5);
    expect(res.completedCount).toBe(0);
    expect(res.percent).toBe(0);
    expect(res.isComplete).toBe(false);
    expect(res.items.map((i) => i.key)).toEqual([
      'invite_friends',
      'set_dates',
      'choose_accommodation',
      'add_activities',
      'set_budget',
    ]);
  });

  it('uses only the 4 core items once dates are set', () => {
    const res = computeTripReadiness({
      hasDates: true,
      memberCount: 3,
      accommodations: [{ status: 'booked', deleted_at: null }],
      hasActivities: true,
      budgetPerPerson: 500,
    });

    expect(res.totalCount).toBe(4);
    expect(res.completedCount).toBe(4);
    expect(res.percent).toBe(100);
    expect(res.isComplete).toBe(true);
  });

  it('counts only booked, reserved, or completed non-deleted accommodations', () => {
    const suggestedOnly = computeTripReadiness({
      hasDates: true,
      memberCount: 2,
      accommodations: [
        { status: 'suggested', deleted_at: null },
        { status: 'requested', deleted_at: null },
        { status: 'booked', deleted_at: '2026-06-01T00:00:00Z' },
      ],
      hasActivities: false,
      budgetPerPerson: 0,
    });

    expect(suggestedOnly.items.find((i) => i.key === 'choose_accommodation')?.completed).toBe(false);
    expect(suggestedOnly.items.find((i) => i.key === 'set_budget')?.completed).toBe(false);
    expect(suggestedOnly.items.find((i) => i.key === 'invite_friends')?.completed).toBe(true);
    expect(suggestedOnly.completedCount).toBe(1);
    expect(suggestedOnly.percent).toBe(25);

    const reserved = computeTripReadiness({
      hasDates: true,
      memberCount: 1,
      accommodations: [{ status: 'reserved', deleted_at: null }],
      hasActivities: false,
      budgetPerPerson: null,
    });
    expect(reserved.items.find((i) => i.key === 'choose_accommodation')?.completed).toBe(true);
  });
});
