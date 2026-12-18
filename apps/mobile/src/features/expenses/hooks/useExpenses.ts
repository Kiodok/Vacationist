import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  EXPENSE_PAGE_SIZE,
  getExpenses,
  getAllExpenses,
  hasBusinessCosts,
  createExpense,
  updateExpenseWithSplits,
  updateExpenseMetadata,
  archiveExpense,
  unarchiveExpense,
  getExpenseSplits,
  getTripBalances,
  getTripExpenseCategoryTotals,
  settleAllExpenses,
  getSettlementReceipts,
  getSettlementReceipt,
} from '@vacationist/api';
import type {
  CreateExpenseVariables,
  UpdateExpenseWithSplitsVariables,
  UpdateExpenseMetadataVariables,
  ArchiveExpenseVariables,
  UnarchiveExpenseVariables,
  SettleExpenseSplitVariables,
  UnsettleExpenseSplitVariables,
  CoverSplitVariables,
  UncoverSplitVariables,
  SettleAllExpensesVariables,
  ExpenseSplit,
} from '@vacationist/types';
import { i18n } from '@vacationist/i18n';
import { useToastStore } from '../../../stores/toastStore';
import { useAuthStore } from '../../../stores/authStore';
import { createOptimisticId, isQueryableId } from '../../../utils/optimisticId';
import { isNetworkError } from '../../../utils/errorClassification';
import {
  addOptimisticExpense,
  snapshotExpenseCaches,
  restoreExpenseCaches,
} from '../utils/expenseCache';

/**
 * Optimistically patch one split row in the `['expenses', <id>, 'splits']` cache
 * so settle / cover toggles feel instant offline. mutationFn + the real
 * invalidation still live in mutationDefaults for cold-start replay.
 */
function makeSplitPatchHook<V extends { splitId: string; expenseId: string }>(
  mutationKey: string,
  patch: (split: ExpenseSplit) => ExpenseSplit,
  onFail: (addToast: ReturnType<typeof useToastStore.getState>['addToast']) => void,
) {
  return function useSplitPatch() {
    const queryClient = useQueryClient();
    const addToast = useToastStore((s) => s.addToast);
    return useMutation<void, Error, V, { previous: ExpenseSplit[] | undefined }>({
      mutationKey: [mutationKey],
      onMutate: async ({ splitId, expenseId }) => {
        const key = ['expenses', expenseId, 'splits'];
        await queryClient.cancelQueries({ queryKey: key });
        const previous = queryClient.getQueryData<ExpenseSplit[]>(key);
        queryClient.setQueryData<ExpenseSplit[]>(key, (old) =>
          old?.map((s) => (s.id === splitId ? patch(s) : s)),
        );
        return { previous };
      },
      onError: (_err, { expenseId }, context) => {
        if (context !== undefined) {
          queryClient.setQueryData(['expenses', expenseId, 'splits'], context.previous);
        }
        onFail(addToast);
      },
    });
  };
}

export function useExpenses(tripId: string) {
  return useInfiniteQuery({
    queryKey: ['trips', tripId, 'expenses'],
    queryFn: ({ pageParam }) => getExpenses(tripId, (pageParam as number) ?? 0),
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.length * EXPENSE_PAGE_SIZE : undefined,
    initialPageParam: 0,
    retry: 2,
    enabled: !!tripId,
  });
}

/**
 * Every expense for a trip, not just the paginated feed — used by consumers that are
 * semantically whole-trip (the business-expense summary) so they never silently see only the
 * first page. Nested under the paged key (['trips', tripId, 'expenses', 'all']) so
 * invalidating ['trips', tripId, 'expenses'] refreshes both, same pattern as useAllActivities.
 */
export function useAllExpenses(tripId: string, enabled = true) {
  return useQuery({
    queryKey: ['trips', tripId, 'expenses', 'all'],
    queryFn: () => getAllExpenses(tripId),
    retry: 2,
    enabled: !!tripId && enabled,
  });
}

