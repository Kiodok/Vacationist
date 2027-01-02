-- pgTAP test suite: Blind voting RLS hiding, organizer insert guard, mystery MYSTERY_HAS_VOTES
BEGIN;
SELECT plan(5);

DO $$
DECLARE
  v_org uuid := '33333333-3333-3333-3333-333333333301';
  v_bob uuid := '33333333-3333-3333-3333-333333333302';
  v_trip uuid;
  v_act uuid;
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_org, 'vote_org@example.test', false), (v_bob, 'vote_bob@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Vote Test', 'EUR', 'UTC', v_org)
  RETURNING id INTO v_trip;
  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_trip, v_bob, 'participant')
  ON CONFLICT (trip_id, user_id) DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_org::text, true);
  SET LOCAL ROLE authenticated;
  v_act := public.create_activity(v_trip, 'Blind Poll', p_blind_voting => true);
  INSERT INTO public.activity_votes (activity_id, user_id, vote) VALUES (v_act, v_org, 'like');
  PERFORM set_config('test.trip', v_trip::text, true);
  PERFORM set_config('test.act', v_act::text, true);
  RESET ROLE;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333302', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.activity_votes WHERE activity_id = current_setting('test.act')::uuid),
  0,
  'Blind voting hides other member votes before reveal'
);

SELECT throws_ok(
  $$SELECT public.create_activity(current_setting('test.trip')::uuid, 'Cheating', p_auto_close => true)$$,
  NULL,
  'Only organizers can configure voting settings',
  'Non-organizer cannot create activity with auto_close=true'
);

UPDATE public.activities SET is_mystery = true WHERE id = current_setting('test.act')::uuid;
RESET ROLE;

SELECT is(
  (SELECT is_mystery FROM public.activities WHERE id = current_setting('test.act')::uuid),
  false,
  'Non-creator participant cannot convert activity to mystery (blocked by RLS)'
);

SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333302', true);
SET LOCAL ROLE authenticated;
SELECT set_config(
  'test.bob_act',
  public.create_activity(current_setting('test.trip')::uuid, 'Bob Activity')::text,
  true
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333301', true);
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$UPDATE public.activities SET is_mystery = true WHERE id = current_setting('test.bob_act')::uuid$$,
  NULL,
  'Only the creator can change mystery settings or edit a hidden activity',
  'Non-creator organizer cannot convert activity to mystery'
);

RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'auto_finalize_flight_voting'),
  0,
  'Unused auto_finalize_flight_voting function is removed'
);

SELECT * FROM finish();
ROLLBACK;
