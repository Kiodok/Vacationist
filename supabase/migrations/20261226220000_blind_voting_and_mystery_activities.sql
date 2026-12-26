-- v1.43.2: Blind Voting with Group Reveal + Mystery Surprise Activity Slot
--
-- 1. Blind Voting (activities + accommodations):
--    - blind_voting BOOLEAN NOT NULL DEFAULT FALSE
--    - votes_revealed_at TIMESTAMPTZ DEFAULT NULL
--    - RLS SELECT policies hide other members' votes while blind_voting = TRUE
--      AND voting_open = TRUE AND votes_revealed_at IS NULL. (Realtime respects
--      SELECT RLS per subscriber, so no votes leak over WebSockets either.)
--    - Auto-reveal triggers fire once all current trip members have voted
--      (even when auto_close = FALSE or a group_blocker is present).
--    - Organizer-only reveal_*_votes RPCs allow manual early reveal.
--    - get_trip_blind_vote_counts returns aggregate counts only (no voter IDs or
--      choices) so the UI can show "3 of 5 voted" without leaking privacy.
--
-- 2. Mystery Surprise Activity Slot (activities):
--    - is_mystery, mystery_hint (<=200 chars), mystery_reveal_date,
--      mystery_reveal_time (floating wall-clock digits), mystery_revealed_at.
--    - Organizer-only creation & reveal_mystery_activity RPC.
--    - private.create_activity_reminders() masks context_entity as
--      'Mystery Surprise' while unrevealed on the recipient's clock.
--
-- Backwards-compatible with live clients: all new columns have safe defaults,
-- and create_activity uses trailing DEFAULT parameters (single overload).

----------------------------------------------------------------------
-- 1. Columns
----------------------------------------------------------------------
ALTER TABLE public.activities
  ADD COLUMN blind_voting        BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN votes_revealed_at   TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN is_mystery          BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN mystery_hint        TEXT        DEFAULT NULL
    CONSTRAINT activities_mystery_hint_len CHECK (mystery_hint IS NULL OR char_length(mystery_hint) <= 200),
  ADD COLUMN mystery_reveal_date DATE        DEFAULT NULL,
  ADD COLUMN mystery_reveal_time TIME        DEFAULT NULL,
  ADD COLUMN mystery_revealed_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.accommodations
  ADD COLUMN blind_voting      BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN votes_revealed_at TIMESTAMPTZ DEFAULT NULL;

----------------------------------------------------------------------
-- 2. Replace create_activity cleanly (single overload)
--    Latest prior body: 20261223110000_link_preview_metadata.sql
----------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_activity(UUID, TEXT, TEXT, TEXT, NUMERIC, DATE, TIME, TIME, TEXT, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, JSONB);

