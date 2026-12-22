-- v1.43.1: No-Date Dream Drafts
-- Allow trips to be created without fixed dates so groups can brainstorm early
-- and lock in dates later. Both dates must either be NULL together or set
-- together with end_date >= start_date.

ALTER TABLE public.trips
  ALTER COLUMN start_date DROP NOT NULL,
  ALTER COLUMN end_date DROP NOT NULL;

ALTER TABLE public.trips
  DROP CONSTRAINT IF EXISTS trips_dates_check;

ALTER TABLE public.trips
  ADD CONSTRAINT trips_dates_check CHECK (
    (start_date IS NULL AND end_date IS NULL)
    OR (start_date IS NOT NULL AND end_date IS NOT NULL AND end_date >= start_date)
  );

-- Enforce that activities cannot be scheduled on a specific date until the
-- parent trip has dates set, and still stay within start_date..end_date once set.
CREATE OR REPLACE FUNCTION public.check_activity_date_within_trip()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_start_date DATE;
  v_end_date   DATE;
BEGIN
  IF NEW.activity_date IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT t.start_date, t.end_date
    INTO v_start_date, v_end_date
    FROM public.trips t
   WHERE t.id = NEW.trip_id;

  IF v_start_date IS NULL OR v_end_date IS NULL THEN
    RAISE EXCEPTION 'Cannot set activity_date before trip dates are set';
  END IF;

  IF NEW.activity_date < v_start_date OR NEW.activity_date > v_end_date THEN
    RAISE EXCEPTION 'activity_date must be between trip start_date (%) and end_date (%)',
      v_start_date, v_end_date;
  END IF;

  RETURN NEW;
END;
$$;

-- Latest body carried forward from 20260924110000_notification_cron_hygiene.sql
-- with explicit start_date IS NOT NULL guard for readability.
CREATE OR REPLACE FUNCTION private.create_trip_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_trip     RECORD;
  v_days     INT;
  v_title    TEXT;
  v_body     TEXT;
  v_count    INT := 0;
  v_inserted INT;
  v_today    DATE := CURRENT_DATE;
BEGIN
  FOR v_trip IN
    SELECT id, title, start_date
    FROM public.trips
    WHERE deleted_at IS NULL
      AND is_example = false
      AND status = 'planning'
      AND start_date IS NOT NULL
      AND (start_date - v_today) IN (1, 3, 7)
  LOOP
    v_days := v_trip.start_date - v_today;

    -- Skip if we already created a trip-reminder for this trip today.
    -- related_type = 'trip' distinguishes automatic reminders from organizer
    -- nudges, which are inserted with related_type = NULL.
    IF EXISTS (
      SELECT 1
      FROM public.notifications
      WHERE trip_id      = v_trip.id
        AND type         = 'reminder'
        AND related_type = 'trip'
        AND created_at::date = v_today
      LIMIT 1
    ) THEN
      CONTINUE;
    END IF;

    IF v_days = 1 THEN
      v_title := 'Trip starts tomorrow: ' || v_trip.title;
      v_body  := 'Your trip starts tomorrow — time to get ready!';
    ELSE
      v_title := v_days || ' days until ' || v_trip.title;
      v_body  := 'Your trip starts in ' || v_days || ' days!';
    END IF;

    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      v_trip.id, tm.user_id, 'reminder', v_title, v_body,
      'trip', v_trip.id,
      NULL, NULL, NULL
    FROM public.trip_members tm
    LEFT JOIN public.notification_preferences np
      ON np.user_id = tm.user_id AND np.trip_id = tm.trip_id
    WHERE tm.trip_id = v_trip.id
      AND COALESCE(np.reminder, TRUE);

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_count := v_count + v_inserted;
  END LOOP;

  RETURN v_count;
END;
$$;

-- Latest body carried forward from 20260924110000_notification_cron_hygiene.sql.
-- Active dateless dream drafts now count as ongoing planning so users actively
-- brainstorming a draft do not receive "ready for your next trip?" nudges.
CREATE OR REPLACE FUNCTION private.create_planning_nudge_notifications()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rec   RECORD;
  v_count INT := 0;
BEGIN
  FOR v_rec IN
    SELECT picked.user_id, picked.trip_id, picked.trip_title
    FROM (
      -- Each user's most recently ended REAL trip (must be 14+ days ago).
      SELECT DISTINCT ON (tm.user_id)
        tm.user_id,
        t.id    AS trip_id,
        t.title AS trip_title
      FROM public.trip_members tm
      JOIN public.trips t ON t.id = tm.trip_id
      WHERE t.deleted_at IS NULL
        AND t.is_example = false
        AND t.end_date IS NOT NULL
        AND t.end_date < CURRENT_DATE - INTERVAL '14 days'
        -- User has no real trip that ended within the last 14 days, is upcoming,
        -- or is an active dateless dream draft.
        AND NOT EXISTS (
          SELECT 1
          FROM public.trip_members tm2
          JOIN public.trips t2 ON t2.id = tm2.trip_id
          WHERE tm2.user_id = tm.user_id
            AND t2.deleted_at IS NULL
            AND t2.is_example = false
            AND (
              (t2.end_date IS NULL AND t2.status NOT IN ('completed', 'archived'))
              OR t2.end_date >= CURRENT_DATE - INTERVAL '14 days'
            )
        )
        -- Spacing: no planning_nudge sent to this user in the last 14 days.
        AND NOT EXISTS (
          SELECT 1
          FROM public.notifications n
          WHERE n.user_id       = tm.user_id
            AND n.related_type  = 'planning_nudge'
            AND n.created_at   >= NOW() - INTERVAL '14 days'
        )
        -- Cap: at most 3 planning nudges per user, ever. Previously this re-fired every 14 days forever.
        AND (
          SELECT COUNT(*)
          FROM public.notifications n
          WHERE n.user_id      = tm.user_id
            AND n.related_type = 'planning_nudge'
        ) < 3
      ORDER BY tm.user_id, t.end_date DESC
    ) picked
    -- Preference gate AFTER picking the trip: a user who muted their latest trip must not be nudged
    -- "about" an older one instead.
    LEFT JOIN public.notification_preferences np
      ON np.user_id = picked.user_id AND np.trip_id = picked.trip_id
    WHERE COALESCE(np.reminder, TRUE)
  LOOP
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    ) VALUES (
      v_rec.trip_id,
      v_rec.user_id,
      'reminder',
      'Ready for your next trip?',
      '"' || v_rec.trip_title || '" was great! Start planning your next adventure.',
      'planning_nudge',
      v_rec.trip_id,
      NULL,
      v_rec.trip_title,
      NULL
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;
