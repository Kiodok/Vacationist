import { describe, it, expect } from 'vitest';
import { computeTripCostSummary, computeBudgetProgress, computeMyCostShares, computeBudgetByYear, type CostSummaryRow, type MyCostShareRow, type BudgetTripInput } from './costSummary';

function row(source: string, amount: number, currency = 'EUR'): CostSummaryRow {
  return { source, amount, currency };
}

// v1.34.0 items 7/8: the RPC (get_trip_cost_summary) is deliberately "dumb" — all the real
// combination logic (category-level precedence, multi-currency conversion) lives here, so it
// can be exhaustively unit tested. Back-thinking = failure modes visible from today's data;
// forward-thinking = failure modes this must not introduce as the app evolves.
describe('computeTripCostSummary', () => {
  it('returns all-zero totals for an empty trip, never NaN/undefined', () => {
    const result = computeTripCostSummary([], {}, 'EUR');
    expect(result).toEqual({
      total: 0,
      byCategory: { base: 0, transfer: 0, expenses: 0 },
      excludedSourceCount: 0,
    });
  });

  describe('base/transfer are additive (v1.39.2 — precedence replaced by the RPC\'s per-row related_id exclusion)', () => {
    it('accommodation entity sum (base) and expense_accommodation (expenses) are both counted, in their own buckets', () => {
      const result = computeTripCostSummary(
        [row('accommodation', 900), row('expense_accommodation', 400)],
        {},
        'EUR',
      );
      // Pre-v1.39.2 this asserted total === 900 (expense suppressed by category-level
      // precedence). That heuristic is gone: get_trip_cost_summary itself now excludes an
      // accommodation row the moment a live expense is linked to it via related_id, so by the
      // time rows reach this pure function, an unlinked accommodation row and an unrelated
      // accommodation-category expense are two genuinely separate costs and must both count —
      // the entity sum stays in `base`, the expense bucket is additive into `expenses`.
      expect(result.byCategory.base).toBe(900);
      expect(result.byCategory.expenses).toBe(400);
      expect(result.total).toBe(1300);
    });

    it('falls back to the expense bucket when the entity sum is exactly 0 (no priced/booked entities yet)', () => {
      const result = computeTripCostSummary([row('expense_transport', 250)], {}, 'EUR');
      expect(result.byCategory.transfer).toBe(0);
      expect(result.byCategory.expenses).toBe(250);
      expect(result.total).toBe(250);
    });

    it('sums multiple entity sources within one category, all additive with the expense bucket (transfer = flights + rentals; public transport is excluded entirely)', () => {
      const result = computeTripCostSummary(
        [
          row('transfer_flight', 300),
          row('transfer_rental', 100),
          row('transfer_public_transport', 50),
          row('expense_transport', 999),
        ],
        {},
        'EUR',
      );
      // transfer_public_transport (2026-10-03 follow-up) is excluded the same way `activity`
      // is — see computeTripCostSummary's doc comment — so it contributes nothing here even
      // though it's a real row; only flights + rentals sum into `transfer`.
      expect(result.byCategory.transfer).toBe(400);
      expect(result.byCategory.expenses).toBe(999);
      expect(result.total).toBe(1399);
    });

    it("'manual' and 'shopping' expense rows always add, regardless of any other category's entity sum", () => {
      const result = computeTripCostSummary(
        [
          row('accommodation', 900), // base fully priced — its own fallback must not fire
          row('expense_manual', 40),
          row('expense_shopping', 15),
        ],
        {},
        'EUR',
      );
      expect(result.byCategory.expenses).toBe(55);
      expect(result.total).toBe(955);
    });

    it('expense_activity is additive like any other expense source, with no entity to suppress it', () => {
      const result = computeTripCostSummary(
        [
          row('accommodation', 900), // base priced — unrelated to the expenses bucket below
          row('expense_transport', 120),
          row('expense_activity', 30), // activity.cost_estimate is never summed, so this just adds
        ],
        {},
        'EUR',
      );
      expect(result.byCategory.base).toBe(900);
      expect(result.byCategory.transfer).toBe(0);
      expect(result.byCategory.expenses).toBe(150);
      expect(result.total).toBe(1050);
    });
  });

  describe('activity.cost_estimate is never summed (it is a rough estimate, not a committed cost)', () => {
    it('an activity entity row contributes to no bucket', () => {
      const result = computeTripCostSummary([row('activity', 500)], {}, 'EUR');
      expect(result.total).toBe(0);
      expect(result.byCategory).toEqual({ base: 0, transfer: 0, expenses: 0 });
    });

    it('a real expense_activity (an actual recorded expense) still counts, same as expense_manual', () => {
      const result = computeTripCostSummary(
        [row('activity', 500), row('expense_activity', 45)],
        {},
        'EUR',
      );
      expect(result.byCategory.expenses).toBe(45);
      expect(result.total).toBe(45);
    });
  });

  // v1.39.0 item 8: the RPC emits `'expense_' || related_type`, so each new expense category arrives
  // as its own source string. They have no entity counterpart, so — like manual/shopping — they must
  // ALWAYS count. Regression guard: the additive bucket used to be a hardcoded manual+shopping pair,
  // which would have silently dropped every new category from the trip total.
  describe('expense categories with no entity counterpart (v1.39.0)', () => {
    const NEW_CATEGORY_SOURCES = [
      'expense_food_drink',
      'expense_groceries',
      'expense_fuel_parking',
      'expense_tickets_entry',
      'expense_health',
      'expense_souvenirs',
    ];

    it.each(NEW_CATEGORY_SOURCES)('%s is additive into the expenses total', (source) => {
      const result = computeTripCostSummary([row(source, 60)], {}, 'EUR');
      expect(result.byCategory.expenses).toBe(60);
      expect(result.total).toBe(60);
    });

    it('stays additive even when every entity-backed category is fully priced', () => {
      const result = computeTripCostSummary(
        [
          row('accommodation', 900),
          row('transfer_flight', 200),
          row('activity', 100), // ignored — cost_estimate never contributes
          row('expense_food_drink', 80),
          row('expense_souvenirs', 20),
        ],
        {},
        'EUR',
      );
      expect(result.byCategory.expenses).toBe(100);
      expect(result.total).toBe(1200);
    });

    it('does not let a new category suppress or double-count an entity fallback', () => {
      const result = computeTripCostSummary(
        [row('expense_food_drink', 50), row('expense_transport', 120)], // transfer unpriced -> fallback fires once
        {},
        'EUR',
      );
      expect(result.byCategory.expenses).toBe(170);
      expect(result.total).toBe(170);
    });

    it('converts a new category from a foreign currency like any other expense source', () => {
      const result = computeTripCostSummary([row('expense_groceries', 110, 'USD')], { EUR: 1, USD: 1.1 }, 'EUR');
      expect(result.byCategory.expenses).toBeCloseTo(100, 5);
    });
  });

  describe('multi-currency conversion', () => {
    const EUR_USD_RATES = { EUR: 1, USD: 1.1 }; // exchange_rates semantics: value of 1 EUR in `currency`

    it('converts a non-base-currency row into baseCurrency before summing', () => {
      // 110 USD -> 100 EUR
      const result = computeTripCostSummary([row('transfer_rental', 110, 'USD')], EUR_USD_RATES, 'EUR');
      expect(result.byCategory.transfer).toBe(100);
    });

    it('does not touch the rate map at all for a row already in baseCurrency (no rounding drift from an unconditional multiply)', () => {
      // An empty rate map would make any conversion throw a lookup miss — proves this path
      // short-circuits before ever consulting `rates`.
      const result = computeTripCostSummary([row('transfer_rental', 100, 'EUR')], {}, 'EUR');
      expect(result.byCategory.transfer).toBe(100);
    });

    it('sums two transfer rows in different currencies correctly', () => {
      // 110 USD -> 100 EUR, plus a 200 EUR rental -> 300 EUR total
      const result = computeTripCostSummary(
        [row('transfer_flight', 110, 'USD'), row('transfer_rental', 200, 'EUR')],
        EUR_USD_RATES,
        'EUR',
      );
      expect(result.byCategory.transfer).toBe(300);
    });

    it('excludes a row whose currency has no rate entry, rather than throwing or coercing it to 0', () => {
      const result = computeTripCostSummary(
        [row('transfer_rental', 100, 'EUR'), row('transfer_flight', 50, 'BAM')],
        EUR_USD_RATES, // no BAM entry
        'EUR',
      );
      expect(result.byCategory.transfer).toBe(100); // the EUR row still counts
      expect(result.excludedSourceCount).toBe(1);
    });

    it('excludes every non-base-currency row when baseCurrency itself has no rate entry', () => {
      const result = computeTripCostSummary([row('transfer_rental', 100, 'USD')], { USD: 1.1 }, 'EUR');
      expect(result.byCategory.transfer).toBe(0);
      expect(result.excludedSourceCount).toBe(1);
    });

    it('sums many small multi-currency rows to the expected total', () => {
      // 7 rows across 3 currencies — a real aggregation, not a single hand-picked pair. The
      // transfer_public_transport rows are included to confirm they're excluded entirely
      // (2026-10-03 follow-up), not just one contributing currency among several.
      const rates = { EUR: 1, USD: 1.1, GBP: 0.85 };
      const rows: CostSummaryRow[] = [
        row('transfer_flight', 110, 'USD'), // -> 100
        row('transfer_flight', 55, 'USD'), // -> 50
        row('transfer_rental', 85, 'GBP'), // -> 100
        row('transfer_rental', 42.5, 'GBP'), // -> 50
        row('transfer_public_transport', 20, 'EUR'), // excluded
        row('transfer_public_transport', 30, 'EUR'), // excluded
        row('transfer_public_transport', 10.5, 'EUR'), // excluded
      ];
      const result = computeTripCostSummary(rows, rates, 'EUR');
      expect(result.byCategory.transfer).toBeCloseTo(300, 2);
    });
  });

  it('does not crash on an unrecognized source — it converts safely but contributes to no category until this function is updated for it (forward-compat for a future new source)', () => {
    const result = computeTripCostSummary([row('future_source', 100), row('accommodation', 50)], {}, 'EUR');
    expect(result.byCategory.base).toBe(50);
    expect(result.total).toBe(50); // the unrecognized source's amount is simply not counted anywhere
  });

  it('a flight with zero assigned passengers (amount already pre-multiplied to 0 by the RPC) contributes nothing, not NaN', () => {
    const result = computeTripCostSummary([row('transfer_flight', 0)], {}, 'EUR');
    expect(result.byCategory.transfer).toBe(0);
    expect(result.total).toBe(0);
  });
});

