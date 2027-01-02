import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import { deleteOwnAccount, deletePushToken, revokeAppleToken, signOut } from '@vacationist/api';
import { useAuthStore } from '../../../stores/authStore';
import { queryClient } from '../../../utils/queryClient';
import { clearRestoreKey } from '../utils/restoreCredential';
import { clearLocalAuthArtifacts } from '../utils/clearLocalAuthArtifacts';

type GoogleSigninType =
  typeof import('@react-native-google-signin/google-signin').GoogleSignin;

let GoogleSignin: GoogleSigninType | null = null;

if (Platform.OS !== 'web') {
  const mod = require('@react-native-google-signin/google-signin');
  GoogleSignin = mod.GoogleSignin;
}

interface DeleteAccountResult {
  handleDeleteAccount: () => Promise<void>;
  isDeleting: boolean;
}

export function useDeleteAccount(): DeleteAccountResult {
  const pushToken = useAuthStore((s) => s.pushToken);
  const setPushToken = useAuthStore((s) => s.setPushToken);
  const reset = useAuthStore((s) => s.reset);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = useCallback(async () => {
    setIsDeleting(true);
    try {
      // Run best-effort pre-deletion cleanups while the session JWT is still valid.
      await Promise.allSettled([
        revokeAppleToken(),
        clearRestoreKey(),
      ]);
      await deleteOwnAccount();
    } catch (err) {
      setIsDeleting(false);
      throw err;
    }

    if (Platform.OS !== 'web' && GoogleSignin) {
      GoogleSignin.signOut().catch(() => {});
    }
    if (pushToken) {
      setPushToken(null);
      deletePushToken(pushToken).catch(() => {});
    }
    signOut().catch(() => {});
    clearLocalAuthArtifacts(queryClient);
    reset();
  }, [pushToken, setPushToken, reset]);

  return { handleDeleteAccount, isDeleting };
}
