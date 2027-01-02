import { supabase } from './client';
import type { AuthChangeEvent, Session, UserIdentity } from '@supabase/supabase-js';

export async function getGoogleOAuthUrl(redirectTo: string): Promise<string> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error) throw error;
  return data.url;
}

export async function getGoogleGuestUpgradeOAuthUrl(redirectTo: string): Promise<string> {
  const { data, error } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error) throw error;
  if (!data?.url) throw new Error('No OAuth redirect URL returned');
  return data.url;
}

export async function signInWithMagicLink(email: string, redirectTo: string, captchaToken?: string) {
  const { data, error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: redirectTo,
      ...(captchaToken ? { captchaToken } : {}),
    },
  });
  if (error) throw error;
  return data;
}

export async function signInAnonymously(metadata?: Record<string, string>, captchaToken?: string) {
  // Guard: supabase-js creates a NEW anonymous user unconditionally, silently
  // superseding any existing session (and orphaning that account's trip data).
  const { data: { session: existing } } = await supabase.auth.getSession();
  if (existing) {
    throw new Error('ALREADY_SIGNED_IN');
  }
  const { data, error } = await supabase.auth.signInAnonymously({
    options: {
      ...(metadata ? { data: metadata } : {}),
      ...(captchaToken ? { captchaToken } : {}),
    },
  });
  if (error) throw error;
  return data;
}

export async function setSessionFromUrl(url: string) {
  const parsedUrl = new URL(url);

  // PKCE flow (Supabase default): URL contains ?code=...
  const code = parsedUrl.searchParams.get('code');
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data;
  }

  // Implicit flow fallback: tokens in URL hash or query string
  const fragment = parsedUrl.hash ? parsedUrl.hash.substring(1) : '';
  const params = new URLSearchParams(fragment || parsedUrl.search);

  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');

  if (!accessToken || !refreshToken) {
    throw new Error('Missing tokens in callback URL');
  }

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error) throw error;
  return data;
}

export async function signInWithGoogleIdToken(idToken: string, captchaToken?: string) {
  if (!idToken) {
    throw new Error('Google ID token is required');
  }
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (error) throw error;
  return data;
}

export async function signInWithAppleIdToken(idToken: string, nonce: string, captchaToken?: string) {
  if (!idToken) {
    throw new Error('Apple identity token is required');
  }
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: idToken,
    // Raw (unhashed) nonce — Supabase hashes it and compares against the
    // identityToken's `nonce` claim, which carries the SHA-256 hash we set on
    // the native AppleAuthentication.signInAsync() request.
    nonce,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (error) throw error;
  return data;
}

