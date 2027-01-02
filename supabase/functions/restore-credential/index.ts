import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from 'jsr:@simplewebauthn/server@13';
import {
  extractClientIp,
  getServiceRoleKey,
  getSupabaseUrl,
  getVisitorHashSalt,
  readBoundedText,
} from '../_shared/env.ts';

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

const RP_ID = 'vacationist.app';
const RP_NAME = 'Vacationist';
const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;
const AUTH_RATE_LIMIT_MAX = 20;
const AUTH_RATE_LIMIT_WINDOW_SECONDS = 600;

const DEFAULT_APK_KEY_HASHES = [
  'FOizwfJx0qKH82cPicZt7WotWIJ7bx_37fC96H9TtIk',
  'FOizwfJx0qKH82cPicZt7WotWIJ7bx/37fC96H9TtIk',
  'FOizwfJx0qKH82cPicZt7WotWIJ7bx/37fC96H9TtIk=',
];
const EXPECTED_ORIGINS = [
  ...DEFAULT_APK_KEY_HASHES,
  ...(Deno.env.get('RESTORE_EXTRA_APK_KEY_HASHES') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
].map((h) => `android:apk-key-hash:${h}`);

function bytesToB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function extractChallengeFromClientData(response: unknown): string | null {
  try {
    if (!response || typeof response !== 'object') return null;
    const inner = (response as Record<string, unknown>).response;
    if (!inner || typeof inner !== 'object') return null;
    const b64url = (inner as Record<string, unknown>).clientDataJSON;
    if (typeof b64url !== 'string' || !b64url) return null;
    const clientData = JSON.parse(new TextDecoder().decode(b64urlToBytes(b64url)));
    return typeof clientData?.challenge === 'string' && clientData.challenge.length > 0
      ? clientData.challenge
      : null;
  } catch {
    return null;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function requireUser(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const { data: { user }, error } = await supabase.auth.getUser(authHeader.slice(7));
  if (error || !user) return null;
  return user;
}

async function checkIpRateLimit(req: Request): Promise<boolean> {
  const salt = getVisitorHashSalt() ?? 'restore-fallback';
  const ip = extractClientIp(req);
  const day = new Date().toISOString().split('T')[0];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rc|${ip}|${salt}|${day}`));
  const ipHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const { data: allowed, error } = await supabase.rpc('check_restore_rate_limit', {
    p_ip_hash: ipHash,
    p_max_requests: AUTH_RATE_LIMIT_MAX,
    p_window_seconds: AUTH_RATE_LIMIT_WINDOW_SECONDS,
  });
  if (error) {
    console.error('[restore-credential] rate limit RPC failed:', error.message);
    return false;
  }
  return allowed !== false;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  const bodyResult = await readBoundedText(req, MAX_BODY_BYTES);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyResult.text);
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  const action = typeof body.action === 'string' ? body.action : '';

  try {
    // ── register-options ────────────────────────────────────────────────────
    if (action === 'register-options') {
      const user = await requireUser(req);
      if (!user) return new Response('Unauthorized', { status: 401 });
      if (user.is_anonymous || !user.email) {
        return json({ error: 'no_email' }, 400);
      }

      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: RP_ID,
        userName: user.email,
        userID: new TextEncoder().encode(user.id),
        attestationType: 'none',
        supportedAlgorithmIDs: [-7],
        authenticatorSelection: { userVerification: 'discouraged' },
        timeout: CHALLENGE_TTL_MS,
      });

      const { error: chErr } = await supabase.from('restore_credential_challenges').insert({
        challenge: options.challenge,
        user_id: user.id,
        purpose: 'register',
        expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });
      if (chErr) {
        console.error('[restore-credential] register-options: challenge insert failed —', chErr.message);
        return new Response('Internal Server Error', { status: 500 });
      }

      return json({ registrationJson: JSON.stringify(options) });
    }

    // ── register-verify ─────────────────────────────────────────────────────
    if (action === 'register-verify') {
      const user = await requireUser(req);
      if (!user) return new Response('Unauthorized', { status: 401 });
      if (user.is_anonymous || !user.email) {
        return json({ error: 'no_email' }, 400);
      }

      const raw = typeof body.registrationResponseJson === 'string' ? body.registrationResponseJson : '';
      if (!raw) return new Response('Bad Request', { status: 400 });
      let response;
      try {
        response = JSON.parse(raw);
      } catch {
        return json({ error: 'bad_request' }, 400);
      }

      const clientChallenge = extractChallengeFromClientData(response);
      if (!clientChallenge) {
        return json({ error: 'bad_client_data' }, 400);
      }

      // Atomically consume the single-use challenge before verification (eliminates replay race).
      const { data: consumed, error: consumeErr } = await supabase.rpc('consume_restore_challenge', {
        p_challenge: clientChallenge,
        p_purpose: 'register',
        p_user_id: user.id,
      });
      const challengeRow = Array.isArray(consumed) ? consumed[0] : consumed;
      if (consumeErr || !challengeRow) {
        console.error('[restore-credential] register-verify: no matching challenge for user');
        return json({ error: 'no_challenge' }, 400);
      }

      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: challengeRow.challenge,
          expectedOrigin: EXPECTED_ORIGINS,
          expectedRPID: RP_ID,
          requireUserVerification: false,
        });
      } catch (e) {
        console.error('[restore-credential] register-verify: verification threw —', (e as Error).message);
        return json({ error: 'verification_failed' }, 400);
      }

      if (!verification.verified || !verification.registrationInfo) {
        console.error('[restore-credential] register-verify: verification failed');
        return json({ error: 'verification_failed' }, 400);
      }

      const cred = verification.registrationInfo.credential;
      const { error: repErr } = await supabase.rpc('replace_restore_credential', {
        p_user_id: user.id,
        p_credential_id: cred.id,
        p_public_key: bytesToB64url(cred.publicKey),
        p_sign_count: cred.counter ?? 0,
        p_aaguid: verification.registrationInfo.aaguid ?? null,
      });
      if (repErr) {
        console.error('[restore-credential] register-verify: replace failed —', repErr.message);
        return new Response('Internal Server Error', { status: 500 });
      }

      return new Response(null, { status: 204 });
    }

    // ── register-clear ──────────────────────────────────────────────────────
    if (action === 'register-clear') {
      const user = await requireUser(req);
      if (!user) return new Response('Unauthorized', { status: 401 });
      await supabase.from('restore_credentials').delete().eq('user_id', user.id);
      return new Response(null, { status: 204 });
    }

    // ── auth-options (no session) ───────────────────────────────────────────
    if (action === 'auth-options') {
      if (!(await checkIpRateLimit(req))) {
        return json({ error: 'rate_limited' }, 429);
      }

      const options = await generateAuthenticationOptions({
        rpID: RP_ID,
        userVerification: 'discouraged',
        timeout: CHALLENGE_TTL_MS,
      });

      const { error: chErr } = await supabase.from('restore_credential_challenges').insert({
        challenge: options.challenge,
        user_id: null,
        purpose: 'authenticate',
        expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });
      if (chErr) {
        console.error('[restore-credential] auth-options: challenge insert failed —', chErr.message);
        return new Response('Internal Server Error', { status: 500 });
      }

      return json({ authenticationJson: JSON.stringify(options) });
    }

    // ── auth-verify (no session) ────────────────────────────────────────────
    if (action === 'auth-verify') {
      if (!(await checkIpRateLimit(req))) {
        return json({ error: 'rate_limited' }, 429);
      }

      const raw = typeof body.assertionResponseJson === 'string' ? body.assertionResponseJson : '';
      if (!raw) return new Response('Bad Request', { status: 400 });
      let response;
      try {
        response = JSON.parse(raw);
      } catch {
        return json({ error: 'verification_failed' }, 400);
      }

      const credentialId: string = response.id ?? response.rawId ?? '';
      if (!credentialId) return json({ error: 'verification_failed' }, 400);

      const clientChallenge = extractChallengeFromClientData(response);
      if (!clientChallenge) {
        return json({ error: 'verification_failed' }, 400);
      }

      // Atomically consume the single-use challenge before verification (eliminates replay race).
      const { data: consumed, error: consumeErr } = await supabase.rpc('consume_restore_challenge', {
        p_challenge: clientChallenge,
        p_purpose: 'authenticate',
        p_user_id: null,
      });
      const challengeRow = Array.isArray(consumed) ? consumed[0] : consumed;
      if (consumeErr || !challengeRow) {
        return json({ error: 'verification_failed' }, 400);
      }

      const { data: cred } = await supabase
        .from('restore_credentials')
        .select('id, user_id, credential_id, public_key, sign_count')
        .eq('credential_id', credentialId)
        .maybeSingle();

      if (!cred) {
        return json({ error: 'verification_failed' }, 400);
      }

      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challengeRow.challenge,
          expectedOrigin: EXPECTED_ORIGINS,
          expectedRPID: RP_ID,
          requireUserVerification: false,
          credential: {
            id: cred.credential_id,
            publicKey: b64urlToBytes(cred.public_key),
            counter: Number(cred.sign_count),
          },
        });
      } catch (e) {
        console.error('[restore-credential] auth-verify: verification threw —', (e as Error).message);
        return json({ error: 'verification_failed' }, 400);
      }

      if (!verification.verified) {
        return json({ error: 'verification_failed' }, 400);
      }

      const newCounter = verification.authenticationInfo.newCounter;
      const { data: updatedCred, error: updErr } = await supabase
        .from('restore_credentials')
        .update({
          sign_count: newCounter,
          last_used_at: new Date().toISOString(),
        })
        .eq('id', cred.id)
        .eq('sign_count', cred.sign_count)
        .select('id')
        .maybeSingle();

      if (updErr || !updatedCred) {
        console.error('[restore-credential] auth-verify: concurrent sign_count mismatch');
        return json({ error: 'verification_failed' }, 400);
      }

      const { data: userData, error: userErr } = await supabase.auth.admin.getUserById(cred.user_id);
      if (userErr || !userData?.user?.email || userData.user.is_anonymous) {
        return json({ error: 'verification_failed' }, 400);
      }

      const bannedUntil = (userData.user as { banned_until?: string | null }).banned_until;
      if (bannedUntil && new Date(bannedUntil).getTime() > Date.now()) {
        return json({ error: 'verification_failed' }, 403);
      }

      const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email: userData.user.email,
      });
      if (linkErr || !linkData?.properties?.hashed_token) {
        console.error('[restore-credential] auth-verify: generateLink failed —', linkErr?.message ?? 'none');
        return new Response('Internal Server Error', { status: 500 });
      }

      return json({ tokenHash: linkData.properties.hashed_token });
    }

    return new Response('Bad Request', { status: 400 });
  } catch (e) {
    console.error('[restore-credential] unhandled error —', (e as Error).message);
    return new Response('Internal Server Error', { status: 500 });
  }
});
