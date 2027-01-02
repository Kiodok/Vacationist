import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { dayjs } from './dayjs';
import { computeSettlements, isExpenseFullySettled, hasAnySettledSplit } from './settlements';
import { isActivityAutoCompleted, isActivityOngoing, isActivityHappeningNow } from './activityStatus';
import { combineLocalDeadline, splitLocalDeadline } from './votingDeadline';
import { isNegligible, roundCurrency } from './format';
import { isMysteryMaskedForUser } from './mysteryActivity';

describe('fast-check property-based verification (@vacationist/utils)', () => {
  it('computeSettlements conserves net balance and uses at most N-1 transfers', async () => {
    const userIds = ['u1', 'u2', 'u3', 'u4', 'u5'];
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -50_000, max: 50_000 }), { minLength: 2, maxLength: 5 }),
        (centsArr) => {
          // Force exact zero-sum balance across participants (like real expense splits).
          const sum = centsArr.reduce((a, b) => a + b, 0);
          const adjusted = [...centsArr];
          adjusted[0] = (adjusted[0] ?? 0) - sum;

          const balances = adjusted.map((cents, i) => ({
            user_id: userIds[i]!,
            net_balance: cents / 100,
          }));

          const transfers = computeSettlements(balances);

          // At most N - 1 transfers for N participants.
          expect(transfers.length).toBeLessThanOrEqual(balances.length - 1);

          // Every transfer has strictly positive amount and distinct endpoints.
          for (const tr of transfers) {
            expect(tr.amount).toBeGreaterThan(0);
            expect(tr.from).not.toBe(tr.to);
          }

          // Applying all transfers leaves every participant within negligible rounding tolerance.
          const after = new Map(balances.map((b) => [b.user_id, b.net_balance]));
          for (const tr of transfers) {
            after.set(tr.from, (after.get(tr.from) ?? 0) + tr.amount);
            after.set(tr.to, (after.get(tr.to) ?? 0) - tr.amount);
          }
          for (const [, rem] of after) {
            expect(Math.abs(rem)).toBeLessThanOrEqual(0.05);
          }

          // Total transferred matches total creditor balance (up to cent rounding).
          const totalCreditor = balances
            .filter((b) => !isNegligible(b.net_balance) && b.net_balance > 0)
            .reduce((acc, b) => acc + b.net_balance, 0);
          const totalTransferred = transfers.reduce((acc, t) => acc + t.amount, 0);
          expect(Math.abs(roundCurrency(totalTransferred - totalCreditor))).toBeLessThanOrEqual(0.05);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('isExpenseFullySettled implies hasAnySettledSplit iff a non-payer exists', async () => {
    const splitArb = fc.array(
      fc.record({
        user_id: fc.constantFrom('alice', 'bob', 'carol'),
        status: fc.constantFrom('open', 'settled'),
      }),
      { minLength: 0, maxLength: 6 },
    );
    await fc.assert(
      fc.property(splitArb, fc.constantFrom('alice', 'bob', 'carol'), (splits, paidBy) => {
        const fully = isExpenseFullySettled(splits, paidBy);
        const anySettled = hasAnySettledSplit(splits, paidBy);
        const hasNonPayer = splits.some((s) => s.user_id !== paidBy);

        if (splits.length === 0) {
          expect(fully).toBe(false);
          expect(anySettled).toBe(false);
        } else if (fully && hasNonPayer) {
          expect(anySettled).toBe(true);
        } else if (!hasNonPayer) {
          expect(fully).toBe(true);
          expect(anySettled).toBe(false);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('activity status helpers never disagree across overnight boundaries', async () => {
    const hhArb = fc.integer({ min: 0, max: 23 }).map((n) => String(n).padStart(2, '0'));
    const mmArb = fc.integer({ min: 0, max: 59 }).map((n) => String(n).padStart(2, '0'));
    const timeArb = fc.tuple(hhArb, mmArb).map(([h, m]) => `${h}:${m}`);
    const offsetMinArb = fc.integer({ min: -120, max: 24 * 60 + 180 });

    await fc.assert(
      fc.property(timeArb, timeArb, offsetMinArb, (start, end, offsetMin) => {
        const act = { activity_date: '2026-07-10', start_time: start, end_time: end };
        const now = dayjs('2026-07-10T00:00').add(offsetMin, 'minute');
        const ongoing = isActivityOngoing(act, now);
        const completed = isActivityAutoCompleted(act, now);
        const live = isActivityHappeningNow(act, now);

        // An activity cannot be simultaneously ongoing and auto-completed.
        expect(ongoing && completed).toBe(false);
        // Whenever it is ongoing (strictly inside (start, end)), it must also be live.
        if (ongoing) {
          expect(live).toBe(true);
        }
        // Whenever it is auto-completed, it must not be live.
        if (completed) {
          expect(live).toBe(false);
        }
      }),
      { numRuns: 400 },
    );
  });

  it('combineLocalDeadline/splitLocalDeadline round-trips valid dates and rejects overflow', async () => {
    const validDateArb = fc
      .integer({ min: Date.UTC(2024, 0, 1), max: Date.UTC(2030, 11, 31) })
      .map((ms) => {
        const d = new Date(ms);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      });
    const validTimeArb = fc
      .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
      .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);

    await fc.assert(
      fc.property(validDateArb, validTimeArb, (date, time) => {
        const iso = combineLocalDeadline(date, time);
        // DST spring-forward skipped wall-clock times legitimately return null on strict check.
        if (iso === null) return;
        const back = splitLocalDeadline(iso);
        expect(back.date).toBe(date);
        expect(back.time).toBe(time);
      }),
      { numRuns: 300 },
    );

    // Impossible dates always return null.
    const badDates = ['2026-02-29', '2026-02-30', '2026-04-31', '2026-06-31', '2026-09-31', '2026-11-31', '2026-13-01', '2026-00-10'];
    for (const d of badDates) {
      expect(combineLocalDeadline(d, '12:00')).toBeNull();
    }
  });

  it('isMysteryMaskedForUser returns false for creator, revealed, or non-mystery activities', async () => {
    await fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom('creator', 'bob'),
        fc.option(fc.constant('2026-07-01T12:00:00Z'), { nil: null }),
        fc.option(fc.constant('2026-07-10'), { nil: null }),
        fc.option(fc.constant('12:00'), { nil: null }),
        (isMystery, viewer, revealedAt, revealDate, revealTime) => {
          const masked = isMysteryMaskedForUser(
            {
              created_by: 'creator',
              is_mystery: isMystery,
              mystery_hint: null,
              mystery_revealed_at: revealedAt,
              mystery_reveal_date: revealDate,
              mystery_reveal_time: revealTime,
              activity_date: null,
              start_time: null,
            },
            viewer,
          );
          if (!isMystery || revealedAt !== null || viewer === 'creator') {
            expect(masked).toBe(false);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('fc.commands stateful model-based test verifies expense split lifecycle invariants', () => {
    interface SplitModel {
      exists: boolean;
      amount: number;
      splits: Map<string, { owed: number; status: 'open' | 'settled'; coveredBy: string | null }>;
    }
    const USERS = ['alice', 'bob', 'carol'] as const;

    const assertInvariants = (m: SplitModel) => {
      if (!m.exists) return;
      const total = [...m.splits.values()].reduce((acc, s) => acc + s.owed, 0);
      expect(total).toBe(m.amount);
      expect(m.splits.get('alice')?.status).toBe('settled');
      for (const s of m.splits.values()) {
        expect(s.owed).toBeGreaterThanOrEqual(0);
      }
      const balances = [...m.splits.entries()].map(([u, s]) => ({
        user_id: u,
        net_balance: u === 'alice' ? m.amount - s.owed : -s.owed,
      }));
      expect(computeSettlements(balances).length).toBeLessThanOrEqual(balances.length - 1);
      const anyOpenNonPayer = [...m.splits.entries()].some(([u, s]) => u !== 'alice' && s.status === 'open');
      expect(
        isExpenseFullySettled(
          [...m.splits.entries()].map(([u, s]) => ({ user_id: u, status: s.status })),
          'alice',
        ),
      ).toBe(!anyOpenNonPayer);
    };

    class SettleCmd implements fc.Command<SplitModel, SplitModel> {
      constructor(readonly user: string) {}
      check(m: Readonly<SplitModel>) {
        return m.exists && m.splits.get(this.user)?.status === 'open';
      }
      run(m: SplitModel, r: SplitModel) {
        const s = m.splits.get(this.user)!;
        s.status = 'settled';
        r.splits.get(this.user)!.status = 'settled';
        assertInvariants(r);
      }
      toString() {
        return `settle(${this.user})`;
      }
    }

    class UnsettleCmd implements fc.Command<SplitModel, SplitModel> {
      constructor(readonly user: string) {}
      check(m: Readonly<SplitModel>) {
        const s = m.splits.get(this.user);
        return m.exists && this.user !== 'alice' && s?.status === 'settled' && s.coveredBy === null;
      }
      run(m: SplitModel, r: SplitModel) {
        m.splits.get(this.user)!.status = 'open';
        r.splits.get(this.user)!.status = 'open';
        assertInvariants(r);
      }
      toString() {
        return `unsettle(${this.user})`;
      }
    }

    class CoverCmd implements fc.Command<SplitModel, SplitModel> {
      constructor(readonly coverer: string, readonly target: string) {}
      check(m: Readonly<SplitModel>) {
        if (!m.exists || this.coverer === this.target) return false;
        const t = m.splits.get(this.target);
        const c = m.splits.get(this.coverer);
        if (!t || !c || t.status !== 'open' || t.coveredBy !== null || c.coveredBy !== null) return false;
        // Cycle guard matching migration 20270102190000_fix_cover_split_cycle.sql.
        const targetCoversSomeone = [...m.splits.values()].some((s) => s.coveredBy === this.target);
        return !targetCoversSomeone;
      }
      run(m: SplitModel, r: SplitModel) {
        const apply = (st: SplitModel) => {
          const t = st.splits.get(this.target)!;
          const c = st.splits.get(this.coverer)!;
          c.owed += t.owed;
          c.status = this.coverer === 'alice' ? 'settled' : 'open';
          t.owed = 0;
          t.status = 'settled';
          t.coveredBy = this.coverer;
        };
        apply(m);
        apply(r);
        assertInvariants(r);
      }
      toString() {
        return `cover(${this.coverer} -> ${this.target})`;
      }
    }

    const cmds = [
      ...USERS.map((u) => fc.constant(new SettleCmd(u))),
      ...USERS.map((u) => fc.constant(new UnsettleCmd(u))),
      ...USERS.flatMap((c) => USERS.map((t) => fc.constant(new CoverCmd(c, t)))),
    ];

    const makeInit = (): SplitModel => ({
      exists: true,
      amount: 90,
      splits: new Map([
        ['alice', { owed: 30, status: 'settled', coveredBy: null }],
        ['bob', { owed: 30, status: 'open', coveredBy: null }],
        ['carol', { owed: 30, status: 'open', coveredBy: null }],
      ]),
    });

    fc.assert(
      fc.property(fc.commands(cmds, { maxCommands: 12 }), (seq) => {
        const model = makeInit();
        const real = makeInit();
        fc.modelRun(() => ({ model, real }), seq);
      }),
      { numRuns: 150 },
    );
  });
});
