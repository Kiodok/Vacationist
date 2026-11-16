import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  attemptLinkIdentity,
  previewAccountLink,
  commitAccountLink,
  exchangeAppleAuthCode,
} from '@vacationist/api';
import { tryStartGoogleSignIn, endGoogleSignIn } from '../utils/googleSignInGuard';
import { tryStartAppleSignIn, endAppleSignIn } from '../utils/appleSignInGuard';
import { performNativeAppleAuth, isAppleSignInCancelled } from '../utils/appleAuth';
import { getConfiguredGoogleSignin } from '../utils/configureGoogleSignin';
import { awaitAppActiveForNativePresent } from '../utils/awaitAppActive';
import { LINKED_IDENTITIES_QUERY_KEY } from './useUnlinkIdentity';

type Provider = 'google' | 'apple';

export interface AccountLinkPreview {
  sourceName: string;
  sourceEmail: string | null;
  sourceCreatedAt: string;
  sourceTripCount: number;
}

type LinkState =
  | { phase: 'idle' }
  | { phase: 'needsMerge'; provider: Provider; token: string; nonce?: string; preview: AccountLinkPreview }
  | { phase: 'linked' };

// v1.39.10 — "Connect existing Account". Mirrors useGuestUpgrade.ts's native-auth plumbing
// (same guards, same getConfiguredGoogleSignin()/performNativeAppleAuth() reuse) but feeds the
// resulting id token into linkIdentity() instead of a sign-in call. Two outcomes per provider:
// the identity was never claimed (fast path, done immediately) or it already belongs to a
// different existing account (phase -> 'needsMerge', confirmMerge() completes it).
export function useLinkExistingAccount() {
  const [state, setState] = useState<LinkState>({ phase: 'idle' });
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const linkWithToken = useCallback(
    async (provider: Provider, token: string, nonce: string | undefined, captchaToken?: string) => {
      const result = await attemptLinkIdentity({ provider, token, nonce, captchaToken });
      if (result.linked) {
        queryClient.invalidateQueries({ queryKey: LINKED_IDENTITIES_QUERY_KEY });
        setState({ phase: 'linked' });
        return;
      }
      // identity_already_exists — belongs to a different, pre-existing account. Preview it
      // before doing anything destructive.
      const preview = await previewAccountLink({ provider, token, nonce });
      setState({ phase: 'needsMerge', provider, token, nonce, preview });
    },
    [queryClient],
  );

  const connectWithGoogle = useCallback(async (captchaToken?: string) => {
    const GoogleSignin = getConfiguredGoogleSignin();
    if (!GoogleSignin || !tryStartGoogleSignIn()) return;
    setIsPending(true);
    setError(null);
    try {
      if (!(await awaitAppActiveForNativePresent())) {
        setError('Sign-in failed');
        return;
      }
      await GoogleSignin.hasPlayServices();
      const userInfo = await GoogleSignin.signIn();
      const idToken = userInfo.idToken;
      if (!idToken) throw new Error('No ID token from Google');
      await linkWithToken('google', idToken, undefined, captchaToken);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      endGoogleSignIn();
      setIsPending(false);
    }
  }, [linkWithToken]);

  const connectWithApple = useCallback(async (captchaToken?: string) => {
    if (Platform.OS !== 'ios' || !tryStartAppleSignIn()) return;
    setIsPending(true);
    setError(null);
    try {
      const { credential, rawNonce } = await performNativeAppleAuth();
      if (!credential.identityToken) throw new Error('No identity token from Apple');
      await linkWithToken('apple', credential.identityToken, rawNonce, captchaToken);
    } catch (e: unknown) {
      if (isAppleSignInCancelled(e)) return;
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      endAppleSignIn();
      setIsPending(false);
    }
  }, [linkWithToken]);

  // Merges the previewed source account into the current one, then re-authenticates with the
  // same provider once more (the identity is unclaimed now, so a fresh token is needed — reusing
  // the preview's token risks it having gone stale during the confirmation step) and completes
  // a genuine linkIdentity() call.
  const confirmMerge = useCallback(async (captchaToken?: string) => {
    if (state.phase !== 'needsMerge') return;
    const { provider } = state;
    setIsPending(true);
    setError(null);
    try {
      await commitAccountLink({ provider, token: state.token, nonce: state.nonce });

      if (provider === 'google') {
        const GoogleSignin = getConfiguredGoogleSignin();
        if (!GoogleSignin) throw new Error('Google Sign-In unavailable');
        await GoogleSignin.hasPlayServices();
        const userInfo = await GoogleSignin.signIn();
        const idToken = userInfo.idToken;
        if (!idToken) throw new Error('No ID token from Google');
        const result = await attemptLinkIdentity({ provider, token: idToken, captchaToken });
        if (!result.linked) throw new Error('Could not finish connecting the account');
      } else {
        const { credential, rawNonce } = await performNativeAppleAuth();
        if (!credential.identityToken) throw new Error('No identity token from Apple');
        const result = await attemptLinkIdentity({
          provider,
          token: credential.identityToken,
          nonce: rawNonce,
          captchaToken,
        });
        if (!result.linked) throw new Error('Could not finish connecting the account');
        if (credential.authorizationCode) {
          exchangeAppleAuthCode(credential.authorizationCode).catch(() => {});
        }
      }

      queryClient.invalidateQueries({ queryKey: LINKED_IDENTITIES_QUERY_KEY });
      setState({ phase: 'linked' });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not combine accounts');
    } finally {
      setIsPending(false);
    }
  }, [state, queryClient]);

  const cancelMerge = useCallback(() => setState({ phase: 'idle' }), []);
  const reset = useCallback(() => {
    setState({ phase: 'idle' });
    setError(null);
  }, []);

  return {
    state,
    isPending,
    error,
    connectWithGoogle,
    connectWithApple,
    confirmMerge,
    cancelMerge,
    reset,
  };
}
