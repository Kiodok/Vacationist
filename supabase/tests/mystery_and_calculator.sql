-- Run with the Supabase CLI on development only. No fixture survives.
BEGIN;
-- migrations here
DO $test$
DECLARE
  owner_id uuid := gen_random_uuid();
  creator uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  tid uuid := gen_random_uuid();
  activity uuid;
  payload jsonb := '{"v":1,"source":"split","currency":"EUR","people":["A","B"],"expenses":[{"title":"Train","amount":30,"metadata":"A, B","paidBy":"A","splitAmong":["A","B"]}]}';
  trip jsonb := '{"title":"Import test","base_currency":"USD","timezone":"Europe/Berlin"}';
  notes jsonb := '[{"title":"Breakdown","description":"A paid"}]';
  slot jsonb;
  large_trip uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id, is_anonymous) VALUES (owner_id,true),(creator,true),(outsider,true),(guest,true);
  INSERT INTO public.exchange_rates (currency, rate, as_of)
  VALUES ('EUR', 1.0, CURRENT_DATE), ('USD', 1.1, CURRENT_DATE)
  ON CONFLICT (currency, as_of) DO NOTHING;
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  UPDATE public.users SET timezone = 'Pacific/Honolulu' WHERE id = owner_id;
  UPDATE public.users SET timezone = 'Pacific/Kiritimati' WHERE id = guest;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.create_trip_from_calculator(tid, trip, payload, '[{"title":"Invalid","description":""}]');
    RAISE EXCEPTION 'Bad note accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'Invalid breakdown note' THEN RAISE; END IF;
  END;
  ASSERT NOT EXISTS (SELECT FROM public.trips WHERE id = tid);
  PERFORM public.create_trip_from_calculator(tid, trip, payload, notes);
  PERFORM public.create_trip_from_calculator(tid, trip, payload, notes);
  ASSERT (SELECT count(*) FROM public.expenses WHERE trip_id = tid) = 1;
  ASSERT (SELECT currency = 'EUR' AND paid_by = owner_id FROM public.expenses WHERE trip_id = tid);
  ASSERT (SELECT count(*) FROM public.trip_notes WHERE trip_id = tid) = 1;
  RESET ROLE;
  INSERT INTO public.trip_members(trip_id,user_id,role) VALUES (tid,creator,'participant');
  INSERT INTO public.trip_members(trip_id,user_id,role) VALUES (tid,guest,'guest');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', creator::text, true);
  activity := public.create_activity(tid, 'Public');
  BEGIN
    UPDATE public.activities SET is_mystery = true, status = 'reserved' WHERE id = activity;
    RAISE EXCEPTION 'Unauthorized status accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Only organizers%' THEN RAISE; END IF;
  END;
  UPDATE public.activities SET is_mystery = true, title = 'Secret', mystery_hint = 'Shoes',
    description = 'Private' WHERE id = activity;
  ASSERT EXISTS (SELECT FROM public.activities WHERE id = activity AND title = 'Secret');
  INSERT INTO public.activity_notes(activity_id,created_by,content) VALUES (activity,creator,'Private');
  INSERT INTO public.activity_documents(activity_id,user_id,uploaded_by,storage_path,file_name,mime_type)
    VALUES(activity,creator,creator,tid || '/activities/' || activity || '/' || creator || '/ticket','Private','application/pdf');
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  ASSERT NOT EXISTS (SELECT FROM public.activities WHERE id = activity);
  ASSERT NOT EXISTS (SELECT FROM public.activity_notes WHERE activity_id = activity);
  ASSERT NOT EXISTS (SELECT FROM public.activity_documents WHERE activity_id = activity);
  ASSERT NOT EXISTS (SELECT FROM public.notifications WHERE related_id = activity AND type = 'activity_note');
  ASSERT NOT EXISTS (SELECT FROM public.notifications WHERE related_id = activity AND type = 'vote_finalized');
  ASSERT EXISTS (SELECT FROM public.activity_changes WHERE activity_id = activity);
  SELECT * INTO slot FROM public.get_visible_activities(ARRAY[tid],activity);
  ASSERT (slot->>'is_masked')::boolean AND slot->>'mystery_hint' = 'Shoes' AND slot::text NOT LIKE '%Secret%' AND slot::text NOT LIKE '%Private%';
  PERFORM set_config('request.jwt.claim.sub', outsider::text, true);
  ASSERT NOT EXISTS (SELECT FROM public.get_visible_activities(ARRAY[tid]));
  PERFORM set_config('request.jwt.claim.sub', creator::text, true);
  PERFORM public.reveal_mystery_activity(activity);
  INSERT INTO public.activity_notes(activity_id,created_by,content) VALUES (activity,creator,'Public after reveal');
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  ASSERT EXISTS (SELECT FROM public.activities WHERE id = activity AND title = 'Secret');
  ASSERT EXISTS (SELECT FROM public.activity_notes WHERE activity_id = activity);
  ASSERT EXISTS (SELECT FROM public.notifications WHERE related_id = activity AND type = 'activity_note' AND context_entity = 'Secret');
  PERFORM set_config('request.jwt.claim.sub', creator::text, true);
  activity := public.create_activity(tid, 'Timezone', p_is_mystery => true,
    p_mystery_reveal_date => (now() AT TIME ZONE 'UTC')::date, p_mystery_reveal_time => (now() AT TIME ZONE 'UTC')::time);
  PERFORM set_config('request.jwt.claim.sub', guest::text, true);
  ASSERT EXISTS (SELECT FROM public.activities WHERE id = activity);
  ASSERT EXISTS (SELECT FROM public.notifications WHERE related_id = activity AND context_entity = 'Timezone');
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  ASSERT NOT EXISTS (SELECT FROM public.activities WHERE id = activity);
  ASSERT EXISTS (SELECT FROM public.notifications WHERE related_id = activity AND context_entity = 'Mystery Surprise' AND context_creator IS NULL AND body NOT LIKE '%Timezone%');
  PERFORM public.soft_delete_activity(activity);
  ASSERT NOT EXISTS (SELECT FROM public.get_visible_activities(ARRAY[tid],activity));
  PERFORM public.get_trip_cost_summary(tid);
  PERFORM public.get_my_trip_cost_shares();
  activity := public.create_activity(tid, 'Poll');
  INSERT INTO public.activity_votes(activity_id,user_id,vote) VALUES (activity,owner_id,'like');
  BEGIN
    UPDATE public.activities SET is_mystery = true WHERE id = activity;
    RAISE EXCEPTION 'Converted an existing poll';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'MYSTERY_HAS_VOTES' THEN RAISE; END IF;
  END;
  ASSERT EXISTS (SELECT FROM public.activity_votes WHERE activity_id = activity);
  PERFORM public.create_trip_from_calculator(gen_random_uuid(), trip,
    '{"v":1,"source":"budget","currency":"USD","travelers":4,"nights":1,"budget_per_person":25,"total_budget":100,"categories":[]}', notes);
  payload := jsonb_set(payload, '{expenses}', (SELECT jsonb_agg(payload->'expenses'->0) FROM generate_series(1, 50)));
  PERFORM public.create_trip_from_calculator(large_trip, trip, payload, notes || notes);
  ASSERT (SELECT count(*) FROM public.expenses WHERE trip_id = large_trip) = 50;
  ASSERT (SELECT count(*) FROM public.trip_notes WHERE trip_id = large_trip) = 2;
  RESET ROLE;
END;
$test$;
ROLLBACK;