describe('computeBudgetProgress', () => {
  it('omits budget comparison entirely when budgetPerPerson is null — never divides by it', () => {
    const result = computeBudgetProgress(500, null, 4);
    expect(result.hasBudget).toBe(false);
    expect(result.perPerson).toBe(125);
    // percent/clampedPercent are defined but must not be trusted by the caller when hasBudget
    // is false — asserting they're inert zeroes, not leftover garbage from a stale calculation.
    expect(result.percent).toBe(0);
    expect(result.clampedPercent).toBe(0);
  });

  it('per-person equals the group total exactly at memberCount = 1 (no rounding artifact from dividing by 1)', () => {
    const result = computeBudgetProgress(742.5, 1000, 1);
    expect(result.perPerson).toBe(742.5);
  });

  it('never divides by zero when memberCount is 0 (defensive — should not occur in practice, the organizer is always a member)', () => {
    const result = computeBudgetProgress(500, 100, 0);
    expect(result.perPerson).toBe(500);
    expect(Number.isFinite(result.perPerson)).toBe(true);
  });

  it('clamps an over-budget percent to 100 for the bar, while the raw percent keeps reading e.g. 134% for display text', () => {
    // total 670, budget 500 (100/person * 5 members) -> 134%
    const result = computeBudgetProgress(670, 100, 5);
    expect(result.percent).toBeCloseTo(134, 5);
    expect(result.clampedPercent).toBe(100);
  });

  it('reports exactly 100% (not 99.999...) when total equals the budget exactly', () => {
    const result = computeBudgetProgress(500, 125, 4);
    expect(result.percent).toBe(100);
    expect(result.clampedPercent).toBe(100);
  });

  it('reports 0% for a trip with no costs yet but a real budget', () => {
    const result = computeBudgetProgress(0, 100, 4);
    expect(result.percent).toBe(0);
    expect(result.clampedPercent).toBe(0);
  });
});

