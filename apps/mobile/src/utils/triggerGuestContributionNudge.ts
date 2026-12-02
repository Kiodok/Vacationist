import { useAuthStore } from '../stores/authStore';
import { useGuestNudgeStore } from '../stores/guestNudgeStore';
import { hasShownGuestContributionNudge, markGuestContributionNudgeShown } from './guestContributionNudge';

/**
 * Guest Conversion batch (v1.40.0), Item 2. Plain function (not a hook) so it can be called
 * from a mutation's onSuccess — a guest's first vote/expense/shopping action in a trip surfaces
 * the "your contribution only lives on this device" nudge, reaching guests who never hit a
 * restriction wall (Item 1).
 *
 * Deliberately wired into each mutation's inline onSuccess, not mutationDefaults.ts — if the
 * action was queued offline and replays on a later cold start, the user may not be looking at
 * this screen anymore anyway. Missing the nudge on a replay is an acceptable tradeoff for a UX
 * nudge; it is not the kind of correctness mutationDefaults exists to protect.
 */
export function triggerGuestContributionNudge(tripId: string): void {
  const user = useAuthStore.getState().user;
  if (!user?.is_guest) return;
  if (hasShownGuestContributionNudge(tripId)) return;
  markGuestContributionNudgeShown(tripId);
  useGuestNudgeStore.getState().trigger(tripId);
}