// Best-effort by contract (matches reportSignUpAttribution's posture): throws here, the
// caller (useAppleSignIn.ts) must swallow the error — sign-in itself already succeeded via
// signInWithAppleIdToken before this runs. Exchanges the native sign-in's single-use
// authorizationCode for an Apple refresh_token via the apple-token-exchange Edge Function,
// which stores it (encrypted) so revokeAppleToken can revoke it later at account deletion.
export async function exchangeAppleAuthCode(authorizationCode: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session — cannot exchange Apple auth code');
  const { error } = await supabase.functions.invoke('apple-token-exchange', {
    body: { authorizationCode },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
}

// Best-effort by contract: useDeleteAccount.ts must proceed to deleteOwnAccount() regardless
// of this call's outcome — a failed Apple-side revocation must never block account deletion.
// No-ops server-side (204) if the caller never linked Apple.
export async function revokeAppleToken(): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session — cannot revoke Apple token');
  const { error } = await supabase.functions.invoke('revoke-apple-token', {
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
}

export async function linkGuestWithApple(idToken: string, nonce: string, captchaToken?: string) {
  // Link the Apple identity directly onto the active anonymous session so the
  // guest UUID, trip memberships, and guest_upgraded_at are preserved.
  const { error } = await supabase.auth.linkIdentity({
    provider: 'apple',
    token: idToken,
    nonce,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (!error) {
    // Refresh so the JWT's is_anonymous claim flips to false before
    // finalize_guest_account_upgrade() runs on onAuthStateChange.
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw refreshError;
    return refreshed;
  }
  if (error.code === 'identity_already_exists') {
    // Fallback: Apple account already exists — sign into that existing account.
    const { data, error: signInError } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: idToken,
      nonce,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });
    if (signInError) throw signInError;
    return data;
  }
  throw error;
}

export async function linkGuestWithGoogle(idToken: string, captchaToken?: string) {
  // Link the Google identity directly onto the active anonymous session so the
  // guest UUID, trip memberships, and guest_upgraded_at are preserved.
  const { error } = await supabase.auth.linkIdentity({
    provider: 'google',
    token: idToken,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (!error) {
    // Refresh so the JWT's is_anonymous claim flips to false before
    // finalize_guest_account_upgrade() runs on onAuthStateChange.
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw refreshError;
    return refreshed;
  }
  if (error.code === 'identity_already_exists') {
    // Fallback: Google account already exists — sign into that existing account.
    const { data, error: signInError } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });
    if (signInError) throw signInError;
    return data;
  }
  throw error;
}

export async function linkGuestWithMagicLink(email: string, redirectTo: string) {
  // updateUser adds an email identity to the currently signed-in anonymous
  // user. The UUID is preserved so all existing trip data stays intact.
  // No captchaToken param: PUT /user (what updateUser calls) has no captcha
  // support in auth-js — its options type only accepts emailRedirectTo. This
  // path cannot be Turnstile-verified server-side; the Turnstile widget still
  // shown in GuestUpgradeSheet is a UI-consistency gate only, not a real check.
  const { data, error } = await supabase.auth.updateUser(
    { email },
    { emailRedirectTo: redirectTo },
  );
  if (error) throw error;
  return data;
}

// v1.40.0 — Guest Conversion batch, Item 0. Linking a real identity (above) changes the auth
// session but never touches public.users.is_guest or an already-joined trip's trip_members.role
// on its own (see 20261202100000_finalize_guest_account_upgrade.sql for why). Called from
// ensureUserProfile (packages/api/src/users.ts) the moment a session shows a real identity on a
// still-guest profile — not from the upgrade screens directly, since the magic-link path only
// reaches a real identity after the user returns via the emailed link, not at send-time.
export async function finalizeGuestAccountUpgrade(): Promise<void> {
  const { error } = await supabase.rpc('finalize_guest_account_upgrade');
  if (error) throw error;
}

// v1.39.10 — "Connect existing Account". Fast path: try a genuine Supabase identity link while
// signed in as the current (destination) account. Succeeds outright if this provider identity
// was never claimed by anyone. Returns the error code instead of throwing for
// 'identity_already_exists' so the caller (useLinkExistingAccount.ts) can fall into the
// merge flow — every other error is rethrown.
export async function attemptLinkIdentity(params: {
  provider: 'google' | 'apple';
  token: string;
  accessToken?: string;
  nonce?: string;
  captchaToken?: string;
}): Promise<{ linked: true } | { linked: false; code: string }> {
  const { provider, token, accessToken, nonce, captchaToken } = params;
  const { error } = await supabase.auth.linkIdentity({
    provider,
    token,
    access_token: accessToken,
    nonce,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  });
  if (!error) return { linked: true };
  if (error.code === 'identity_already_exists') return { linked: false, code: error.code };
  throw error;
}

// Read-only preview of the account that owns this provider token, called after
// attemptLinkIdentity() returned 'identity_already_exists'. Never trusts a client-held id —
// the Edge Function independently re-derives ownership from the same token.
export async function previewAccountLink(params: {
  provider: 'google' | 'apple';
  token: string;
  nonce?: string;
}): Promise<{ sourceName: string; sourceEmail: string | null; sourceCreatedAt: string; sourceTripCount: number }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session — cannot preview account link');
  const { data, error } = await supabase.functions.invoke('link-existing-account', {
    body: { action: 'preview', ...params },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
  return data;
}

// Merges the previewed source account's data into the current account and deletes the source
// account. The caller must follow this with a fresh attemptLinkIdentity() call to complete a
// genuine Supabase identity link — this function only clears the way for that to succeed.
export async function commitAccountLink(params: {
  provider: 'google' | 'apple';
  token: string;
  nonce?: string;
}): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('No session — cannot commit account link');
  const { error } = await supabase.functions.invoke('link-existing-account', {
    body: { action: 'commit', ...params },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
}

export async function getLinkedIdentities(): Promise<UserIdentity[]> {
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error) throw error;
  return data.identities;
}

export async function unlinkProviderIdentity(identity: UserIdentity): Promise<void> {
  const { error } = await supabase.auth.unlinkIdentity(identity);
  if (error) throw error;
}

export async function deleteOwnAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_own_account');
  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    // Global revocation failed (e.g. expired token, network error).
    // Clear the local session so the user is always signed out on this device.
    await supabase.auth.signOut({ scope: 'local' });
  }
}

/**
 * Returns the live session, or `null` when there isn't one.
 *
 * Deliberately does NOT rethrow the `getSession()` error. When the access token
 * is expired and the device is offline, auth-js returns `{ session: null, error:
 * <retryable network error> }` while *keeping* the session in storage. Rethrowing
 * that turned a transient offline state into `reset()` → the login screen, which
 * needs the network to load Turnstile — a dead end (Phase 19). Callers that need
 * to distinguish "no credentials at all" from "offline with a valid refresh
 * token" should use `readStoredSession()` from `./session`.
 */
export async function getSession() {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session;
  } catch {
    return null;
  }
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
) {
  return supabase.auth.onAuthStateChange(callback);
}