CREATE FUNCTION public.create_activity(
  p_trip_id               UUID,
  p_title                 TEXT,
  p_description           TEXT    DEFAULT NULL,
  p_category              TEXT    DEFAULT NULL,
  p_cost_estimate         NUMERIC DEFAULT NULL,
  p_activity_date         DATE    DEFAULT NULL,
  p_start_time            TIME    DEFAULT NULL,
  p_end_time              TIME    DEFAULT NULL,
  p_external_url          TEXT    DEFAULT NULL,
  p_maps_url              TEXT    DEFAULT NULL,
  p_reservation_required  BOOLEAN DEFAULT FALSE,
  p_auto_close            BOOLEAN DEFAULT FALSE,
  p_documents_enabled     BOOLEAN DEFAULT FALSE,
  p_currency              TEXT    DEFAULT NULL,
  p_link_preview          JSONB   DEFAULT NULL,
  p_blind_voting          BOOLEAN DEFAULT FALSE,
  p_is_mystery            BOOLEAN DEFAULT FALSE,
  p_mystery_hint          TEXT    DEFAULT NULL,
  p_mystery_reveal_date   DATE    DEFAULT NULL,
  p_mystery_reveal_time   TIME    DEFAULT NULL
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

  IF v_mystery AND NOT private.is_trip_organizer(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only organizers can create mystery activities';
  END IF;

  v_currency := COALESCE(p_currency, (SELECT base_currency FROM public.trips WHERE id = p_trip_id));

  INSERT INTO public.activities (
    trip_id, title, description, category, cost_estimate,
    activity_date, start_time, end_time, external_url, maps_url,
    reservation_required, auto_close, documents_enabled, currency,
    link_preview, voting_open, blind_voting,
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

----------------------------------------------------------------------
-- 3. Update organizer permission triggers
--    Latest activity body: 20260610100000_fix_activity_auto_close_trigger_depth.sql
--    Latest accommodation body: 20260531100001_guard_auto_close_accommodations_flights.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_activity_update_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Allow system-level updates (e.g. auto_finalize_activity_voting running at
  -- pg_trigger_depth() >= 2) to bypass organizer checks.
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF (OLD.voting_open IS DISTINCT FROM NEW.voting_open)
     OR (OLD.status IS DISTINCT FROM NEW.status)
     OR (OLD.auto_close IS DISTINCT FROM NEW.auto_close)
     OR (OLD.blind_voting IS DISTINCT FROM NEW.blind_voting)
     OR (OLD.votes_revealed_at IS DISTINCT FROM NEW.votes_revealed_at)
     OR (OLD.is_mystery IS DISTINCT FROM NEW.is_mystery)
     OR (OLD.mystery_hint IS DISTINCT FROM NEW.mystery_hint)
     OR (OLD.mystery_reveal_date IS DISTINCT FROM NEW.mystery_reveal_date)
     OR (OLD.mystery_reveal_time IS DISTINCT FROM NEW.mystery_reveal_time)
     OR (OLD.mystery_revealed_at IS DISTINCT FROM NEW.mystery_revealed_at) THEN
    IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only organizers can change voting, blind voting, or mystery settings';
    END IF;
  END IF;

  IF OLD.trip_id IS DISTINCT FROM NEW.trip_id THEN
    RAISE EXCEPTION 'Cannot change trip_id';
  END IF;
  IF OLD.created_by IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Cannot change created_by';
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
  -- Allow system-level updates (e.g. auto_finalize_accommodation_voting running at
  -- pg_trigger_depth() >= 2) to bypass organizer checks.
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF (OLD.auto_close IS DISTINCT FROM NEW.auto_close)
     OR (OLD.blind_voting IS DISTINCT FROM NEW.blind_voting)
     OR (OLD.votes_revealed_at IS DISTINCT FROM NEW.votes_revealed_at) THEN
    IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
      RAISE EXCEPTION 'Only organizers can change auto_close or blind voting settings';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

----------------------------------------------------------------------
-- 4. RLS SELECT policies — hide other users' votes while blind & unrevealed
--    Latest body: 20260715100000_retain_votes_on_member_removal.sql
----------------------------------------------------------------------
DROP POLICY IF EXISTS "activity_votes_select_member" ON public.activity_votes;
CREATE POLICY "activity_votes_select_member"
  ON public.activity_votes FOR SELECT TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND private.is_trip_member(trip_id, user_id)
    AND (
      user_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.activities a
         WHERE a.id = activity_id
           AND (a.blind_voting = FALSE OR a.voting_open = FALSE OR a.votes_revealed_at IS NOT NULL)
      )
    )
  );

DROP POLICY IF EXISTS "accommodation_votes_select_member" ON public.accommodation_votes;
CREATE POLICY "accommodation_votes_select_member"
  ON public.accommodation_votes FOR SELECT TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND private.is_trip_member(trip_id, user_id)
    AND (
      user_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.accommodations a
         WHERE a.id = accommodation_id
           AND (a.blind_voting = FALSE OR a.voting_open = FALSE OR a.votes_revealed_at IS NOT NULL)
      )
    )
  );

----------------------------------------------------------------------
-- 5. Auto-reveal & auto-finalize triggers
--    Latest body: 20260715100000_retain_votes_on_member_removal.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_finalize_activity_voting()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id           UUID;
  v_voting_open       BOOLEAN;
  v_auto_close        BOOLEAN;
  v_blind_voting      BOOLEAN;
  v_votes_revealed_at TIMESTAMPTZ;
  v_member_count      INT;
  v_vote_count        INT;
  v_blocker_count     INT;
