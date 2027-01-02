import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { transformITFValue } from '@firfi/quint-connect';
import { computeSettlements, isExpenseFullySettled } from '../../packages/utils/src/settlements';
import { isMysteryMaskedForUser } from '../../packages/utils/src/mysteryActivity';

const TRACES_DIR = fileURLToPath(new URL('../traces', import.meta.url));

interface RawItfTrace {
  vars: string[];
  states: Record<string, unknown>[];
}

function loadItfStates(name: string): Record<string, unknown>[] {
  const path = join(TRACES_DIR, `${name}.itf.json`);
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as RawItfTrace;
  return parsed.states.map((s) => transformITFValue(s) as Record<string, unknown>);
}

function num(v: unknown): number {
  return typeof v === 'bigint' ? Number(v) : Number(v);
}

describe('ITF trace replay against real Vacationist implementations (@firfi/quint-connect)', () => {
  it('replays expense_splits_settlement.itf.json through settlements.ts', () => {
    const states = loadItfStates('expense_splits_settlement');
    expect(states.length).toBeGreaterThan(0);

    for (const st of states) {
      if (!st.expenseExists) continue;
      const splitsMap = st.splits as Map<string, { owed: unknown; status: string; coveredBy: string; exists: boolean }>;
      const entries = [...splitsMap.entries()].filter(([, v]) => v.exists);
      const totalOwed = entries.reduce((acc, [, v]) => acc + num(v.owed), 0);
      expect(totalOwed).toBe(num(st.expenseAmount));

      const balances = entries.map(([user, v]) => ({
        user_id: user,
        net_balance: user === 'alice' ? num(st.expenseAmount) - num(v.owed) : -num(v.owed),
      }));
      const settlements = computeSettlements(balances);
      expect(settlements.length).toBeLessThanOrEqual(balances.length - 1);

      const fully = isExpenseFullySettled(
        entries.map(([user, v]) => ({ user_id: user, status: v.status })),
        'alice',
      );
      const anyOpenNonPayer = entries.some(([user, v]) => user !== 'alice' && v.status === 'open');
      expect(fully).toBe(!anyOpenNonPayer);
    }
  });

  it('replays voting_lifecycle.itf.json through mysteryActivity.ts', () => {
    const states = loadItfStates('voting_lifecycle');
    expect(states.length).toBeGreaterThan(0);

    for (const st of states) {
      const activity = {
        created_by: 'bob',
        is_mystery: Boolean(st.isMystery),
        mystery_hint: 'hint',
        mystery_reveal_date: null,
        mystery_reveal_time: null,
        mystery_revealed_at: st.mysteryRevealed ? '2026-07-01T12:00:00Z' : null,
        activity_date: null,
        start_time: null,
      };
      // Creator always sees their own mystery activity; non-creator is masked while unrevealed.
      expect(isMysteryMaskedForUser(activity, 'bob')).toBe(false);
      if (st.isMystery && !st.mysteryRevealed) {
        expect(isMysteryMaskedForUser(activity, 'carol')).toBe(true);
      } else {
        expect(isMysteryMaskedForUser(activity, 'carol')).toBe(false);
      }
      expect(Boolean(st.leakedToNonVoter)).toBe(false);
      expect(Boolean(st.leakedMysteryToNonCreator)).toBe(false);
    }
  });

  it('replays document_access.itf.json invariants', () => {
    const states = loadItfStates('document_access');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      expect(Boolean(st.badRevealOccurred)).toBe(false);
      expect(num(st.auditLogCount)).toBe(num(st.revealCount));
    }
  });

  it('replays offline_mutation_queue.itf.json invariants', () => {
    const states = loadItfStates('offline_mutation_queue');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      expect(Boolean(st.orderViolated)).toBe(false);
      expect(Boolean(st.crossUserLeak)).toBe(false);
      expect(Boolean(st.duplicateCreated)).toBe(false);
    }
  });

  it('replays account_lifecycle.itf.json invariants', () => {
    const states = loadItfStates('account_lifecycle');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      const splitMap = st.splitOwed as Map<string, unknown>;
      const total = [...splitMap.values()].reduce<number>((acc, v) => acc + num(v), num(st.sentinelOwed));
      expect(total).toBe(90);
      expect(Boolean(st.lockOrderValid)).toBe(true);
      expect(Boolean(st.deletedWithoutAppleRevoke)).toBe(false);
    }
  });

  it('replays push_notification_dispatch.itf.json invariants', () => {
    const states = loadItfStates('push_notification_dispatch');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      expect(Boolean(st.mysteryLeaked)).toBe(false);
      expect(Boolean(st.optedOutDelivered)).toBe(false);
      expect(Boolean(st.retryBoundExceeded)).toBe(false);
    }
  });

  it('replays restore_credential_auth.itf.json invariants', () => {
    const states = loadItfStates('restore_credential_auth');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      expect(Boolean(st.challengeDoubleConsumed)).toBe(false);
      expect(Boolean(st.signCountRegressed)).toBe(false);
      expect(Boolean(st.tokenIssuedForInvalidUser)).toBe(false);
      expect(num(st.rateHits)).toBeLessThanOrEqual(num(st.maxRateHits));
    }
  });

  it('replays shared_packing_and_recipes.itf.json invariants', () => {
    const states = loadItfStates('shared_packing_and_recipes');
    expect(states.length).toBeGreaterThan(0);
    for (const st of states) {
      expect(Boolean(st.doubleClaimed)).toBe(false);
      expect(Boolean(st.manualItemTaggedWithRecipe)).toBe(false);
      expect(Boolean(st.manualItemDeletedByRecipe)).toBe(false);
    }
  });
});
