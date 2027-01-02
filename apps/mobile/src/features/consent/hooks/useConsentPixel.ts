import { useEffect } from 'react';
import { useAuthStore } from '../../../stores/authStore';
import { useConsentStore } from '../../../stores/consentStore';
import { loadRedditPixel } from '../../../utils/webPixel';
import { commitPendingWebAttribution } from '../utils/webAttribution';
import { maybeTrackSignUp } from '../utils/trackSignUp';

// Mounted once, unconditionally, in the root layout — fires whenever consent is (or becomes)
// 'granted': covers both a fresh Accept during this session (web banner, Android prompt, or
// Profile → Privacy toggle) and a returning visitor whose decision was already persisted.
export function useConsentPixel(): void {
  const decision = useConsentStore((s) => s.decision);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (decision !== 'granted') return;
    loadRedditPixel();
    commitPendingWebAttribution();
    if (user && !user.is_guest) {
      maybeTrackSignUp(user);
    }
  }, [decision, user]);
}