BEGIN
  SELECT a.trip_id, a.voting_open, a.auto_close, a.blind_voting, a.votes_revealed_at
    INTO v_trip_id, v_voting_open, v_auto_close, v_blind_voting, v_votes_revealed_at
    FROM public.activities a
   WHERE a.id = NEW.activity_id;

  IF NOT v_voting_open THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count
    FROM public.trip_members
   WHERE trip_id = v_trip_id;

  SELECT COUNT(*) INTO v_vote_count
    FROM public.activity_votes v
    JOIN public.trip_members tm
      ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.activity_id;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.activity_votes v
    JOIN public.trip_members tm
      ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.activity_id
     AND v.vote = 'group_blocker';

  -- Blind voting auto-reveals once every current member has voted, even when
  -- auto_close is off or a group_blocker was cast.
  IF v_blind_voting AND v_votes_revealed_at IS NULL AND v_member_count > 0 AND v_vote_count >= v_member_count THEN
    IF v_auto_close AND v_blocker_count = 0 THEN
      UPDATE public.activities
         SET voting_open = FALSE,
             votes_revealed_at = NOW()
       WHERE id = NEW.activity_id;
    ELSE
      UPDATE public.activities
         SET votes_revealed_at = NOW()
       WHERE id = NEW.activity_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT v_auto_close THEN
    RETURN NEW;
  END IF;

  IF v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.activities
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = NEW.activity_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.auto_finalize_accommodation_voting()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id           UUID;
  v_voting_open       BOOLEAN;
  v_auto_close        BOOLEAN;
  v_blind_voting      BOOLEAN;
  v_votes_revealed_at TIMESTAMPTZ;
  v_member_count      INT;
  v_vote_count        INT;
  v_blocker_count     INT;
BEGIN
  SELECT a.trip_id, a.voting_open, a.auto_close, a.blind_voting, a.votes_revealed_at
    INTO v_trip_id, v_voting_open, v_auto_close, v_blind_voting, v_votes_revealed_at
    FROM public.accommodations a
   WHERE a.id = NEW.accommodation_id;

  IF NOT v_voting_open THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count
    FROM public.trip_members
   WHERE trip_id = v_trip_id;

  SELECT COUNT(*) INTO v_vote_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm
      ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = NEW.accommodation_id;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm
      ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = NEW.accommodation_id
     AND v.vote = 'group_blocker';

  IF v_blind_voting AND v_votes_revealed_at IS NULL AND v_member_count > 0 AND v_vote_count >= v_member_count THEN
    IF v_auto_close AND v_blocker_count = 0 THEN
      UPDATE public.accommodations
         SET voting_open = FALSE,
             votes_revealed_at = NOW()
       WHERE id = NEW.accommodation_id;
    ELSE
      UPDATE public.accommodations
         SET votes_revealed_at = NOW()
       WHERE id = NEW.accommodation_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT v_auto_close THEN
    RETURN NEW;
  END IF;

  IF v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.accommodations
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = NEW.accommodation_id;
  END IF;

  RETURN NEW;
END;
$$;

----------------------------------------------------------------------
-- 6. close_*_voting RPCs — also stamp votes_revealed_at
--    Latest body: 20260620000000_blocker_as_workflow_escalation.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.close_activity_voting(p_activity_id UUID)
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
    RAISE EXCEPTION 'Only organizers can close voting';
  END IF;

  UPDATE public.activities
     SET voting_open = FALSE,
         votes_revealed_at = COALESCE(votes_revealed_at, NOW())
   WHERE id = p_activity_id;
  DELETE FROM public.activity_votes
   WHERE activity_id = p_activity_id AND vote = 'group_blocker';
END;
$$;

CREATE OR REPLACE FUNCTION public.close_accommodation_voting(p_accommodation_id UUID)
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
    RAISE EXCEPTION 'Only organizers can close voting';
  END IF;

  UPDATE public.accommodations
     SET voting_open = FALSE,
         votes_revealed_at = COALESCE(votes_revealed_at, NOW())
   WHERE id = p_accommodation_id;
  DELETE FROM public.accommodation_votes
   WHERE accommodation_id = p_accommodation_id AND vote = 'group_blocker';
END;
$$;

----------------------------------------------------------------------
-- 7. cleanup_votes_on_member_removal — also reveal blind votes if all
--    remaining current members have voted
--    Latest body: 20260715100000_retain_votes_on_member_removal.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_votes_on_member_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_member_count INT;
  v_trip_title   TEXT;
  v_member_name  TEXT;
  v_reason       TEXT;
