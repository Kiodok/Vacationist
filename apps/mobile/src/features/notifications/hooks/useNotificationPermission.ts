import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { AppStateStatus } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { useFocusEffect } from 'expo-router';

export type NotificationPermissionState = 'granted' | 'askable' | 'blocked' | 'unknown';

async function readState(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') {
    if (typeof Notification === 'undefined') return 'unknown';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'blocked';
    return 'askable';
  }

  if (!Device.isDevice) return 'unknown';

  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    return canAskAgain ? 'askable' : 'blocked';
  } catch {
    return 'unknown';
  }
}

/**
 * Tracks the OS/browser notification-permission state so the Profile tab can surface a recovery
 * row when it's anything other than granted — the tutorial modal that used to sit over the
 * first-launch permission prompt has been removed (see `.agents/skills/no-first-launch-tutorial/SKILL.md`,
 * removed 2026-12-12) precisely because a rushed "Skip" tap could dismiss that OS dialog too,
 * silently leaving a new user permanently without push/nudges with no way back in-app.
 */
export function useNotificationPermission(): {
  state: NotificationPermissionState;
  refresh: () => void;
} {
  const [state, setState] = useState<NotificationPermissionState>('unknown');

  const refresh = useCallback(() => {
    readState().then(setState);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useFocusEffect(refresh);

  const appStateRef = useRef<AppStateStatus>((AppState.currentState as AppStateStatus | null) ?? 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appStateRef.current?.match(/inactive|background/) && nextState === 'active') {
        refresh();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [refresh]);

  return { state, refresh };
}
