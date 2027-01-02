import { useCallback } from 'react';
import { Platform } from 'react-native';
import { signOut, deletePushToken } from '@vacationist/api';
import { useAuthStore } from '../../../stores/authStore';
import { queryClient } from '../../../utils/queryClient';
import { unregisterWebPushAsync } from '../../notifications/utils/unregisterWebPush';
import { clearRestoreKey } from '../utils/restoreCredential';
import { clearLocalAuthArtifacts } from '../utils/clearLocalAuthArtifacts';

type GoogleSigninType =
  typeof import('@react-native-google-signin/google-signin').GoogleSignin;

let GoogleSignin: GoogleSigninType | null = null;

if (Platform.OS !== 'web') {
  const mod = require('@react-native-google-signin/google-signin');
  GoogleSignin = mod.GoogleSignin;
}

interface SignOutResult {
  handleSignOut: () => void;
}

export function useSignOut(): SignOutResult {
  const pushToken = useAuthStore((s) => s.pushToken);
  const setPushToken = useAuthStore((s) => s.setPushToken);
  const reset = useAuthStore((s) => s.reset);

  const handleSignOut = useCallback(() => {
    if (Platform.OS !== 'web' && GoogleSignin) {
      GoogleSignin.signOut().catch(() => {});
    }
    if (pushToken) {
      setPushToken(null);
      deletePushToken(pushToken).catch(() => {});
    }
    // Bound pre-sign-out cleanup so an offline/slow clearRestoreKey() never stalls signOut().
    const preCleanup = Promise.allSettled([unregisterWebPushAsync(), clearRestoreKey()]);
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 3_000));
    void Promise.race([preCleanup, timeout]).finally(() => {
      signOut().catch(() => {});
    });
    clearLocalAuthArtifacts(queryClient);
    reset();
  }, [pushToken, setPushToken, reset]);

  return { handleSignOut };
}
