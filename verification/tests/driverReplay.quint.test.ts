import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defineDriver, run, stateCheck } from '@firfi/quint-connect';
import { ITFBigInt } from '@firfi/quint-connect/zod';
import { z } from 'zod';
import {
  computeSettlements,
  hasAnySettledSplit,
  isExpenseFullySettled,
} from '../../packages/utils/src/settlements';

const USERS = ['alice', 'bob', 'carol'] as const;
const PAID_BY = 'alice';

interface SplitRow {
  owed: number;
  status: 'open' | 'settled';
  coveredBy: string;
  originalAmount: number;
  exists: boolean;
}

interface MirrorState {
  expenseExists: boolean;
  expenseAmount: number;
  receiptsCount: number;
  splits: Record<string, SplitRow>;
}

const emptySplit = (): SplitRow => ({
  owed: 0,
  status: 'open',
  coveredBy: '',
  originalAmount: 0,
  exists: false,
});

const rawSplitSchema = z.object({
  owed: z.union([z.bigint(), z.number()]),
  status: z.string(),
  coveredBy: z.string(),
  originalAmount: z.union([z.bigint(), z.number()]),
  exists: z.boolean(),
});

const rawSpecStateSchema = z.object({
  expenseExists: z.boolean(),
  expenseAmount: z.union([z.bigint(), z.number()]),
  receiptsCount: z.union([z.bigint(), z.number()]),
  splits: z.map(z.string(), rawSplitSchema),
});

