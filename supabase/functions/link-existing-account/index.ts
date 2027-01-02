import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';
import { corsHeaders, handleCorsPreflight, isOriginAllowed } from '../_shared/cors.ts';
import { getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const APPLE_JWKS = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

const GOOGLE_AUDIENCES = [
  Deno.env.get('GOOGLE_WEB_CLIENT_ID') ?? '632483929424-80snbqvfadb86eiidc4sfbee8nm30naj.apps.googleusercontent.com',
  Deno.env.get('GOOGLE_IOS_CLIENT_ID') ?? '632483929424-3e5r0g6s6ko2uhgi3tmuhhioaarihn7o.apps.googleusercontent.com',
].filter(Boolean);

const APPLE_AUDIENCE = Deno.env.get('APPLE_CLIENT_ID') ?? 'com.vacationist.mobile';

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } },
);

interface RequestBody {
  action: 'preview' | 'commit';
  provider: 'google' | 'apple';
  token: string;
  nonce?: string;
}

function json(body: unknown, status: number, req: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(req) },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyProviderSub(
  provider: 'google' | 'apple',
  token: string,
  nonce: string | undefined,
): Promise<string | null> {
  try {
    if (provider === 'google') {
      const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: GOOGLE_AUDIENCES,
      });
      if (typeof payload.nonce === 'string' && payload.nonce.length > 0) {
        if (!nonce) return null;
        const expected = await sha256Hex(nonce);
        if (payload.nonce !== nonce && payload.nonce !== expected) return null;
      }
      return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
    }

    const { payload } = await jwtVerify(token, APPLE_JWKS, {
      issuer: 'https://appleid.apple.com',
      audience: APPLE_AUDIENCE,
    });
    if (typeof payload.nonce === 'string' && payload.nonce.length > 0) {
      if (!nonce) return null;
      const expected = await sha256Hex(nonce);
      if (payload.nonce !== expected && payload.nonce !== nonce) return null;
    }
    return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
  } catch (err) {
    console.error('[link-existing-account] JWKS verification failed:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (!isOriginAllowed(req.headers.get('Origin'))) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders(req) });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders(req) });
  }
  const jwt = authHeader.slice(7);

  const { data: { user: destination }, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !destination) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders(req) });
  }
  if (destination.is_anonymous) {
    return json({ error: 'destination_is_guest' }, 403, req);
  }

  const { data: destinationProfile } = await supabase
    .from('users')
    .select('id, is_guest')
    .eq('id', destination.id)
    .maybeSingle();
  if (!destinationProfile || destinationProfile.is_guest) {
    return json({ error: 'destination_is_guest' }, 403, req);
  }

  const bodyResult = await readBoundedText(req, 16_384);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
      headers: corsHeaders(req),
    });
  }

  let body: RequestBody;
  try {
    body = JSON.parse(bodyResult.text);
  } catch {
    return new Response('Bad Request', { status: 400, headers: corsHeaders(req) });
  }

  const { action, provider, token, nonce } = body;
  if (!action || !provider || !token || !['preview', 'commit'].includes(action) || !['google', 'apple'].includes(provider)) {
    return new Response('Bad Request', { status: 400, headers: corsHeaders(req) });
  }

  // Cryptographically verify the provider ID token and resolve the existing user strictly
  // read-only — never calls signInWithIdToken(), so preview cannot create phantom accounts
  // or trigger demo-trip seeding.
  const providerSub = await verifyProviderSub(provider, token, nonce);
  if (!providerSub) {
    return json({ error: 'invalid_token' }, 400, req);
  }

  const { data: sourceId, error: lookupError } = await supabase.rpc('find_user_by_oauth_identity', {
    p_provider: provider,
    p_provider_sub: providerSub,
  });
  if (lookupError) {
    console.error('[link-existing-account] find_user_by_oauth_identity failed:', lookupError.message);
    return new Response('Internal Server Error', { status: 500, headers: corsHeaders(req) });
  }
  if (!sourceId) {
    return json({ error: 'source_not_found' }, 400, req);
  }

  if (sourceId === destination.id) {
    return json({ error: 'already_linked' }, 400, req);
  }

  const { data: sourceProfile, error: sourceProfileError } = await supabase
    .from('users')
    .select('id, name, email, is_guest, created_at')
    .eq('id', sourceId)
    .single();
  if (sourceProfileError || !sourceProfile) {
    return json({ error: 'source_not_found' }, 400, req);
  }
  if (sourceProfile.is_guest) {
    return json({ error: 'source_is_guest' }, 400, req);
  }

  if (action === 'preview') {
    const { count: tripCount } = await supabase
      .from('trip_members')
      .select('trip_id', { count: 'exact', head: true })
      .eq('user_id', sourceId);

    return json(
      {
        sourceName: sourceProfile.name,
        sourceEmail: sourceProfile.email,
        sourceCreatedAt: sourceProfile.created_at,
        sourceTripCount: tripCount ?? 0,
      },
      200,
      req,
    );
  }

  // action === 'commit'
  const { error: mergeError } = await supabase.rpc('merge_account_data', {
    p_source: sourceId,
    p_destination: destination.id,
  });
  if (mergeError) {
    console.error('[link-existing-account] merge_account_data failed —', mergeError.message);
    return new Response('Internal Server Error', { status: 500, headers: corsHeaders(req) });
  }

  const { error: deleteError } = await supabase.auth.admin.deleteUser(sourceId);
  if (deleteError) {
    console.error('[link-existing-account] admin.deleteUser failed after merge —', deleteError.message);
    return json({ error: 'merged_but_delete_failed' }, 500, req);
  }

  return json({ success: true }, 200, req);
});
