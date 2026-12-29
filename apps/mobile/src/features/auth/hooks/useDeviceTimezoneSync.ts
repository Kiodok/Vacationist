import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { onlineManager } from '@tanstack/react-query';
import { updateUserProfile } from '@vacationist/api';
import { useAuthStore } from '../../../stores/authStore';
import { saveUserToCache } from '../../../utils/userCache';
import { getDeviceTimezone } from '../../../utils/deviceTimezone';

/**
 * Keeps `users.timezone` equal to the phone's timezone, silently.
 *
 * Times float with the traveller. The server uses the last synced zone
 * for reminders and mystery reveals, without a manual timezone picker.
 *
 * Runs on sign-in and every return to the foreground. Skips when offline (retried next time) and when a
 * write for the same value already failed this session (no retry storm on a flaky profile row).
 */
export function useDeviceTimezoneSync() {
  const userId = useAuthStore((s) => s.user?.id);
  const hasSession = useAuthStore((s) => s.hasSession);
  const failedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!hasSession || !userId) return;

    const sync = async () => {
      const user = useAuthStore.getState().user;
      if (!user || user.id !== userId) return;
      const tz = getDeviceTimezone();
      if (!tz || tz === user.timezone || failedFor.current === tz) return;
      if (!onlineManager.isOnline()) return;
      try {
        const updated = await updateUserProfile(user.id, { timezone: tz });
        useAuthStore.getState().setUser(updated);
        saveUserToCache(updated);
      } catch {
        failedFor.current = tz;
      }
    };

    void sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync();
    });
    return () => sub.remove();
  }, [hasSession, userId]);
}
