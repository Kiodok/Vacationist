-- v1.43.3: Creator-Only Mystery Activity Visibility & Control
--
-- 1. Anyone on the trip (including guests) can create a mystery activity via create_activity().
-- 2. Only the creator (created_by = auth.uid()) can edit, configure mystery settings, or
--    early-reveal an unrevealed mystery activity. Everyone else (including organizers)
--    sees only the reserved slot + optional hint until reveal.
-- 3. Organizers may still soft-delete another member's unrevealed mystery activity for
--    moderation (without seeing its details). Guest creators may also soft-delete their
--    own mystery activity.
-- 4. All 4 activity notification paths mask the title to 'Mystery Surprise' while unrevealed:
--      - private.notify_new_activity()
--      - private.notify_activity_note_added()
--      - private.notify_schedule_change()
--      - private.create_activity_reminders() (creator receives the real title)
--
-- Backwards-compatible: keeps the exact 20-param create_activity() signature (single overload).

----------------------------------------------------------------------
-- 1. Helper: evaluate whether an activity's mystery details must be hidden
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_activity_mystery_hidden(
  p_is_mystery          BOOLEAN,
  p_mystery_revealed_at TIMESTAMPTZ,
  p_mystery_reveal_date DATE,
  p_mystery_reveal_time TIME,
  p_activity_date       DATE,
  p_start_time          TIME,
  p_tz                  TEXT DEFAULT 'Europe/Berlin'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tz          TEXT;
  v_reveal_date DATE := COALESCE(p_mystery_reveal_date, p_activity_date);
  v_reveal_time TIME := COALESCE(p_mystery_reveal_time, p_start_time, '00:00'::time);
BEGIN
  IF NOT COALESCE(p_is_mystery, FALSE) THEN
    RETURN FALSE;
  END IF;

  IF p_mystery_revealed_at IS NOT NULL THEN
    RETURN FALSE;
  END IF;

  IF v_reveal_date IS NULL THEN
    RETURN TRUE;
  END IF;

  SELECT name INTO v_tz
    FROM pg_catalog.pg_timezone_names
   WHERE name = p_tz
   LIMIT 1;

  v_tz := COALESCE(v_tz, 'Europe/Berlin');

  RETURN timezone(v_tz, v_reveal_date + v_reveal_time) > NOW();
END;
$$;

----------------------------------------------------------------------
-- 2. create_activity() — remove organizer-only gate for mystery activities
--    Latest prior body: 20261226220000_blind_voting_and_mystery_activities.sql
--    Exact same 20-parameter signature (single overload).
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_activity(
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
-- 3. reveal_mystery_activity() — creator-only early reveal
--    Latest prior body: 20261226220000_blind_voting_and_mystery_activities.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_mystery_activity(p_activity_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id    UUID;
  v_is_mystery BOOLEAN;
  v_created_by UUID;
  v_caller     UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, is_mystery, created_by
    INTO v_trip_id, v_is_mystery, v_created_by
    FROM public.activities
   WHERE id = p_activity_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Activity not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  IF NOT v_is_mystery THEN
    RAISE EXCEPTION 'Activity is not a mystery activity';
  END IF;

  IF v_created_by IS DISTINCT FROM v_caller THEN
    RAISE EXCEPTION 'Only the creator can reveal this mystery activity';
  END IF;

  UPDATE public.activities
     SET mystery_revealed_at = COALESCE(mystery_revealed_at, NOW())
   WHERE id = p_activity_id;
END;
$$;

----------------------------------------------------------------------
-- 4. soft_delete_activity() — allow organizers (moderation) AND creators
--    of mystery activities (including guests) to soft-delete.
--    Latest prior body: 20260512200000_create_activities_and_votes.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.soft_delete_activity(p_activity_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_trip_id    UUID;
  v_created_by UUID;
  v_is_mystery BOOLEAN;
  v_caller     UUID := auth.uid();
  v_role       TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, created_by, is_mystery
    INTO v_trip_id, v_created_by, v_is_mystery
    FROM public.activities
   WHERE id = p_activity_id AND deleted_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Activity not found';
  END IF;

  SELECT role INTO v_role
    FROM public.trip_members
   WHERE trip_id = v_trip_id AND user_id = v_caller;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  IF v_role = 'organizer' THEN
    -- organizer can soft-delete any activity for moderation
    NULL;
  ELSIF v_role = 'participant' AND v_created_by = v_caller THEN
    -- participant can delete own activity
    NULL;
  ELSIF v_is_mystery = TRUE AND v_created_by = v_caller THEN
    -- mystery creator (including guest) can delete own mystery activity
    NULL;
  ELSE
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.activities
     SET deleted_at = NOW()
   WHERE id = p_activity_id;
END;
$$;

----------------------------------------------------------------------
-- 5. check_activity_update_permissions() — creator-only mystery edits
--    Latest prior body: 20261226220000_blind_voting_and_mystery_activities.sql
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_activity_update_permissions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller              UUID := auth.uid();
  v_is_creator          BOOLEAN;
  v_is_organizer        BOOLEAN;
  v_tz                  TEXT;
  v_is_unrevealed       BOOLEAN;
  v_mystery_changed     BOOLEAN;
  v_converting_mystery  BOOLEAN;
  v_voting_changed      BOOLEAN;
BEGIN
  -- Allow system-level updates (e.g. auto_finalize_activity_voting running at
  -- pg_trigger_depth() >= 2) to bypass checks.
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF OLD.trip_id IS DISTINCT FROM NEW.trip_id THEN
    RAISE EXCEPTION 'Cannot change trip_id';
  END IF;
  IF OLD.created_by IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Cannot change created_by';
  END IF;

  v_is_creator := (OLD.created_by = v_caller);
  v_is_organizer := private.is_trip_organizer(NEW.trip_id, v_caller);

  -- Allow organizer soft-delete for moderation without exposing or editing details.
  IF OLD.deleted_at IS NULL
     AND NEW.deleted_at IS NOT NULL
     AND v_is_organizer
     AND OLD.title IS NOT DISTINCT FROM NEW.title
     AND OLD.description IS NOT DISTINCT FROM NEW.description
     AND OLD.is_mystery IS NOT DISTINCT FROM NEW.is_mystery
     AND OLD.mystery_hint IS NOT DISTINCT FROM NEW.mystery_hint
     AND OLD.mystery_reveal_date IS NOT DISTINCT FROM NEW.mystery_reveal_date
     AND OLD.mystery_reveal_time IS NOT DISTINCT FROM NEW.mystery_reveal_time
     AND OLD.mystery_revealed_at IS NOT DISTINCT FROM NEW.mystery_revealed_at
  THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(
    (SELECT u.timezone FROM public.users u WHERE u.id = OLD.created_by),
    (SELECT t.timezone FROM public.trips t WHERE t.id = OLD.trip_id),
    'Europe/Berlin'
  ) INTO v_tz;

  v_is_unrevealed := private.is_activity_mystery_hidden(
    OLD.is_mystery,
    OLD.mystery_revealed_at,
    OLD.mystery_reveal_date,
    OLD.mystery_reveal_time,
    OLD.activity_date,
    OLD.start_time,
    v_tz
  );

  -- Block non-creators (including organizers) from editing an unrevealed mystery activity.
  IF v_is_unrevealed AND NOT v_is_creator THEN
    RAISE EXCEPTION 'Only the creator can edit a mystery activity before it is revealed';
  END IF;

  v_mystery_changed :=
       (OLD.is_mystery IS DISTINCT FROM NEW.is_mystery)
    OR (OLD.mystery_hint IS DISTINCT FROM NEW.mystery_hint)
    OR (OLD.mystery_reveal_date IS DISTINCT FROM NEW.mystery_reveal_date)
    OR (OLD.mystery_reveal_time IS DISTINCT FROM NEW.mystery_reveal_time)
    OR (OLD.mystery_revealed_at IS DISTINCT FROM NEW.mystery_revealed_at);

  IF v_mystery_changed AND NOT v_is_creator THEN
    RAISE EXCEPTION 'Only the creator can change mystery settings';
  END IF;

  -- When the creator converts their own activity into a mystery activity,
  -- disable voting automatically so non-organizers do not trip the organizer gate.
  v_converting_mystery := (COALESCE(OLD.is_mystery, FALSE) = FALSE AND COALESCE(NEW.is_mystery, FALSE) = TRUE);
  IF v_converting_mystery AND v_is_creator THEN
    NEW.voting_open  := FALSE;
    NEW.auto_close   := FALSE;
    NEW.blind_voting := FALSE;
  END IF;

  v_voting_changed :=
       (OLD.voting_open IS DISTINCT FROM NEW.voting_open)
    OR (OLD.status IS DISTINCT FROM NEW.status)
    OR (OLD.auto_close IS DISTINCT FROM NEW.auto_close)
    OR (OLD.blind_voting IS DISTINCT FROM NEW.blind_voting)
    OR (OLD.votes_revealed_at IS DISTINCT FROM NEW.votes_revealed_at);

  IF v_voting_changed AND NOT v_converting_mystery AND NOT v_is_organizer THEN
    RAISE EXCEPTION 'Only organizers can change voting, blind voting, or status settings';
  END IF;

  RETURN NEW;
END;
$$;

----------------------------------------------------------------------
-- 6. Mask all 4 activity notification paths while mystery is unrevealed
----------------------------------------------------------------------

-- 6a. private.notify_new_activity()
--     Latest prior body: 20260608200000_notification_i18n_context.sql
CREATE OR REPLACE FUNCTION private.notify_new_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_trip_title    TEXT;
  v_trip_tz       TEXT;
  v_creator_name  TEXT;
  v_creator_tz    TEXT;
  v_display_title TEXT;
BEGIN
  SELECT title, timezone INTO v_trip_title, v_trip_tz
    FROM public.trips WHERE id = NEW.trip_id;
  SELECT name, timezone INTO v_creator_name, v_creator_tz
    FROM public.users WHERE id = NEW.created_by;

  v_display_title := CASE
    WHEN private.is_activity_mystery_hidden(
      NEW.is_mystery,
      NEW.mystery_revealed_at,
      NEW.mystery_reveal_date,
      NEW.mystery_reveal_time,
      NEW.activity_date,
      NEW.start_time,
      COALESCE(v_creator_tz, v_trip_tz, 'Europe/Berlin')
    )
    THEN 'Mystery Surprise'
    ELSE NEW.title
  END;

  PERFORM private.create_trip_notification(
    NEW.trip_id,
    NEW.created_by,
    'new_activity',
    'New activity added',
    COALESCE(v_creator_name, 'Someone') || ' added "' || v_display_title
      || '" to "' || COALESCE(v_trip_title, 'your trip') || '".',
    'activity',
    NEW.id,
    v_display_title,
    v_trip_title,
    v_creator_name
  );
  RETURN NEW;
END;
$$;

-- 6b. private.notify_activity_note_added()
--     Latest prior body: 20260612120000_activity_note_notif_and_lost_found_case_type.sql
CREATE OR REPLACE FUNCTION private.notify_activity_note_added()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_activity_title TEXT;
  v_trip_title     TEXT;
  v_trip_tz        TEXT;
  v_creator_name   TEXT;
  v_owner_tz       TEXT;
  v_is_mystery     BOOLEAN;
  v_revealed_at    TIMESTAMPTZ;
  v_reveal_date    DATE;
  v_reveal_time    TIME;
  v_activity_date  DATE;
  v_start_time     TIME;
  v_display_title  TEXT;
BEGIN
  SELECT a.title, a.is_mystery, a.mystery_revealed_at, a.mystery_reveal_date,
         a.mystery_reveal_time, a.activity_date, a.start_time,
         t.title, t.timezone, owner_u.timezone
    INTO v_activity_title, v_is_mystery, v_revealed_at, v_reveal_date,
         v_reveal_time, v_activity_date, v_start_time,
         v_trip_title, v_trip_tz, v_owner_tz
    FROM public.activities a
    JOIN public.trips t ON t.id = a.trip_id
    LEFT JOIN public.users owner_u ON owner_u.id = a.created_by
   WHERE a.id = NEW.activity_id;

  SELECT name INTO v_creator_name FROM public.users WHERE id = NEW.created_by;

  v_display_title := CASE
    WHEN private.is_activity_mystery_hidden(
      v_is_mystery,
      v_revealed_at,
      v_reveal_date,
      v_reveal_time,
      v_activity_date,
      v_start_time,
      COALESCE(v_owner_tz, v_trip_tz, 'Europe/Berlin')
    )
    THEN 'Mystery Surprise'
    ELSE v_activity_title
  END;

  PERFORM private.create_trip_notification(
    NEW.trip_id,
    NEW.created_by,          -- exclude the note author
    'activity_note',
    'Note added',
    COALESCE(v_creator_name, 'Someone')
      || ' added a note to "'
      || COALESCE(v_display_title, 'an activity')
      || '" in "'
      || COALESCE(v_trip_title, 'your trip')
      || '".',
    'activity',
    NEW.activity_id,
    v_display_title,         -- context_entity = activity title (masked when unrevealed mystery)
    v_trip_title,            -- context_trip
    v_creator_name           -- context_creator
  );

  RETURN NEW;
END;
$$;

-- 6c. private.notify_schedule_change()
--     Latest prior body: 20260608200000_notification_i18n_context.sql
CREATE OR REPLACE FUNCTION private.notify_schedule_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_trip_title    TEXT;
  v_trip_tz       TEXT;
  v_owner_tz      TEXT;
  v_display_title TEXT;
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NOT (
    NEW.activity_date IS DISTINCT FROM OLD.activity_date OR
    NEW.start_time    IS DISTINCT FROM OLD.start_time    OR
    NEW.end_time      IS DISTINCT FROM OLD.end_time
  ) THEN
    RETURN NEW;
  END IF;

  SELECT title, timezone INTO v_trip_title, v_trip_tz
    FROM public.trips WHERE id = NEW.trip_id;
  SELECT timezone INTO v_owner_tz
    FROM public.users WHERE id = NEW.created_by;

  v_display_title := CASE
    WHEN private.is_activity_mystery_hidden(
      NEW.is_mystery,
      NEW.mystery_revealed_at,
      NEW.mystery_reveal_date,
      NEW.mystery_reveal_time,
      NEW.activity_date,
      NEW.start_time,
      COALESCE(v_owner_tz, v_trip_tz, 'Europe/Berlin')
    )
    THEN 'Mystery Surprise'
    ELSE NEW.title
  END;

  PERFORM private.create_trip_notification(
    NEW.trip_id,
    auth.uid(),
    'schedule_change',
    'Schedule updated',
    '"' || v_display_title || '" in "' || COALESCE(v_trip_title, 'your trip')
      || '" has been rescheduled.',
    'activity',
    NEW.id,
    v_display_title,
    v_trip_title,
    NULL
  );
  RETURN NEW;
END;
$$;

-- 6d. private.create_activity_reminders()
--     Creator sees the real title; everyone else sees 'Mystery Surprise' while unrevealed.
--     Latest prior body: 20261226220000_blind_voting_and_mystery_activities.sql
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
        WHEN tm.user_id = a.created_by
        THEN a.title
        WHEN a.is_mystery = TRUE
             AND a.mystery_revealed_at IS NULL
             AND (
               COALESCE(a.mystery_reveal_date, a.activity_date) IS NULL
               OR timezone(
                    z.tz,
                    COALESCE(a.mystery_reveal_date, a.activity_date)
                    + COALESCE(a.mystery_reveal_time, a.start_time, '00:00'::time)
                  ) > NOW()
             )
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