/**
 * Cheap existence check gating the Business Summary button — deliberately a `head: true` count
 * query (see hasBusinessCosts) across all business-cost-bearing tables (expenses, Base,
 * Transfer flights/rentals/public-transport), not useAllExpenses, so the button's visibility
 * never pays for a whole-trip fetch. Nested under the expenses paged key so an expense mutation
 * invalidation (['trips', tripId, 'expenses']) refreshes it too; an accommodation/transfer
 * mutation does not, so toggling a flight's business flag can take up to `staleTime` (60s) to
 * flip the button — an accepted staleness trade-off for a visibility gate, not the report itself
 * (which always computes fresh when actually generated).
 */
export function useHasBusinessCosts(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'expenses', 'has-business'],
    queryFn: () => hasBusinessCosts(tripId),
    staleTime: 60_000,
    retry: 2,
    enabled: !!tripId,
  });
}

export function useTripBalances(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'balances'],
    queryFn: () => getTripBalances(tripId),
    staleTime: 60_000,
    retry: 2,
    enabled: !!tripId,
  });
}

export function useExpenseCategoryTotals(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'expense-category-totals'],
    queryFn: () => getTripExpenseCategoryTotals(tripId),
    staleTime: 60_000,
    retry: 2,
    enabled: !!tripId,
  });
}

export function useExpenseSplits(expenseId: string) {
  return useQuery({
    queryKey: ['expenses', expenseId, 'splits'],
    queryFn: () => getExpenseSplits(expenseId),
    retry: 2,
    enabled: isQueryableId(expenseId),
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['createExpense'],
    mutationFn: ({ tripId, input, id }: CreateExpenseVariables) => createExpense(tripId, input, id),
    // Optimistically flips the Business Summary button's gating flag on immediately, rather than
    // waiting on a network round trip (the RPC call) plus a second one (mutationDefaults'
    // post-success invalidate+refetch of has-business) before the button appears. Only ever sets
    // it to `true` here — never `false` on omission, since other business expenses may still
    // exist; the real invalidate+refetch still runs on success and is the source of truth.
    onMutate: async ({ tripId, input, id }: CreateExpenseVariables) => {
      if (input.is_business) {
        queryClient.setQueryData(['trips', tripId, 'expenses', 'has-business'], true);
      }
      // Show the expense in the list straight away. Before v1.39.0 nothing was inserted, so an
      // expense created offline "vanished" until the queued RPC replayed. See expenseCache.ts.
      await queryClient.cancelQueries({ queryKey: ['trips', tripId, 'expenses'] });
      const previous = snapshotExpenseCaches(queryClient, tripId);
      addOptimisticExpense(queryClient, {
        // The client-minted id when the caller supplied one (it is the row's real id), else a throwaway.
        optimisticId: id ?? createOptimisticId(),
        tripId,
        input,
        createdBy: useAuthStore.getState().user?.id ?? '',
      });
      return { previous };
    },
    onError: (err, { tripId }, context) => {
      // v1.39.6: a network-shaped failure should never erase what the user just entered —
      // queryClient.ts's mutationRetry already flips onlineManager offline the moment one occurs,
      // which pauses (queues, persists) the mutation on its next retry attempt instead of letting
      // it reach this terminal error path at all. This is defense in depth for the rare race where
      // that correction hasn't landed yet: keep the optimistic row and tell the user it's still
      // pending, rather than rolling it back as if the write were rejected.
      if (isNetworkError(err)) {
        addToast('warning', i18n.t('common:offline.mutationFailed'));
        return;
      }
      if (context) restoreExpenseCaches(queryClient, tripId, context.previous);
      addToast('error', i18n.t('expenses:toast.addFailed'));
    },
  });
}

export function useUpdateExpenseWithSplits() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['updateExpenseWithSplits'],
    mutationFn: ({ expenseId, input }: UpdateExpenseWithSplitsVariables) =>
      updateExpenseWithSplits(expenseId, input),
    // Same immediate-visibility reasoning as useCreateExpense's onMutate above.
    onMutate: ({ tripId, input }: UpdateExpenseWithSplitsVariables) => {
      if (input.is_business) {
        queryClient.setQueryData(['trips', tripId, 'expenses', 'has-business'], true);
      }
    },
    onError: () => {
      addToast('error', i18n.t('expenses:toast.updateFailed'));
    },
  });
}

