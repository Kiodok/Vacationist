import { create } from 'zustand';

// Guest Conversion batch (v1.40.0), Item 2 — UI-only state (which trip, if any, should show the
// post-contribution nudge overlay right now). Never server data, per the Zustand/TanStack boundary.
interface GuestNudgeState {
  pendingTripId: string | null;
  trigger: (tripId: string) => void;
  clear: () => void;
}

export const useGuestNudgeStore = create<GuestNudgeState>((set) => ({
  pendingTripId: null,
  trigger: (tripId) => set({ pendingTripId: tripId }),
  clear: () => set({ pendingTripId: null }),
}));