BEGIN
  -- Votes are intentionally NOT deleted (since 20260715100000). They are hidden
  -- by RLS while the voter is not a member and restored on rejoin.

  -- Remove passenger rows from all vehicles in this trip
  DELETE FROM public.transfer_vehicle_passengers
  WHERE user_id = OLD.user_id
    AND vehicle_id IN (
      SELECT id FROM public.transfer_vehicles
      WHERE trip_id = OLD.trip_id AND deleted_at IS NULL
    );

  -- Remove prework preferences for this trip
  DELETE FROM public.prework_preferences
  WHERE user_id = OLD.user_id
    AND trip_id = OLD.trip_id;

  -- Re-evaluate auto-close and blind-vote reveal for remaining current members.
  SELECT COUNT(*) INTO v_member_count
  FROM public.trip_members
  WHERE trip_id = OLD.trip_id;

  IF v_member_count > 0 THEN
    -- Reveal blind activity votes where all remaining members have voted
    UPDATE public.activities a
       SET votes_revealed_at = NOW()
     WHERE a.trip_id = OLD.trip_id
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.blind_voting = TRUE
       AND a.votes_revealed_at IS NULL
       AND (
         SELECT COUNT(*) FROM public.activity_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.activity_id = a.id
       ) >= v_member_count;

    UPDATE public.activities a
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE a.trip_id = OLD.trip_id
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.auto_close = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM public.activity_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.activity_id = a.id AND v.vote = 'group_blocker'
       )
       AND (
         SELECT COUNT(*) FROM public.activity_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.activity_id = a.id
       ) >= v_member_count;

    -- Reveal blind accommodation votes where all remaining members have voted
    UPDATE public.accommodations a
       SET votes_revealed_at = NOW()
     WHERE a.trip_id = OLD.trip_id
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.blind_voting = TRUE
       AND a.votes_revealed_at IS NULL
       AND (
         SELECT COUNT(*) FROM public.accommodation_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.accommodation_id = a.id
       ) >= v_member_count;

    UPDATE public.accommodations a
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE a.trip_id = OLD.trip_id
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.auto_close = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM public.accommodation_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.accommodation_id = a.id AND v.vote = 'group_blocker'
       )
       AND (
         SELECT COUNT(*) FROM public.accommodation_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = a.trip_id AND tm.user_id = v.user_id
          WHERE v.accommodation_id = a.id
       ) >= v_member_count;

    UPDATE public.transfer_flights f
       SET voting_open = FALSE
     WHERE f.trip_id = OLD.trip_id
       AND f.deleted_at IS NULL
       AND f.voting_open = TRUE
       AND f.auto_close = TRUE
       AND NOT EXISTS (
         SELECT 1 FROM public.transfer_flight_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = f.trip_id AND tm.user_id = v.user_id
          WHERE v.flight_id = f.id AND v.vote = 'group_blocker'
       )
       AND (
         SELECT COUNT(*) FROM public.transfer_flight_votes v
           JOIN public.trip_members tm
             ON tm.trip_id = f.trip_id AND tm.user_id = v.user_id
          WHERE v.flight_id = f.id
       ) >= v_member_count;
  END IF;

  -- Notify remaining members that someone left or was removed.
  SELECT title INTO v_trip_title
  FROM public.trips
  WHERE id = OLD.trip_id AND deleted_at IS NULL;

  IF v_trip_title IS NULL THEN
    RETURN OLD;
  END IF;

  SELECT name INTO v_member_name
  FROM public.users
  WHERE id = OLD.user_id;

  v_reason := CASE WHEN auth.uid() = OLD.user_id THEN 'left' ELSE 'removed' END;

  PERFORM private.create_trip_notification(
    OLD.trip_id,
    OLD.user_id,
    'member_left',
    'Member left',
    NULL,
    NULL,
    NULL,
    v_reason,
    v_trip_title,
    v_member_name
  );

  RETURN OLD;
END;
$$;