function shareRow(overrides: Partial<MyCostShareRow>): MyCostShareRow {
  return {
    trip_id: 'trip-1',
    trip_title: 'Croatia',
    start_date: '2026-06-01',
    member_count: 4,
    source: 'accommodation',
    currency: 'EUR',
    amount: 100,
    is_mine: null,
    related_type: null,
    ...overrides,
  };
}

// v1.34.0 item 2: the global Analytics tab's per-trip "my share" figure. Back-thinking catch:
// a uniform amount/memberCount split is WRONG for flights specifically (a flight has its own
// passenger list, unrelated to the whole trip's member count) — these tests exist because that
// mistake would have shipped silently (it "looks" reasonable) without them.
describe('computeMyCostShares', () => {
  it('returns nothing for no rows', () => {
    const result = computeMyCostShares([], {}, 'EUR');
    expect(result).toEqual({ trips: [], totalByYear: {}, total: 0, excludedSourceCount: 0 });
  });

  describe('flight passenger gating', () => {
    it('counts the full price_per_person when the caller IS an assigned passenger on that flight', () => {
      const result = computeMyCostShares(
        [shareRow({ source: 'transfer_flight', amount: 250, is_mine: true, member_count: 6 })],
        {},
        'EUR',
      );
      // NOT divided by member_count (6) — a flight's price_per_person is already per-person.
      expect(result.trips[0].share).toBe(250);
    });

    it('counts ZERO for a flight the caller is NOT an assigned passenger on — never price_per_person/memberCount either', () => {
      const result = computeMyCostShares(
        [shareRow({ source: 'transfer_flight', amount: 250, is_mine: false, member_count: 6 })],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(0);
    });

    it('a trip with two flights charges only the one the caller actually flew', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', source: 'transfer_flight', amount: 200, is_mine: true }),
          shareRow({ trip_id: 't1', source: 'transfer_flight', amount: 300, is_mine: false }),
        ],
        {},
        'EUR',
      );
      expect(result.trips).toHaveLength(1);
      expect(result.trips[0].share).toBe(200);
    });
  });

  // v1.34.1 task 4: public transport now follows the same passenger-or-ticket gating as flights
  // (one row per entry, price counts in full or not at all) — it is NOT an even split any more.
  describe('public transport is never part of the analysis (2026-10-03 follow-up)', () => {
    it('counts ZERO regardless of is_mine — its own price never contributes, unlike a flight', () => {
      const resultMine = computeMyCostShares(
        [shareRow({ source: 'transfer_public_transport', amount: 60, is_mine: true, member_count: 5 })],
        {},
        'EUR',
      );
      expect(resultMine.trips[0].share).toBe(0);

      const resultNotMine = computeMyCostShares(
        [shareRow({ source: 'transfer_public_transport', amount: 60, is_mine: false, member_count: 5 })],
        {},
        'EUR',
      );
      expect(resultNotMine.trips[0].share).toBe(0);
    });
  });

  describe('even-split categories', () => {
    it('at member_count = 1 (solo trip), the share equals the full amount — no accidental divide-by-1 artifact', () => {
      const result = computeMyCostShares([shareRow({ source: 'accommodation', amount: 742.5, member_count: 1 })], {}, 'EUR');
      expect(result.trips[0].share).toBe(742.5);
    });

    it('divides a non-integer split sensibly (100 / 3), not truncated', () => {
      const result = computeMyCostShares([shareRow({ source: 'accommodation', amount: 100, member_count: 3 })], {}, 'EUR');
      expect(result.trips[0].share).toBeCloseTo(33.333, 2);
    });

    it('sums multiple even-split rows before dividing once by member_count, not per-row', () => {
      // 100 (accommodation) + 40 (rental) = 140, / 4 members = 35 each. The activity row is
      // ignored — cost_estimate never contributes.
      const result = computeMyCostShares(
        [
          shareRow({ source: 'accommodation', amount: 100, member_count: 4 }),
          shareRow({ source: 'transfer_rental', amount: 40, member_count: 4 }),
          shareRow({ source: 'activity', amount: 20, member_count: 4 }),
        ],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(35);
    });
  });

  it('passes a manual expense_owed_by_me row through as-is — a debt figure, never re-derived or divided', () => {
    const result = computeMyCostShares(
      [shareRow({ source: 'expense_owed_by_me', related_type: 'manual', amount: 87.5, member_count: 10 })],
      {},
      'EUR',
    );
    expect(result.trips[0].share).toBe(87.5);
  });

  it.each(['food_drink', 'groceries', 'fuel_parking', 'tickets_entry', 'health', 'souvenirs'])(
    'a %s expense_owed_by_me row is additive like manual — new categories have no entity to defer to',
    (relatedType) => {
      // Handled by the switch's `default` branch, deliberately not by explicit cases: a future
      // category is additive by default, which is the only safe direction to fail in.
      const result = computeMyCostShares(
        [shareRow({ source: 'expense_owed_by_me', related_type: relatedType, amount: 33, member_count: 4 })],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(33);
    },
  );

  it('a null related_type on an expense_owed_by_me row is treated as manual (always counts)', () => {
    const result = computeMyCostShares(
      [shareRow({ source: 'expense_owed_by_me', related_type: null, amount: 42, member_count: 4 })],
      {},
      'EUR',
    );
    expect(result.trips[0].share).toBe(42);
  });

  it('combines flight + expense + even-split contributions correctly in one trip', () => {
    const result = computeMyCostShares(
      [
        shareRow({ source: 'transfer_flight', amount: 150, is_mine: true, member_count: 4 }),
        shareRow({ source: 'expense_owed_by_me', related_type: 'manual', amount: 30, member_count: 4 }),
        shareRow({ source: 'accommodation', amount: 200, member_count: 4 }), // -> 50/person
      ],
      {},
      'EUR',
    );
    expect(result.trips[0].share).toBe(150 + 30 + 50);
  });

  // v1.39.2: accommodation/transport expense debt is now always additive — the precedence that
  // used to suppress it here was replaced by get_my_trip_cost_shares excluding a SPECIFIC linked
  // entity row at the source (via expenses.related_id), which this pure function has no way to
  // see (by the time a row reaches here, it's already a genuinely separate, unlinked cost).
  describe('accommodation/transport expense debt is additive (precedence replaced by the RPC\'s related_id exclusion)', () => {
    it('adds my expense_accommodation debt even when the trip has a priced accommodation entity', () => {
      const result = computeMyCostShares(
        [
          shareRow({ source: 'accommodation', amount: 900, member_count: 4 }), // -> 225/person
          shareRow({ source: 'expense_owed_by_me', related_type: 'accommodation', amount: 225, member_count: 4 }),
        ],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(225 + 225);
    });

    it('uses my expense_accommodation debt when nothing is priced at the entity level', () => {
      const result = computeMyCostShares(
        [shareRow({ source: 'expense_owed_by_me', related_type: 'accommodation', amount: 180, member_count: 4 })],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(180);
    });

    it('a priced flight the caller is NOT on (someone else is) does not suppress my expense_transport debt', () => {
      const result = computeMyCostShares(
        [
          // RPC only emits this row because the flight has >=1 participant; is_mine=false = not me.
          shareRow({ source: 'transfer_flight', amount: 400, is_mine: false, member_count: 4 }),
          shareRow({ source: 'expense_owed_by_me', related_type: 'transport', amount: 60, member_count: 4 }),
        ],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(60); // flight isn't mine (0) + the transport expense, additive
    });

    it('does NOT suppress the transport fallback when no transfer entity is priced (zero-participant flights are omitted by the RPC)', () => {
      const result = computeMyCostShares(
        [shareRow({ source: 'expense_owed_by_me', related_type: 'transport', amount: 60, member_count: 1 })],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(60);
    });

    it('a €0 / comped entity does not suppress its expense fallback (amount must be > 0, mirroring computeTripCostSummary)', () => {
      const result = computeMyCostShares(
        [
          shareRow({ source: 'accommodation', amount: 0, member_count: 1 }),
          shareRow({ source: 'expense_owed_by_me', related_type: 'accommodation', amount: 120, member_count: 1 }),
        ],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(120);
    });

    it('accommodation/transport/activity debt are all additive, with no entity-presence fallback left for any of them', () => {
      const result = computeMyCostShares(
        [
          shareRow({ source: 'accommodation', amount: 800, member_count: 4 }), // -> 200/person
          shareRow({ source: 'expense_owed_by_me', related_type: 'accommodation', amount: 200, member_count: 4 }), // additive
          shareRow({ source: 'expense_owed_by_me', related_type: 'activity', amount: 35, member_count: 4 }), // always additive — no activity entity sum exists to guard against
          shareRow({ source: 'expense_owed_by_me', related_type: 'shopping', amount: 12, member_count: 4 }), // always kept
        ],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(200 + 200 + 35 + 12);
    });

    it('an accommodation entity priced in a rate-less currency is excluded from the sum, but no longer suppresses the expense debt', () => {
      const result = computeMyCostShares(
        [
          shareRow({ source: 'accommodation', amount: 500, currency: 'BAM', member_count: 2 }), // excluded from the sum
          shareRow({ source: 'expense_owed_by_me', related_type: 'accommodation', amount: 250, currency: 'EUR', member_count: 2 }),
        ],
        { EUR: 1 }, // no BAM rate
        'EUR',
      );
      expect(result.trips[0].share).toBe(250); // accommodation row excluded (unconvertible), expense debt still counts
      expect(result.excludedSourceCount).toBe(1);
    });

    it('counts one unconvertible currency once per trip, not once per expense related_type row', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', source: 'expense_owed_by_me', related_type: 'accommodation', amount: 100, currency: 'BAM', member_count: 1 }),
          shareRow({ trip_id: 't1', source: 'expense_owed_by_me', related_type: 'transport', amount: 50, currency: 'BAM', member_count: 1 }),
          shareRow({ trip_id: 't1', source: 'expense_owed_by_me', related_type: 'manual', amount: 25, currency: 'BAM', member_count: 1 }),
        ],
        { EUR: 1 }, // no BAM rate
        'EUR',
      );
      expect(result.excludedSourceCount).toBe(1); // one currency (BAM) unconvertible for this trip, not 3
    });
  });

  describe('rounding & sub-total reconciliation', () => {
    it('rounds each trip share to 2 decimals', () => {
      const result = computeMyCostShares(
        [shareRow({ source: 'accommodation', amount: 100, member_count: 3 })],
        {},
        'EUR',
      );
      expect(result.trips[0].share).toBe(33.33);
    });

    it('the year header equals the sum of that year\'s visible (rounded) trip rows', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', start_date: '2026-01-01', source: 'accommodation', amount: 100, member_count: 3 }),
          shareRow({ trip_id: 't2', start_date: '2026-07-01', source: 'accommodation', amount: 100, member_count: 3 }),
        ],
        {},
        'EUR',
      );
      const rowsSum = result.trips.reduce((s, t) => s + t.share, 0);
      expect(result.totalByYear[2026]).toBe(rowsSum); // 33.33 + 33.33 = 66.66, not 66.67
      expect(result.totalByYear[2026]).toBe(66.66);
    });

    it('a non-mine gated row in a rate-less currency does NOT inflate excludedSourceCount', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', source: 'transfer_flight', amount: 300, currency: 'BAM', is_mine: false, member_count: 4 }),
          shareRow({ trip_id: 't1', source: 'accommodation', amount: 100, currency: 'EUR', member_count: 4 }),
        ],
        { EUR: 1 }, // no BAM rate
        'EUR',
      );
      expect(result.excludedSourceCount).toBe(0); // the flight isn't mine — its missing rate is irrelevant
      expect(result.trips[0].share).toBe(25);
    });
  });

  describe('year bucketing', () => {
    it('groups by the trip start_date year', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', start_date: '2026-06-01', source: 'accommodation', amount: 100, member_count: 1 }),
          shareRow({ trip_id: 't2', start_date: '2027-01-15', source: 'accommodation', amount: 200, member_count: 1 }),
        ],
        {},
        'EUR',
      );
      expect(result.totalByYear).toEqual({ 2026: 100, 2027: 200 });
    });

    it('a trip starting in December buckets to that December\'s year, not the year its (unreturned) end date might fall in', () => {
      const result = computeMyCostShares(
        [shareRow({ trip_id: 't1', start_date: '2026-12-30', source: 'accommodation', amount: 100, member_count: 1 })],
        {},
        'EUR',
      );
      expect(result.trips[0].year).toBe(2026);
    });

    it('two trips in the same year sum into one year bucket', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', start_date: '2026-03-01', source: 'accommodation', amount: 100, member_count: 1 }),
          shareRow({ trip_id: 't2', start_date: '2026-09-01', source: 'accommodation', amount: 50, member_count: 1 }),
        ],
        {},
        'EUR',
      );
      expect(result.totalByYear).toEqual({ 2026: 150 });
    });
  });

  it('the grand total equals the sum of every trip\'s share regardless of how many years exist (independent of year-grouping/UI collapse state)', () => {
    const result = computeMyCostShares(
      [
        shareRow({ trip_id: 't1', start_date: '2025-01-01', source: 'accommodation', amount: 100, member_count: 1 }),
        shareRow({ trip_id: 't2', start_date: '2026-01-01', source: 'accommodation', amount: 200, member_count: 1 }),
        shareRow({ trip_id: 't3', start_date: '2027-01-01', source: 'accommodation', amount: 300, member_count: 1 }),
      ],
      {},
      'EUR',
    );
    expect(result.total).toBe(600);
    expect(Object.values(result.totalByYear).reduce((a, b) => a + b, 0)).toBe(600);
  });

  describe('currency conversion', () => {
    it('converts a non-display-currency row before applying even-split division', () => {
      // 110 USD -> 100 EUR, then / 2 members = 50 EUR
      const result = computeMyCostShares(
        [shareRow({ source: 'accommodation', amount: 110, currency: 'USD', member_count: 2 })],
        { EUR: 1, USD: 1.1 },
        'EUR',
      );
      expect(result.trips[0].share).toBe(50);
    });

    it('excludes a row with no rate entry rather than crashing or coercing to 0 silently in the total', () => {
      const result = computeMyCostShares(
        [
          shareRow({ trip_id: 't1', source: 'accommodation', amount: 100, currency: 'EUR', member_count: 1 }),
          shareRow({ trip_id: 't1', source: 'transfer_rental', amount: 50, currency: 'BAM', member_count: 1 }),
        ],
        { EUR: 1 }, // no BAM entry
        'EUR',
      );
      expect(result.trips[0].share).toBe(100); // BAM row silently excluded
      expect(result.excludedSourceCount).toBe(1);
    });
  });

  it('does not crash when displayCurrency has no rate entry at all (e.g. an unset/invalid preferred currency) — every row is safely excluded instead', () => {
    const result = computeMyCostShares([shareRow({ source: 'accommodation', amount: 100, currency: 'USD' })], { USD: 1.1 }, '');
    expect(result.trips[0].share).toBe(0);
    expect(result.excludedSourceCount).toBe(1);
  });
});

