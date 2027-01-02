-- pgTAP test suite: Expense split idempotency, cover_split re-open, cycle rejection, uncover_split, settle_all
BEGIN;
SELECT plan(6);

DO $$
DECLARE
  v_a uuid := '22222222-2222-2222-2222-222222222201';
  v_b uuid := '22222222-2222-2222-2222-222222222202';
  v_c uuid := '22222222-2222-2222-2222-222222222203';
  v_trip uuid;
  v_exp uuid := '22222222-2222-2222-2222-222222222299';
  v_bob_split uuid;
  v_carol_split uuid;
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_a, 'exp_a@example.test', false), (v_b, 'exp_b@example.test', false), (v_c, 'exp_c@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Split Test', 'EUR', 'UTC', v_a)
  RETURNING id INTO v_trip;
  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_trip, v_b, 'participant'), (v_trip, v_c, 'participant')
  ON CONFLICT (trip_id, user_id) DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  SET LOCAL ROLE authenticated;

  -- Idempotent create with client UUID (named args match exact signature)
  PERFORM public.create_expense_with_splits(
    p_trip_id => v_trip, p_title => 'Dinner', p_amount => 90, p_currency => 'EUR',
    p_paid_by => v_a, p_related_type => 'manual', p_related_id => NULL,
    p_split_method => 'even',
    p_splits => jsonb_build_array(
      jsonb_build_object('user_id', v_a),
      jsonb_build_object('user_id', v_b),
      jsonb_build_object('user_id', v_c)
    ),
    p_description => '', p_is_business => false, p_tip_amount => 0, p_id => v_exp, p_created_at => NULL
  );
  PERFORM public.create_expense_with_splits(
    p_trip_id => v_trip, p_title => 'Dinner', p_amount => 90, p_currency => 'EUR',
    p_paid_by => v_a, p_related_type => 'manual', p_related_id => NULL,
    p_split_method => 'even',
    p_splits => jsonb_build_array(
      jsonb_build_object('user_id', v_a),
      jsonb_build_object('user_id', v_b),
      jsonb_build_object('user_id', v_c)
    ),
    p_description => '', p_is_business => false, p_tip_amount => 0, p_id => v_exp, p_created_at => NULL
  );

  SELECT id INTO v_bob_split FROM public.expense_splits WHERE expense_id = v_exp AND user_id = v_b;
  SELECT id INTO v_carol_split FROM public.expense_splits WHERE expense_id = v_exp AND user_id = v_c;

  -- Bob settles his split, then covers Carol's split -> Bob's split MUST re-open with 60!
  PERFORM public.settle_expense_split(v_bob_split);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM public.cover_split(v_carol_split);

  PERFORM set_config('test.exp', v_exp::text, true);
  PERFORM set_config('test.bob_split', v_bob_split::text, true);
  PERFORM set_config('test.carol_split', v_carol_split::text, true);
  PERFORM set_config('test.trip', v_trip::text, true);
  RESET ROLE;
END;
$$;

SELECT is(
  (SELECT count(*)::int FROM public.expenses WHERE id = current_setting('test.exp')::uuid),
  1,
  'Idempotent create_expense_with_splits creates exactly one expense'
);

SELECT is(
  (SELECT SUM(amount_owed)::numeric FROM public.expense_splits WHERE expense_id = current_setting('test.exp')::uuid),
  90.00::numeric,
  'Total split amount_owed is conserved after cover_split'
);

SELECT is(
  (SELECT status FROM public.expense_splits WHERE id = current_setting('test.bob_split')::uuid),
  'open',
  'Covering non-payer split re-opens coverer split (zero silent debt erasure)'
);

SELECT is(
  (SELECT amount_owed::numeric FROM public.expense_splits WHERE id = current_setting('test.bob_split')::uuid),
  60.00::numeric,
  'Covering non-payer split accumulates covered amount (30 + 30 = 60)'
);

SELECT ok(
  EXISTS (
    SELECT 1 FROM public.expense_splits
    WHERE id = current_setting('test.carol_split')::uuid AND status = 'settled' AND amount_owed = 0
  ),
  'Covered split is zeroed and marked settled'
);

SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222203', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.cover_split(current_setting('test.bob_split')::uuid)$$,
  NULL,
  'Cannot cover a member who is already covering another split',
  'Mutual cover-split cycle is rejected (prevents silent money loss on uncover)'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