----------------------------------------------------------------------
-- 8. New RPCs for Blind Voting reveal/counts and Mystery reveal
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_activity_votes(p_activity_id UUID)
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
    RAISE EXCEPTION 'Only organizers can reveal votes';
  END IF;

  UPDATE public.activities
     SET votes_revealed_at = COALESCE(votes_revealed_at, NOW())
   WHERE id = p_activity_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reveal_accommodation_votes(p_accommodation_id UUID)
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
    RAISE EXCEPTION 'Only organizers can reveal votes';
  END IF;

  UPDATE public.accommodations
     SET votes_revealed_at = COALESCE(votes_revealed_at, NOW())
   WHERE id = p_accommodation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reveal_mystery_activity(p_activity_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id    UUID;
  v_is_mystery BOOLEAN;
  v_caller     UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, is_mystery INTO v_trip_id, v_is_mystery
    FROM public.activities
   WHERE id = p_activity_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Activity not found';
  END IF;

  IF NOT v_is_mystery THEN
    RAISE EXCEPTION 'Activity is not a mystery activity';
  END IF;

  IF NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only organizers can reveal mystery activities';
  END IF;

  UPDATE public.activities
     SET mystery_revealed_at = COALESCE(mystery_revealed_at, NOW())
   WHERE id = p_activity_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_trip_blind_vote_counts(p_trip_id UUID)
RETURNS TABLE (
  entity_type TEXT,
  entity_id   UUID,
  vote_count  INT
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
STABLE
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  RETURN QUERY
  SELECT
    'activity'::TEXT AS entity_type,
    a.id             AS entity_id,
    COUNT(v.id)::INT AS vote_count
  FROM public.activities a
  LEFT JOIN public.activity_votes v
    ON v.activity_id = a.id
   AND private.is_trip_member(p_trip_id, v.user_id)
  WHERE a.trip_id = p_trip_id
    AND a.deleted_at IS NULL
    AND a.voting_open = TRUE
    AND a.blind_voting = TRUE
    AND a.votes_revealed_at IS NULL
  GROUP BY a.id

  UNION ALL

  SELECT
    'accommodation'::TEXT AS entity_type,
    acc.id                AS entity_id,
    COUNT(av.id)::INT     AS vote_count
  FROM public.accommodations acc
  LEFT JOIN public.accommodation_votes av
    ON av.accommodation_id = acc.id
   AND private.is_trip_member(p_trip_id, av.user_id)
  WHERE acc.trip_id = p_trip_id
    AND acc.deleted_at IS NULL
    AND acc.voting_open = TRUE
    AND acc.blind_voting = TRUE
    AND acc.votes_revealed_at IS NULL
  GROUP BY acc.id;
END;
$$;

----------------------------------------------------------------------
-- 9. Protect push reminders for unrevealed Mystery Activities
--    Latest body: 20260921110000_per_recipient_activity_reminders.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.create_activity_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count INT := 0;
BEGIN
  PERFORM set_config('app.batch_push_pending', 'true', true);

  WITH valid_tz AS MATERIALIZED (
    SELECT name FROM pg_catalog.pg_timezone_names
  ),
  due AS (
    SELECT
      a.id AS activity_id,
      CASE
        WHEN a.is_mystery = TRUE
             AND a.mystery_revealed_at IS NULL
             AND timezone(
                   z.tz,
                   COALESCE(a.mystery_reveal_date, a.activity_date)
                   + COALESCE(a.mystery_reveal_time, a.start_time, '00:00'::time)
                 ) > NOW()
        THEN 'Mystery Surprise'
        ELSE a.title
      END AS activity_title,
      t.id     AS trip_id,
      t.title  AS trip_title,
      tm.user_id
    FROM public.activities a
    JOIN public.trips t         ON t.id = a.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    JOIN public.users u         ON u.id = tm.user_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(
        (SELECT name FROM valid_tz WHERE name = u.timezone),
        (SELECT name FROM valid_tz WHERE name = t.timezone),
        'Europe/Berlin'
      ) AS tz
    ) z
    WHERE
      a.activity_date IS NOT NULL
      AND a.start_time IS NOT NULL
      AND a.deleted_at IS NULL
      AND a.status NOT IN ('completed', 'skipped')
      AND t.deleted_at IS NULL
      AND (a.activity_date + a.start_time)
            BETWEEN (NOW() AT TIME ZONE 'UTC') - INTERVAL '13 hours'
                AND (NOW() AT TIME ZONE 'UTC') + INTERVAL '16 hours'
      AND timezone(z.tz, a.activity_date + a.start_time)
            BETWEEN NOW() AND NOW() + INTERVAL '65 minutes'
      AND NOT EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.related_type = 'activity_reminder'
          AND n.related_id   = a.id
          AND n.user_id      = tm.user_id
          AND n.created_at   > NOW() - INTERVAL '2 hours'
      )
  )
  INSERT INTO public.notifications (
    trip_id, user_id, type, title, body,
    related_type, related_id,
    context_entity, context_trip, context_creator
  )
  SELECT
    d.trip_id,
    d.user_id,
    'reminder',
    'Activity starting soon',
    NULL,
    'activity_reminder',
    d.activity_id,
    d.activity_title,
    d.trip_title,
    NULL
  FROM due d;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM set_config('app.batch_push_pending', 'false', true);

  RETURN v_count;
END;
$$;
