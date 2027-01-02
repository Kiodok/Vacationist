import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';
import { generateAppleClientSecret } from '../_shared/appleClientSecret.ts';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getAnonKey, getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const cors = corsHeaders(req);
  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: cors });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: cors });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    console.error('[apple-token-exchange] 401: no/malformed Authorization header');
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  const jwt = authHeader.slice(7);
  const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !user) {
    console.error('[apple-token-exchange] 401: getUser rejected the token —', authError?.message ?? 'no user returned');
    return new Response('Unauthorized', { status: 401, headers: cors });
  }
  if (user.is_anonymous) {
    return new Response('Forbidden', { status: 403, headers: cors });
  }

  const bodyResult = await readBoundedText(req, 8_192);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
      headers: cors,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyResult.text);
  } catch {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  const authorizationCode = typeof body.authorizationCode === 'string' ? body.authorizationCode.trim() : null;
  if (!authorizationCode || authorizationCode.length > 2_048) {
    return new Response('Bad Request', { status: 400, headers: cors });
  }

  try {
    const clientSecret = await generateAppleClientSecret();
    const appleClientId = Deno.env.get('APPLE_CLIENT_ID')!;
    const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        client_id: appleClientId,
        client_secret: clientSecret,
        code: authorizationCode,
        grant_type: 'authorization_code',
      }),
    });

    let tokenJson: Record<string, unknown> = {};
    try {
      tokenJson = (await tokenRes.json()) as Record<string, unknown>;
    } catch {
      console.error('[apple-token-exchange] Apple returned non-JSON body:', tokenRes.status);
      return new Response('Bad Gateway', { status: 502, headers: cors });
    }

    if (!tokenRes.ok || typeof tokenJson.refresh_token !== 'string' || !tokenJson.refresh_token) {
      console.error('[apple-token-exchange] Apple token exchange failed:', tokenRes.status);
      return new Response('Bad Gateway', { status: 502, headers: cors });
    }

    // Verify Apple id_token sub matches the caller's linked Apple identity when present.
    const appleIdentity = user.identities?.find((i) => i.provider === 'apple');
    if (typeof tokenJson.id_token === 'string' && appleIdentity) {
      try {
        const { payload } = await jwtVerify(tokenJson.id_token, APPLE_JWKS, {
          issuer: 'https://appleid.apple.com',
          audience: appleClientId,
        });
        const expectedSub = appleIdentity.provider_id ?? (appleIdentity.identity_data?.sub as string | undefined);
        if (expectedSub && payload.sub !== expectedSub) {
          console.error('[apple-token-exchange] Apple id_token sub mismatch for user', user.id);
          return new Response('Forbidden', { status: 403, headers: cors });
        }
      } catch (err) {
        console.error('[apple-token-exchange] Failed to verify Apple id_token:', err);
        return new Response('Bad Gateway', { status: 502, headers: cors });
      }
    }

    const userScoped = createClient(
      getSupabaseUrl(),
      getAnonKey(),
      { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } },
    );
    const { error: rpcError } = await userScoped.rpc('store_apple_refresh_token', {
      p_refresh_token: tokenJson.refresh_token,
    });
    if (rpcError) {
      console.error('[apple-token-exchange] store_apple_refresh_token failed:', rpcError.message);
      return new Response('Internal Server Error', { status: 500, headers: cors });
    }

    return new Response(null, { status: 204, headers: cors });
  } catch (err) {
    console.error('[apple-token-exchange] Unexpected error:', err);
    return new Response('Internal Server Error', { status: 500, headers: cors });
  }
});
