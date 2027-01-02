-- v1.43.4: Automatic Voting Deadlines & 3-Hour Deadline Reminders
--
-- 1. Adds voting_closes_at and voting_deadline_reminded_at to activities, accommodations,
--    and transfer_flights, with partial indexes for cron scans.
-- 2. Updates public.create_activity (DROP 20-param + CREATE 21-param, single overload) to accept
--    p_voting_closes_at (ignored/NULL for mystery activities).
-- 3. Updates public.get_visible_activities to include 'voting_closes_at', NULL in masked mystery slots.
-- 4. Updates organizer permission triggers on all 3 tables:
--    - Bypass organizer check for cron (current_setting('app.voting_deadline_cron', true) = 'true')
--    - Restrict voting_closes_at edits to organizers only
--    - Reset voting_deadline_reminded_at to NULL when voting_closes_at changes
--    - Clear voting_closes_at & voting_deadline_reminded_at when converting an activity to mystery
-- 5. Updates reopen_*_voting RPCs to clear expired deadlines and reset reminded timestamp.
-- 6. Adds private.close_expired_votes() + pg_cron job (every 5 minutes):
--    - Force-closes expired open votes, reveals blind votes, and clears group_blocker votes.
-- 7. Adds private.create_voting_deadline_reminders() + pg_cron job (every 5 minutes):
--    - Sends reminders ~3 hours before close to current trip members who have not yet voted
--      and whose notification preference COALESCE(np.reminder, TRUE) allows it.
--
-- Backwards-compatible: nullable columns with safe defaults, trailing optional parameter on
-- create_activity, single overload preserved.

----------------------------------------------------------------------
-- 1. Columns & Partial Indexes
----------------------------------------------------------------------
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS voting_closes_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS voting_deadline_reminded_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS voting_closes_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS voting_deadline_reminded_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.transfer_flights
  ADD COLUMN IF NOT EXISTS voting_closes_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS voting_deadline_reminded_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_activities_voting_closes_at
  ON public.activities (voting_closes_at)
  WHERE voting_open = TRUE AND voting_closes_at IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_accommodations_voting_closes_at
  ON public.accommodations (voting_closes_at)
  WHERE voting_open = TRUE AND voting_closes_at IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_transfer_flights_voting_closes_at
  ON public.transfer_flights (voting_closes_at)
  WHERE voting_open = TRUE AND voting_closes_at IS NOT NULL AND deleted_at IS NULL;

----------------------------------------------------------------------
-- 2. Replace create_activity cleanly (single overload: 20 -> 21 params)
--    Latest prior body: 20261229100000_mystery_activity_creator_only.sql
----------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_activity(
  UUID, TEXT, TEXT, TEXT, NUMERIC, DATE, TIME, TIME, TEXT, TEXT,
  BOOLEAN, BOOLEAN, BOOLEAN, TEXT, JSONB, BOOLEAN, BOOLEAN, TEXT, DATE, TIME
);