export function useUpdateExpenseMetadata() {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['updateExpenseMetadata'],
    mutationFn: ({ expenseId, input }: UpdateExpenseMetadataVariables) =>
      updateExpenseMetadata(expenseId, input),
    // Same immediate-visibility reasoning as useUpdateExpenseWithSplits's onMutate above.
    onMutate: ({ tripId, input }: UpdateExpenseMetadataVariables) => {
      if (input.is_business) {
        queryClient.setQueryData(['trips', tripId, 'expenses', 'has-business'], true);
      }
    },
    onError: () => {
      addToast('error', i18n.t('expenses:toast.updateFailed'));
    },
  });
}

export function useArchiveExpense() {
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['archiveExpense'],
    mutationFn: ({ expenseId }: ArchiveExpenseVariables) => archiveExpense(expenseId),
    onError: (error: Error) => {
      addToast('error', error.message || i18n.t('expenses:toast.archiveFailed'));
    },
  });
}

export function useUnarchiveExpense() {
  const addToast = useToastStore((s) => s.addToast);

  return useMutation({
    mutationKey: ['unarchiveExpense'],
    mutationFn: ({ expenseId }: UnarchiveExpenseVariables) => unarchiveExpense(expenseId),
    onError: (error: Error) => {
      addToast('error', error.message || i18n.t('expenses:toast.restoreFailed'));
    },
  });
}

export const useSettleExpenseSplit = makeSplitPatchHook<SettleExpenseSplitVariables>(
  'settleExpenseSplit',
  (s) => ({ ...s, status: 'settled' }),
  (addToast) => addToast('error', i18n.t('expenses:toast.settleFailed')),
);

export const useUnsettleExpenseSplit = makeSplitPatchHook<UnsettleExpenseSplitVariables>(
  'unsettleExpenseSplit',
  (s) => ({ ...s, status: 'open' }),
  (addToast) => addToast('error', i18n.t('expenses:toast.reopenFailed')),
);

export const useCoverSplit = makeSplitPatchHook<CoverSplitVariables>(
  'coverSplit',
  (s) => ({ ...s, covered_by: useAuthStore.getState().user?.id ?? null }),
  (addToast) => addToast('error', i18n.t('expenses:toast.coverFailed')),
);

export const useUncoverSplit = makeSplitPatchHook<UncoverSplitVariables>(
  'uncoverSplit',
  (s) => ({ ...s, covered_by: null }),
  (addToast) => addToast('error', i18n.t('expenses:toast.uncoverFailed')),
);

export function useSettleAllExpenses() {
  const addToast = useToastStore((s) => s.addToast);

  // No `onSuccess` here: a hook-level onSuccess REPLACES the default's, and a hook doesn't exist on
  // a cold-start replay of the persisted queue — so the invalidations + "All settled" toast live
  // only in mutationDefaults.ts, where they run for both the live call and the replay.
  return useMutation({
    mutationKey: ['settleAllExpenses'],
    mutationFn: ({ tripId }: SettleAllExpensesVariables) => settleAllExpenses(tripId),
    onError: (error: Error) => {
      const msg = error?.message?.includes('No open splits')
        ? i18n.t('expenses:toast.noOpenSplits')
        : i18n.t('expenses:toast.settleAllFailed');
      addToast('error', msg);
    },
  });
}

export function useSettlementReceipts(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'settlement-receipts'],
    queryFn: () => getSettlementReceipts(tripId),
    staleTime: 60_000,
    retry: 2,
    enabled: !!tripId,
  });
}

export function useSettlementReceipt(receiptId: string) {
  return useQuery({
    queryKey: ['settlement-receipts', receiptId],
    queryFn: () => getSettlementReceipt(receiptId),
    staleTime: Infinity,
    retry: 2,
    enabled: !!receiptId,
  });
}
