import { create } from 'zustand';

// UI-only state controlling the global StoreRatingSheet modal (Variant B1).
// Triggered by both the monthly useStoreReviewNudge hook (Cycle 2+) and explicit
// review_nudge notification taps (in-app list + push). Never server data, per
// the Zustand/TanStack boundary. Same shape as postUpgradeCtaStore.ts.
interface StoreRatingSheetState {
  visible: boolean;
  open: () => void;
  close: () => void;
}

export const useStoreRatingSheetStore = create<StoreRatingSheetState>((set) => ({
  visible: false,
  open: () => set({ visible: true }),
  close: () => set({ visible: false }),
}));
