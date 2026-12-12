import { create } from 'zustand';

// Growth Loop batch (v1.41.0), Item 2.1 — UI-only state: show the one-time "create your own
// trip" banner right after a guest's account converts to real. Never server data, per the
// Zustand/TanStack boundary. Same shape as guestNudgeStore.ts.
interface PostUpgradeCtaState {
  shouldShow: boolean;
  trigger: () => void;
  clear: () => void;
}

export const usePostUpgradeCtaStore = create<PostUpgradeCtaState>((set) => ({
  shouldShow: false,
  trigger: () => set({ shouldShow: true }),
  clear: () => set({ shouldShow: false }),
}));
