import { createClient } from 'jsr:@supabase/supabase-js@2';

// v1.39.10 — "Connect existing Account". Called from ConnectAccountSheet after
// supabase.auth.linkIdentity() on the client has already failed with
// `identity_already_exists` — meaning the Google/Apple identity the user just authenticated
// with belongs to a DIFFERENT, pre-existing Vacationist account (the "source"), not a brand new
// one. This function never trusts a client-supplied source id: it independently re-derives the
// source account by calling signInWithIdToken() itself, server-side, with the same provider
// token the client just obtained. Two actions:
//   - 'preview' — read-only. Returns a summary of the source account so the client can show a
//     confirmation screen before anything destructive happens.
//   - 'commit' — merges the source account's data into the destination (the caller) via
//     merge_account_data(), then deletes the now-empty source auth.users row. After this, the
//     client re-attempts the real linkIdentity() call, which now succeeds for real since the
//     identity is unclaimed.
//
// verify_jwt is left at the platform default (true), same posture as apple-token-exchange /
// revoke-apple-token — the Authorization header already carries a validated session JWT; this
// function re-derives identity via auth.getUser(jwt) the same defensive way those two do.

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false } },
);

interface RequestBody {
  action: 'preview' | 'commit';
  provider: 'google' | 'apple';
  token: string;
  nonce?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    console.error('[link-existing-account] 401: no/malformed Authorization header');
    return new Response('Unauthorized', { status: 401 });
  }
  const jwt = authHeader.slice(7);

  const { data: { user: destination }, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !destination) {
    console.error('[link-existing-account] 401: getUser rejected the token —', authError?.message ?? 'no user returned');
    return new Response('Unauthorized', { status: 401 });
  }

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const { action, provider, token, nonce } = body;
  if (!action || !provider || !token || !['preview', 'commit'].includes(action) || !['google', 'apple'].includes(provider)) {
    return new Response('Bad Request', { status: 400 });
  }

  // Throwaway, non-persisting client used only to independently resolve which account this
  // provider token actually belongs to — never trust an id passed in from the client. This is a
  // plain, ordinary sign-in (same thing a fresh login with that identity would do), so it is
  // safe even though we are about to delete that account on 'commit': we are simply confirming
  // ownership, not creating any new state the account doesn't already have.
  const tokenClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
    { auth: { persistSession: false } },
  );

  const { data: sourceAuth, error: sourceAuthError } = await tokenClient.auth.signInWithIdToken({
    provider,
    token,
    nonce,
  });
  if (sourceAuthError || !sourceAuth?.user) {
    console.error('[link-existing-account] token verification failed —', sourceAuthError?.message ?? 'no user returned');
    return json({ error: 'invalid_token' }, 400);
  }
  const sourceId = sourceAuth.user.id;

  if (sourceId === destination.id) {
    // Should not be reachable — the client's own linkIdentity() attempt would have succeeded
    // directly in this case. Defensive guard only.
    return json({ error: 'already_linked' }, 400);
  }

  const { data: sourceProfile, error: sourceProfileError } = await supabase
    .from('users')
    .select('id, name, email, is_guest, created_at')
    .eq('id', sourceId)
    .single();
  if (sourceProfileError || !sourceProfile) {
    console.error('[link-existing-account] source profile lookup failed —', sourceProfileError?.message ?? 'none');
    return json({ error: 'source_not_found' }, 400);
  }
  if (sourceProfile.is_guest) {
    return json({ error: 'source_is_guest' }, 400);
  }

  if (action === 'preview') {
    const { count: tripCount } = await supabase
      .from('trip_members')
      .select('trip_id', { count: 'exact', head: true })
      .eq('user_id', sourceId);

    return json({
      sourceName: sourceProfile.name,
      sourceEmail: sourceProfile.email,
      sourceCreatedAt: sourceProfile.created_at,
      sourceTripCount: tripCount ?? 0,
    });
  }

  // action === 'commit'
  const { error: mergeError } = await supabase.rpc('merge_account_data', {
    p_source: sourceId,
    p_destination: destination.id,
  });
  if (mergeError) {
    console.error('[link-existing-account] merge_account_data failed —', mergeError.message);
    return new Response('Internal Server Error', { status: 500 });
  }

  const { error: deleteError } = await supabase.auth.admin.deleteUser(sourceId);
  if (deleteError) {
    // Data has already been merged onto the destination at this point — a failure to delete the
    // now-empty source auth user leaves a harmless orphaned shell (no app data left), not a
    // data-loss or inconsistency problem. Surfaced as an error so the client can tell the user
    // the final linkIdentity() retry might still fail and to try again.
    console.error('[link-existing-account] admin.deleteUser failed after merge —', deleteError.message);
    return json({ error: 'merged_but_delete_failed' }, 500);
  }

  return json({ success: true });
});
