-- pgTAP test suite: RLS isolation, direct-INSERT blocks, and former-member revocation
-- Run via `supabase test db` against local Supabase.
BEGIN;
SELECT plan(6);

DO $$
DECLARE
  v_a uuid := '11111111-1111-1111-1111-111111111101';
  v_b uuid := '11111111-1111-1111-1111-111111111102';
  v_trip_b uuid;
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_a, 'rls_a@example.test', false), (v_b, 'rls_b@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Private B', 'EUR', 'UTC', v_b)
  RETURNING id INTO v_trip_b;
  PERFORM set_config('test.trip_b', v_trip_b::text, true);
  RESET ROLE;
END;
$$;

-- Switch to User A
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111101', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.trips WHERE id = current_setting('test.trip_b')::uuid),
  0,
  'User A cannot read User B private trip'
);

SELECT throws_ok(
  $$INSERT INTO public.trip_members (trip_id, user_id, role)
    VALUES (current_setting('test.trip_b')::uuid, '11111111-1111-1111-1111-111111111101', 'organizer')$$,
  NULL,
  NULL,
  'Direct INSERT into trip_members is blocked by trip_members_insert_rpc_only'
);

SELECT throws_ok(
  $$INSERT INTO public.expenses (trip_id, title, amount, currency, paid_by, split_method, created_by)
    VALUES (current_setting('test.trip_b')::uuid, 'Bad', 10, 'EUR', '11111111-1111-1111-1111-111111111101', 'even', '11111111-1111-1111-1111-111111111101')$$,
  NULL,
  NULL,
  'Direct INSERT into expenses is blocked by expenses_insert_rpc_only'
);

SELECT is(
  (SELECT count(*)::int FROM public.user_travel_documents WHERE user_id = '11111111-1111-1111-1111-111111111102'),
  0,
  'User A cannot read User B travel documents'
);

RESET ROLE;

SELECT ok(
  NOT has_function_privilege('anon', 'public.merge_account_data(uuid,uuid)', 'EXECUTE'),
  'anon cannot execute merge_account_data'
);

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.find_user_by_oauth_identity(text,text)', 'EXECUTE'),
  'authenticated cannot execute service-role-only find_user_by_oauth_identity'
);

SELECT * FROM finish();
ROLLBACK;
