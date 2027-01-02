import { createClient } from 'jsr:@supabase/supabase-js@2';
import { generateAppleClientSecret } from '../_shared/appleClientSecret.ts';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getAnonKey, getServiceRoleKey, getSupabaseUrl } from '../_shared/env.ts';

// Called once, right before deleteOwnAccount() (see useDeleteAccount.ts) — Apple App Review
// Guideline 5.1.1(v) requires apps supporting Sign in with Apple to revoke the user's token on
// account deletion. No-ops cleanly (204) if the caller never linked Apple — most users.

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
    console.error('[revoke-apple-token] 401: no/malformed Authorization header');
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  const jwt = authHeader.slice(7);
  const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !user) {
    console.error('[revoke-apple-token] 401: getUser rejected the token —', authError?.message ?? 'no user returned');
    return new Response('Unauthorized', { status: 401, headers: cors });
  }

  // Use the anon/publishable key (never service-role) for user-scoped RPC calls.
  const userScoped = createClient(
    getSupabaseUrl(),
    getAnonKey(),
    { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } },
  );

  try {
    const { data: refreshToken, error: rpcError } = await userScoped.rpc('get_own_apple_refresh_token');
    if (rpcError) {
      console.error('[revoke-apple-token] get_own_apple_refresh_token failed:', rpcError.message);
      return new Response('Internal Server Error', { status: 500, headers: cors });
    }

    if (!refreshToken) {
      return new Response(null, { status: 204, headers: cors });
    }

    const clientSecret = await generateAppleClientSecret();
    const revokeRes = await fetch('https://appleid.apple.com/auth/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        client_id: Deno.env.get('APPLE_CLIENT_ID')!,
        client_secret: clientSecret,
        token: refreshToken,
        token_type_hint: 'refresh_token',
      }),
    });

    if (!revokeRes.ok) {
      const text = await revokeRes.text();
      console.error('[revoke-apple-token] Apple revoke call failed:', revokeRes.status, text);
      return new Response('Bad Gateway', { status: 502, headers: cors });
    }

    const { error: deleteError } = await userScoped.rpc('delete_own_apple_refresh_token');
    if (deleteError) {
      console.error('[revoke-apple-token] delete_own_apple_refresh_token failed:', deleteError.message);
    }

    return new Response(null, { status: 204, headers: cors });
  } catch (err) {
    console.error('[revoke-apple-token] Unexpected error:', err);
    return new Response('Internal Server Error', { status: 500, headers: cors });
  }
});
