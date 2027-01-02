-- pgTAP test suite: merge_account_data split sum conservation & member_count sync
BEGIN;
SELECT plan(3);

DO $$
DECLARE
  v_src uuid := '55555555-5555-5555-5555-555555555501';
  v_dst uuid := '55555555-5555-5555-5555-555555555502';
  v_trip uuid;
  v_exp uuid := '55555555-5555-5555-5555-555555555599';
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_src, 'merge_src@example.test', false), (v_dst, 'merge_dst@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Merge Test', 'EUR', 'UTC', v_dst)
  RETURNING id INTO v_trip;
  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_trip, v_src, 'participant')
  ON CONFLICT (trip_id, user_id) DO NOTHING;

  INSERT INTO public.expenses (id, trip_id, title, amount, currency, converted_amount, paid_by, split_method, created_by)
  VALUES (v_exp, v_trip, 'Shared', 100, 'EUR', 100, v_dst, 'exact', v_dst);
  INSERT INTO public.expense_splits (expense_id, user_id, amount_owed, status)
  VALUES (v_exp, v_dst, 60, 'settled'), (v_exp, v_src, 40, 'open');

  PERFORM public.merge_account_data(v_src, v_dst);
  PERFORM set_config('test.trip', v_trip::text, true);
  PERFORM set_config('test.exp', v_exp::text, true);
  PERFORM set_config('test.dst', v_dst::text, true);
END;
$$;

SELECT is(
  (SELECT amount_owed::numeric FROM public.expense_splits WHERE expense_id = current_setting('test.exp')::uuid AND user_id = current_setting('test.dst')::uuid),
  100.00::numeric,
  'merge_account_data sums colliding expense_splits instead of dropping source share'
);

SELECT is(
  (SELECT member_count FROM public.trips WHERE id = current_setting('test.trip')::uuid),
  1,
  'merge_account_data resyncs trips.member_count accurately'
);

SELECT is(
  (SELECT status FROM public.expense_splits WHERE expense_id = current_setting('test.exp')::uuid AND user_id = current_setting('test.dst')::uuid),
  'open',
  'merge_account_data preserves open status when either colliding split was open'
);

SELECT * FROM finish();
ROLLBACK;