CREATE FUNCTION public.create_activity(
  p_trip_id               UUID,
  p_title                 TEXT,
  p_description           TEXT        DEFAULT NULL,
  p_category              TEXT        DEFAULT NULL,
  p_cost_estimate         NUMERIC     DEFAULT NULL,
  p_activity_date         DATE        DEFAULT NULL,
  p_start_time            TIME        DEFAULT NULL,
  p_end_time              TIME        DEFAULT NULL,
  p_external_url          TEXT        DEFAULT NULL,
  p_maps_url              TEXT        DEFAULT NULL,
  p_reservation_required  BOOLEAN     DEFAULT FALSE,
  p_auto_close            BOOLEAN     DEFAULT FALSE,
  p_documents_enabled     BOOLEAN     DEFAULT FALSE,
  p_currency              TEXT        DEFAULT NULL,
  p_link_preview          JSONB       DEFAULT NULL,
  p_blind_voting          BOOLEAN     DEFAULT FALSE,
  p_is_mystery            BOOLEAN     DEFAULT FALSE,
  p_mystery_hint          TEXT        DEFAULT NULL,
  p_mystery_reveal_date   DATE        DEFAULT NULL,
  p_mystery_reveal_time   TIME        DEFAULT NULL,
  p_voting_closes_at      TIMESTAMPTZ DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller   UUID := auth.uid();
  v_id       UUID;
  v_currency TEXT;
  v_mystery  BOOLEAN := COALESCE(p_is_mystery, FALSE);
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  v_currency := COALESCE(p_currency, (SELECT base_currency FROM public.trips WHERE id = p_trip_id));

  INSERT INTO public.activities (
    trip_id, title, description, category, cost_estimate,
    activity_date, start_time, end_time, external_url, maps_url,
    reservation_required, auto_close, documents_enabled, currency,
    link_preview, voting_open, blind_voting, voting_closes_at,
    is_mystery, mystery_hint, mystery_reveal_date, mystery_reveal_time,
    created_by
  )
  VALUES (
    p_trip_id, p_title, p_description, p_category, p_cost_estimate,
    p_activity_date, p_start_time, p_end_time, p_external_url, p_maps_url,
    p_reservation_required,
    CASE WHEN v_mystery THEN FALSE ELSE COALESCE(p_auto_close, FALSE) END,
    p_documents_enabled,
    v_currency,
    p_link_preview,
    CASE WHEN v_mystery THEN FALSE ELSE TRUE END,
    CASE WHEN v_mystery THEN FALSE ELSE COALESCE(p_blind_voting, FALSE) END,
    CASE WHEN v_mystery THEN NULL ELSE p_voting_closes_at END,
    v_mystery,
    CASE WHEN v_mystery THEN p_mystery_hint ELSE NULL END,
    CASE WHEN v_mystery THEN p_mystery_reveal_date ELSE NULL END,
    CASE WHEN v_mystery THEN p_mystery_reveal_time ELSE NULL END,
    v_caller
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_activity(
  UUID, TEXT, TEXT, TEXT, NUMERIC, DATE, TIME, TIME, TEXT, TEXT,
  BOOLEAN, BOOLEAN, BOOLEAN, TEXT, JSONB, BOOLEAN, BOOLEAN, TEXT, DATE, TIME, TIMESTAMPTZ
) TO authenticated;

----------------------------------------------------------------------
-- 3. Update get_visible_activities — mask voting_closes_at on hidden slots
--    Latest prior body: 20261229120000_protect_mystery_activity_reads.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_visible_activities(
  p_trip_ids uuid[] DEFAULT NULL, p_activity_id uuid DEFAULT NULL,
  p_offset integer DEFAULT 0, p_limit integer DEFAULT 500,
  p_feed boolean DEFAULT false, p_calendar boolean DEFAULT false
) RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN private.activity_details_visible(a, (SELECT auth.uid()))
    THEN to_jsonb(a) || '{"is_masked":false}'::jsonb
    ELSE jsonb_build_object(
      'id', a.id, 'trip_id', a.trip_id, 'created_at', a.created_at,
      'activity_date', a.activity_date, 'start_time', a.start_time, 'end_time', a.end_time,
      'is_masked', true, 'is_mystery', true, 'mystery_hint', a.mystery_hint,
      'mystery_reveal_date', a.mystery_reveal_date, 'mystery_reveal_time', a.mystery_reveal_time,
      'mystery_revealed_at', NULL, 'title', '', 'created_by', '', 'status', 'planned',
      'voting_open', false, 'blind_voting', false, 'auto_close', false,
      'voting_closes_at', NULL, 'voting_deadline_reminded_at', NULL,
      'reservation_required', false, 'documents_enabled', false, 'deleted_at', NULL,
      'description', NULL, 'category', NULL, 'cost_estimate', NULL,
      'external_url', NULL, 'maps_url', NULL, 'link_preview', NULL, 'votes_revealed_at', NULL,
      'currency', t.base_currency)
    END
  FROM public.activities a JOIN public.trips t ON t.id = a.trip_id
  WHERE a.deleted_at IS NULL AND t.deleted_at IS NULL
    AND (p_activity_id IS NOT NULL OR p_trip_ids IS NOT NULL)
    AND (p_activity_id IS NULL OR a.id = p_activity_id)
    AND (p_trip_ids IS NULL OR a.trip_id = ANY(p_trip_ids))
    AND (NOT p_calendar OR a.activity_date IS NOT NULL)
    AND private.is_trip_member(a.trip_id, (SELECT auth.uid()))
  ORDER BY CASE WHEN NOT p_feed THEN a.activity_date END NULLS LAST,
           CASE WHEN NOT p_feed THEN a.start_time END NULLS LAST,
           a.created_at DESC, a.id DESC
  LIMIT least(500, greatest(1, p_limit)) OFFSET greatest(0, p_offset)
$$;

REVOKE ALL ON FUNCTION public.get_visible_activities FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_visible_activities TO authenticated;

----------------------------------------------------------------------
-- 4. Organizer permission triggers (all 3 tables)
--    Latest bodies:
--      - check_activity_update_permissions: 20261229120000
--      - check_accommodation_auto_close_permissions: 20261226220000
--      - check_transfer_flight_auto_close_permissions: 20260531100001
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_activity_update_permissions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller uuid := auth.uid();
  creator boolean := OLD.created_by IS NOT DISTINCT FROM caller;
  organizer boolean := private.is_trip_organizer(OLD.trip_id, caller);
  converting boolean := NOT OLD.is_mystery AND NEW.is_mystery;
BEGIN
  IF pg_trigger_depth() > 1 OR current_setting('app.voting_deadline_cron', true) = 'true' THEN
    RETURN NEW;
  END IF;
  IF (OLD.trip_id, OLD.created_by) IS DISTINCT FROM (NEW.trip_id, NEW.created_by) THEN
    RAISE EXCEPTION 'Cannot change activity ownership';
  END IF;
  IF organizer AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
    AND (to_jsonb(OLD) - 'updated_at' - 'deleted_at') = (to_jsonb(NEW) - 'updated_at' - 'deleted_at')
  THEN RETURN NEW; END IF;

  IF NOT creator AND (NOT private.activity_details_visible(OLD, caller) OR
    (OLD.is_mystery, OLD.mystery_hint, OLD.mystery_reveal_date, OLD.mystery_reveal_time, OLD.mystery_revealed_at)
      IS DISTINCT FROM
    (NEW.is_mystery, NEW.mystery_hint, NEW.mystery_reveal_date, NEW.mystery_reveal_time, NEW.mystery_revealed_at))
  THEN RAISE EXCEPTION 'Only the creator can change mystery settings or edit a hidden activity'; END IF;

  IF NOT organizer AND (
     (OLD.status, OLD.votes_revealed_at) IS DISTINCT FROM (NEW.status, NEW.votes_revealed_at)
     OR (NOT converting AND (OLD.voting_open, OLD.auto_close, OLD.blind_voting, OLD.voting_closes_at)
       IS DISTINCT FROM (NEW.voting_open, NEW.auto_close, NEW.blind_voting, NEW.voting_closes_at)))
  THEN RAISE EXCEPTION 'Only organizers can change voting or status settings'; END IF;

  IF OLD.voting_closes_at IS DISTINCT FROM NEW.voting_closes_at THEN
    NEW.voting_deadline_reminded_at := NULL;
  END IF;

  IF converting THEN
    IF EXISTS (SELECT FROM public.activity_votes WHERE activity_id = OLD.id) THEN
      RAISE EXCEPTION 'MYSTERY_HAS_VOTES';
    END IF;
    NEW.mystery_revealed_at := NULL;
    NEW.voting_open := false;
    NEW.auto_close := false;
    NEW.blind_voting := false;
    NEW.voting_closes_at := NULL;
    NEW.voting_deadline_reminded_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_accommodation_auto_close_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR current_setting('app.voting_deadline_cron', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF (OLD.auto_close IS DISTINCT FROM NEW.auto_close)
     OR (OLD.blind_voting IS DISTINCT FROM NEW.blind_voting)
     OR (OLD.votes_revealed_at IS DISTINCT FROM NEW.votes_revealed_at)
     OR (OLD.voting_closes_at IS DISTINCT FROM NEW.voting_closes_at) THEN
    IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only organizers can change auto_close, blind voting, or deadline settings';
    END IF;
  END IF;

  IF OLD.voting_closes_at IS DISTINCT FROM NEW.voting_closes_at THEN
    NEW.voting_deadline_reminded_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_transfer_flight_auto_close_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR current_setting('app.voting_deadline_cron', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF (OLD.auto_close IS DISTINCT FROM NEW.auto_close)
     OR (OLD.voting_closes_at IS DISTINCT FROM NEW.voting_closes_at) THEN
    IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only organizers can change auto_close or deadline settings';
    END IF;
  END IF;

  IF OLD.voting_closes_at IS DISTINCT FROM NEW.voting_closes_at THEN
    NEW.voting_deadline_reminded_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

----------------------------------------------------------------------
-- 5. reopen_*_voting RPCs — clear expired deadlines & reset reminder
--    Latest bodies: 20260514130000 & 20260522000001
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reopen_activity_voting(p_activity_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id UUID;
  v_caller  UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id INTO v_trip_id
    FROM public.activities
   WHERE id = p_activity_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Activity not found';
  END IF;

  IF NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only organizers can re-open voting';
  END IF;

  UPDATE public.activities
     SET voting_open = TRUE,
         voting_closes_at = CASE WHEN voting_closes_at <= NOW() THEN NULL ELSE voting_closes_at END,
         voting_deadline_reminded_at = NULL
   WHERE id = p_activity_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_accommodation_voting(p_accommodation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id UUID;
  v_caller  UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id INTO v_trip_id
    FROM public.accommodations
   WHERE id = p_accommodation_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Accommodation not found';
  END IF;

  IF NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only organizers can re-open voting';
  END IF;

  UPDATE public.accommodations
     SET voting_open = TRUE,
         voting_closes_at = CASE WHEN voting_closes_at <= NOW() THEN NULL ELSE voting_closes_at END,
         voting_deadline_reminded_at = NULL
   WHERE id = p_accommodation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_transfer_flight_voting(p_flight_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id UUID;
  v_caller  UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id INTO v_trip_id
    FROM public.transfer_flights
   WHERE id = p_flight_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Flight not found';
  END IF;

  IF NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only organizers can re-open voting';
  END IF;

  UPDATE public.transfer_flights
     SET voting_open = TRUE,
         voting_closes_at = CASE WHEN voting_closes_at <= NOW() THEN NULL ELSE voting_closes_at END,
         voting_deadline_reminded_at = NULL
   WHERE id = p_flight_id;
END;
$$;

----------------------------------------------------------------------
-- 6. Cron function 1: private.close_expired_votes()
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.close_expired_votes()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_closed_ids UUID[];
  v_total      INT := 0;
BEGIN
  PERFORM set_config('app.voting_deadline_cron', 'true', true);
  PERFORM set_config('app.batch_push_pending', 'true', true);

  -- Activities
  WITH closed AS (
    UPDATE public.activities a
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(a.votes_revealed_at, NOW())
      FROM public.trips t
     WHERE t.id = a.trip_id
       AND t.deleted_at IS NULL
       AND a.deleted_at IS NULL
       AND a.is_mystery = FALSE
       AND a.voting_open = TRUE
       AND a.voting_closes_at IS NOT NULL
       AND a.voting_closes_at <= NOW()
    RETURNING a.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_closed_ids FROM closed;

  IF array_length(v_closed_ids, 1) IS NOT NULL THEN
    DELETE FROM public.activity_votes
     WHERE activity_id = ANY(v_closed_ids)
       AND vote = 'group_blocker';
    v_total := v_total + array_length(v_closed_ids, 1);
  END IF;

  -- Accommodations
  WITH closed AS (
    UPDATE public.accommodations a
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(a.votes_revealed_at, NOW())
      FROM public.trips t
     WHERE t.id = a.trip_id
       AND t.deleted_at IS NULL
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.voting_closes_at IS NOT NULL
       AND a.voting_closes_at <= NOW()
    RETURNING a.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_closed_ids FROM closed;

  IF array_length(v_closed_ids, 1) IS NOT NULL THEN
    DELETE FROM public.accommodation_votes
     WHERE accommodation_id = ANY(v_closed_ids)
       AND vote = 'group_blocker';
    v_total := v_total + array_length(v_closed_ids, 1);
  END IF;

  -- Transfer flights
  WITH closed AS (
    UPDATE public.transfer_flights f
       SET voting_open = FALSE
      FROM public.trips t
     WHERE t.id = f.trip_id
       AND t.deleted_at IS NULL
       AND f.deleted_at IS NULL
       AND f.voting_open = TRUE
       AND f.voting_closes_at IS NOT NULL
       AND f.voting_closes_at <= NOW()
    RETURNING f.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_closed_ids FROM closed;

  IF array_length(v_closed_ids, 1) IS NOT NULL THEN
    DELETE FROM public.transfer_flight_votes
     WHERE flight_id = ANY(v_closed_ids)
       AND vote = 'group_blocker';
    v_total := v_total + array_length(v_closed_ids, 1);
  END IF;

  PERFORM set_config('app.batch_push_pending', 'false', true);
  PERFORM set_config('app.voting_deadline_cron', 'false', true);

  RETURN v_total;
END;
$$;

----------------------------------------------------------------------
-- 7. Cron function 2: private.create_voting_deadline_reminders()
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.create_voting_deadline_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ids      UUID[];
  v_inserted INT := 0;
  v_total    INT := 0;
BEGIN
  PERFORM set_config('app.voting_deadline_cron', 'true', true);
  PERFORM set_config('app.batch_push_pending', 'true', true);

  -- Activities
  SELECT COALESCE(array_agg(a.id), '{}') INTO v_ids
    FROM public.activities a
    JOIN public.trips t ON t.id = a.trip_id
   WHERE t.deleted_at IS NULL
     AND t.is_example = FALSE
     AND a.deleted_at IS NULL
     AND a.is_mystery = FALSE
     AND a.voting_open = TRUE
     AND a.voting_closes_at IS NOT NULL
     AND a.voting_deadline_reminded_at IS NULL
     AND a.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
     AND a.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes';

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      a.trip_id,
      tm.user_id,
      'reminder',
      'Voting closes soon',
      'Voting for "' || a.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_activity',
      a.id,
      a.title,
      t.title,
      NULL
    FROM public.activities a
    JOIN public.trips t ON t.id = a.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    LEFT JOIN public.notification_preferences np
      ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE a.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.activity_votes v
         WHERE v.activity_id = a.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;

    UPDATE public.activities
       SET voting_deadline_reminded_at = NOW()
     WHERE id = ANY(v_ids);
  END IF;

  -- Accommodations
  SELECT COALESCE(array_agg(a.id), '{}') INTO v_ids
    FROM public.accommodations a
    JOIN public.trips t ON t.id = a.trip_id
   WHERE t.deleted_at IS NULL
     AND t.is_example = FALSE
     AND a.deleted_at IS NULL
     AND a.voting_open = TRUE
     AND a.voting_closes_at IS NOT NULL
     AND a.voting_deadline_reminded_at IS NULL
     AND a.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
     AND a.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes';

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      a.trip_id,
      tm.user_id,
      'reminder',
      'Voting closes soon',
      'Voting for "' || a.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_accommodation',
      a.id,
      a.title,
      t.title,
      NULL
    FROM public.accommodations a
    JOIN public.trips t ON t.id = a.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    LEFT JOIN public.notification_preferences np
      ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE a.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.accommodation_votes v
         WHERE v.accommodation_id = a.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;

    UPDATE public.accommodations
       SET voting_deadline_reminded_at = NOW()
     WHERE id = ANY(v_ids);
  END IF;

  -- Transfer flights
  SELECT COALESCE(array_agg(f.id), '{}') INTO v_ids
    FROM public.transfer_flights f
    JOIN public.trips t ON t.id = f.trip_id
   WHERE t.deleted_at IS NULL
     AND t.is_example = FALSE
     AND f.deleted_at IS NULL
     AND f.voting_open = TRUE
     AND f.voting_closes_at IS NOT NULL
     AND f.voting_deadline_reminded_at IS NULL
     AND f.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
     AND f.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes';

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      f.trip_id,
      tm.user_id,
      'reminder',
      'Voting closes soon',
      'Voting for "' || f.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_flight',
      f.id,
      f.title,
      t.title,
      NULL
    FROM public.transfer_flights f
    JOIN public.trips t ON t.id = f.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    LEFT JOIN public.notification_preferences np
      ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE f.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.transfer_flight_votes v
         WHERE v.flight_id = f.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;

    UPDATE public.transfer_flights
       SET voting_deadline_reminded_at = NOW()
     WHERE id = ANY(v_ids);
  END IF;

  PERFORM set_config('app.batch_push_pending', 'false', true);
  PERFORM set_config('app.voting_deadline_cron', 'false', true);

  RETURN v_total;
END;
$$;

----------------------------------------------------------------------
-- 8. Schedule pg_cron jobs (every 5 minutes, idempotent)
----------------------------------------------------------------------
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname IN ('close-expired-votes', 'create-voting-deadline-reminders');

SELECT cron.schedule(
  'close-expired-votes',
  '*/5 * * * *',
  $$SELECT private.close_expired_votes()$$
);

SELECT cron.schedule(
  'create-voting-deadline-reminders',
  '*/5 * * * *',
  $$SELECT private.create_voting_deadline_reminders()$$
);