function budgetTrip(overrides: Partial<BudgetTripInput>): BudgetTripInput {
  return {
    start_date: '2026-06-01',
    budget_per_person: 500,
    base_currency: 'EUR',
    ...overrides,
  };
}

// v1.39.9: the global Analytics tab's estimated-budget annotation, totalled per year. Reads off
// the plain ['trips'] list (not the cost-share RPC rows), independent of computeMyCostShares.
describe('computeBudgetByYear', () => {
  it('returns an empty object for no trips', () => {
    expect(computeBudgetByYear([], {}, 'EUR')).toEqual({});
  });

  it('skips a trip with no budget set — never counted as 0', () => {
    const result = computeBudgetByYear([budgetTrip({ budget_per_person: null })], {}, 'EUR');
    expect(result).toEqual({});
  });

  it('a year where every trip is unbudgeted has no key at all, not 0', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: '2026-03-01', budget_per_person: null }),
        budgetTrip({ start_date: '2026-09-01', budget_per_person: null }),
      ],
      {},
      'EUR',
    );
    expect(Object.keys(result)).toHaveLength(0);
  });

  it('sums multiple budgeted trips within the same year', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: '2026-03-01', budget_per_person: 500 }),
        budgetTrip({ start_date: '2026-09-01', budget_per_person: 300 }),
      ],
      {},
      'EUR',
    );
    expect(result).toEqual({ 2026: 800 });
  });

  it('keeps different years separate', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: '2026-03-01', budget_per_person: 500 }),
        budgetTrip({ start_date: '2027-01-15', budget_per_person: 300 }),
      ],
      {},
      'EUR',
    );
    expect(result).toEqual({ 2026: 500, 2027: 300 });
  });

  it('takes the year from start_date, not from any other field', () => {
    const result = computeBudgetByYear([budgetTrip({ start_date: '2029-12-31', budget_per_person: 100 })], {}, 'EUR');
    expect(result).toEqual({ 2029: 100 });
  });

  it('converts a trip budgeted in a non-display base_currency', () => {
    // 110 USD -> 100 EUR
    const result = computeBudgetByYear(
      [budgetTrip({ budget_per_person: 110, base_currency: 'USD' })],
      { EUR: 1, USD: 1.1 },
      'EUR',
    );
    expect(result).toEqual({ 2026: 100 });
  });

  it('drops a trip whose base_currency has no rate entry, but still counts the others in the same year', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: '2026-03-01', budget_per_person: 500, base_currency: 'EUR' }),
        budgetTrip({ start_date: '2026-09-01', budget_per_person: 50, base_currency: 'BAM' }), // no rate entry
      ],
      { EUR: 1 },
      'EUR',
    );
    expect(result).toEqual({ 2026: 500 });
  });

  it('rounds each year total', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: '2026-03-01', budget_per_person: 33.333 }),
        budgetTrip({ start_date: '2026-09-01', budget_per_person: 33.333 }),
      ],
      {},
      'EUR',
    );
    expect(result[2026]).toBeCloseTo(66.67, 2);
  });

  it('skips undated dream drafts in the year-keyed budget map', () => {
    const result = computeBudgetByYear(
      [
        budgetTrip({ start_date: null, budget_per_person: 400 }),
        budgetTrip({ start_date: '2026-05-01', budget_per_person: 200 }),
      ],
      {},
      'EUR',
    );
    expect(result).toEqual({ 2026: 200 });
  });
});

describe('computeMyCostShares undated dream drafts', () => {
  it('assigns year null and includes undated trip in total without polluting totalByYear', () => {
    const result = computeMyCostShares(
      [
        shareRow({ trip_id: 'dated', start_date: '2026-06-01', source: 'accommodation', amount: 100, member_count: 1 }),
        shareRow({ trip_id: 'draft', start_date: null, source: 'accommodation', amount: 50, member_count: 1 }),
      ],
      {},
      'EUR',
    );
    expect(result.totalByYear).toEqual({ 2026: 100 });
    expect(result.total).toBe(150);
    expect(result.trips.find((t) => t.tripId === 'draft')?.year).toBeNull();
  });
});
