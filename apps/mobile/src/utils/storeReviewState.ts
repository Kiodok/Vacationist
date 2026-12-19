import { storage } from './mmkvStorage';

export const REVIEW_RATED_FOREVER_KEY = 'review_rated_forever_v1';
export const REVIEW_LAST_PROMPTED_KEY = 'review_last_prompted';
export const REVIEW_AUTO_PROMPT_COUNT_KEY = 'review_auto_prompt_count_v1';
const LEGACY_REVIEW_PROMPTED_TRIPS_KEY = 'review_prompted_trips';

export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export type ReviewPromptAction = 'none' | 'native_auto' | 'sheet';

export interface ReviewDecisionInput {
  isWeb: boolean;
  isGuest: boolean;
  hasCompletedRealTrip: boolean;
  blockedByBanner: boolean;
  ratedForever: boolean;
  lastPromptedAt: number | undefined;
  autoPromptCount: number;
  nativeAvailable: boolean;
  now: number;
}

/**
 * Pure policy-compliant decision engine for the monthly store rating flow (v1.42.1, A1).
 *
 * - Never prompts on web, for guests, for demo-only trips, or while another startup banner is active.
 * - Permanently stops after the user taps "Rate in Store" or "Already rated".
 * - Enforces a strict 30-day rolling cooldown (replacing the old permanent 1-shot-per-trip lockout).
 * - Cycle 1 uses the OS native in-app sheet (`StoreReview.requestReview()`) so the user never leaves the app.
 * - Cycle 2+ (and fallback when native is unavailable) shows the neutral StoreRatingSheet (no custom stars,
 *   no review gating) with a direct store review URL so OS quotas can never leave a user silently stuck.
 */
export function decideReviewPromptAction(input: ReviewDecisionInput): ReviewPromptAction {
  if (input.isWeb) return 'none';
  if (input.isGuest) return 'none';
  if (!input.hasCompletedRealTrip) return 'none';
  if (input.blockedByBanner) return 'none';
  if (input.ratedForever) return 'none';
  if (input.lastPromptedAt != null && input.now - input.lastPromptedAt < THIRTY_DAYS_MS) {
    return 'none';
  }
  if (input.nativeAvailable && input.autoPromptCount === 0) {
    return 'native_auto';
  }
  return 'sheet';
}

export function readReviewState() {
  const ratedForever = storage.getBoolean(REVIEW_RATED_FOREVER_KEY) ?? false;
  const lastPromptedAt = storage.getNumber(REVIEW_LAST_PROMPTED_KEY);
  let autoPromptCount = storage.getNumber(REVIEW_AUTO_PROMPT_COUNT_KEY) ?? 0;

  // Migrate users who already received the pre-v1.42.1 native auto-prompt: treat them as
  // having completed Cycle 1 so their next 30-day cycle offers the neutral StoreRatingSheet
  // with an explicit "Rate in Store" / "Already rated" choice instead of burning OS quota silently.
  if (autoPromptCount === 0) {
    const legacyRaw = storage.getString(LEGACY_REVIEW_PROMPTED_TRIPS_KEY);
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          autoPromptCount = 1;
        }
      } catch {
        // ignore malformed legacy value
      }
    }
  }

  return { ratedForever, lastPromptedAt, autoPromptCount };
}

export function recordNativeAutoPrompt(now = Date.now()): void {
  const { autoPromptCount } = readReviewState();
  storage.set(REVIEW_AUTO_PROMPT_COUNT_KEY, autoPromptCount + 1);
  storage.set(REVIEW_LAST_PROMPTED_KEY, now);
}

export function recordSheetSnoozed(now = Date.now()): void {
  storage.set(REVIEW_LAST_PROMPTED_KEY, now);
}

export function recordRatedForever(now = Date.now()): void {
  storage.set(REVIEW_RATED_FOREVER_KEY, true);
  storage.set(REVIEW_LAST_PROMPTED_KEY, now);
}