function toNum(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

function deserializeSpecState(raw: unknown): MirrorState {
  const parsed = rawSpecStateSchema.parse(raw);
  const splits: Record<string, SplitRow> = {};
  for (const [user, row] of parsed.splits.entries()) {
    splits[user] = {
      owed: toNum(row.owed),
      status: row.status === 'settled' ? 'settled' : 'open',
      coveredBy: row.coveredBy,
      originalAmount: toNum(row.originalAmount),
      exists: row.exists,
    };
  }
  return {
    expenseExists: parsed.expenseExists,
    expenseAmount: toNum(parsed.expenseAmount),
    receiptsCount: toNum(parsed.receiptsCount),
    splits,
  };
}

function assertSettlementInvariants(st: MirrorState): void {
  if (!st.expenseExists) return;
  const entries = USERS.map((u) => [u, st.splits[u]] as const).filter(([, s]) => s.exists);
  const totalOwed = entries.reduce((acc, [, s]) => acc + s.owed, 0);
  expect(totalOwed).toBe(st.expenseAmount);

  const balances = entries.map(([u, s]) => ({
    user_id: u,
    net_balance: u === PAID_BY ? st.expenseAmount - s.owed : -s.owed,
  }));
  const settlements = computeSettlements(balances);
  expect(settlements.length).toBeLessThanOrEqual(balances.length - 1);

  const splitInputs = entries.map(([u, s]) => ({ user_id: u, status: s.status }));
  const anyOpenNonPayer = entries.some(([u, s]) => u !== PAID_BY && s.status === 'open');
  const anySettledNonPayer = entries.some(([u, s]) => u !== PAID_BY && s.status === 'settled');
  expect(isExpenseFullySettled(splitInputs, PAID_BY)).toBe(!anyOpenNonPayer);
  expect(hasAnySettledSplit(splitInputs, PAID_BY)).toBe(anySettledNonPayer);
}

describe('@firfi/quint-connect defineDriver step-by-step replay', () => {
  it('replays live expense_splits_settlement.qnt traces with step-by-step stateCheck', async () => {
    const quintBin = join(
      process.cwd(),
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'quint.cmd' : 'quint',
    );

    const driver = defineDriver(
      {
        init: {},
        createExpense: {},
        retryCreateExpense: {},
        settleSplit: { u: z.string() },
        unsettleSplit: { u: z.string() },
        coverSplit: { c: z.string(), t: z.string() },
        uncoverSplit: { t: z.string() },
        updateExpenseAmount: { a: ITFBigInt },
        settleAll: {},
      },
      () => {
        const state: MirrorState = {
          expenseExists: false,
          expenseAmount: 0,
          receiptsCount: 0,
          splits: {
            alice: emptySplit(),
            bob: emptySplit(),
            carol: emptySplit(),
          },
        };

        return {
          init: () => {
            state.expenseExists = false;
            state.expenseAmount = 0;
            state.receiptsCount = 0;
            state.splits = {
              alice: emptySplit(),
              bob: emptySplit(),
              carol: emptySplit(),
            };
          },
          createExpense: () => {
            state.expenseExists = true;
            state.expenseAmount = 90;
            state.splits = {
              alice: { owed: 30, status: 'settled', coveredBy: '', originalAmount: 0, exists: true },
              bob: { owed: 30, status: 'open', coveredBy: '', originalAmount: 0, exists: true },
              carol: { owed: 30, status: 'open', coveredBy: '', originalAmount: 0, exists: true },
            };
            assertSettlementInvariants(state);
          },
          retryCreateExpense: () => {
            assertSettlementInvariants(state);
          },
          settleSplit: ({ u }) => {
            state.splits[u]!.status = 'settled';
            assertSettlementInvariants(state);
          },
          unsettleSplit: ({ u }) => {
            state.splits[u]!.status = 'open';
            assertSettlementInvariants(state);
          },
          coverSplit: ({ c, t }) => {
            const target = state.splits[t]!;
            const coverer = state.splits[c]!;
            const amt = target.owed;
            const nextStatus = c === PAID_BY ? 'settled' : 'open';
            state.splits[t] = {
              owed: 0,
              status: 'settled',
              coveredBy: c,
              originalAmount: amt,
              exists: true,
            };
            state.splits[c] = coverer.exists
              ? { ...coverer, owed: coverer.owed + amt, status: nextStatus }
              : { owed: amt, status: nextStatus, coveredBy: '', originalAmount: 0, exists: true };
            assertSettlementInvariants(state);
          },
          uncoverSplit: ({ t }) => {
            const target = state.splits[t]!;
            const covererKey = target.coveredBy;
            const orig = target.originalAmount;
            const coverer = state.splits[covererKey]!;
            state.splits[t] = {
              owed: orig,
              status: 'open',
              coveredBy: '',
              originalAmount: 0,
              exists: true,
            };
            state.splits[covererKey] =
              coverer.owed - orig === 0
                ? emptySplit()
                : { ...coverer, owed: coverer.owed - orig };
            assertSettlementInvariants(state);
          },
          updateExpenseAmount: ({ a }) => {
            const newAmt = Number(a);
            const share = Math.floor(newAmt / 3);
            const rem = newAmt - share * 3;
            state.expenseAmount = newAmt;
            state.splits = {
              alice: { owed: share + rem, status: 'settled', coveredBy: '', originalAmount: 0, exists: true },
              bob: { owed: share, status: 'open', coveredBy: '', originalAmount: 0, exists: true },
              carol: { owed: share, status: 'open', coveredBy: '', originalAmount: 0, exists: true },
            };
            assertSettlementInvariants(state);
          },
          settleAll: () => {
            for (const u of USERS) {
              if (state.splits[u]!.exists) state.splits[u]!.status = 'settled';
            }
            state.receiptsCount += 1;
            assertSettlementInvariants(state);
          },
          getState: () => structuredClone(state),
        };
      },
    );

    const res = await run({
      spec: 'verification/quint/expense_splits_settlement.qnt',
      quintBin,
      nTraces: 5,
      maxSteps: 10,
      seed: '42',
      driver,
      stateCheck: stateCheck(deserializeSpecState, (spec, impl) => {
        if (
          spec.expenseExists !== impl.expenseExists ||
          spec.expenseAmount !== impl.expenseAmount ||
          spec.receiptsCount !== impl.receiptsCount
        ) {
          return false;
        }
        return USERS.every((u) => {
          const s = spec.splits[u]!;
          const i = impl.splits[u]!;
          return (
            s.exists === i.exists &&
            s.owed === i.owed &&
            s.status === i.status &&
            s.coveredBy === i.coveredBy &&
            s.originalAmount === i.originalAmount
          );
        });
      }),
    });

    expect(res.tracesReplayed).toBe(5);
  }, 60_000);
});
