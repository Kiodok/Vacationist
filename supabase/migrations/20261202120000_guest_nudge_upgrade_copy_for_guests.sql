-- v1.40.0 — Guest Conversion batch, Item 4 (end-of-trip nudge).
--
-- private.create_guest_nudge_notifications() (latest body: 20260924110000_notification_cron_hygiene.sql)
-- already fires a day after a trip ends for every member with role IN ('participant', 'guest') who
-- has never organized a trip, telling them to "Plan your own trip! ... Create your own trip — it's
-- free!" That CTA is not actionable for a still-guest recipient — a guest cannot create a trip at
-- all without first creating a full account. Splitting the branch: participants keep the exact
-- existing copy/related_type ('guest_nudge', unchanged, zero regression risk); guests get a new
-- related_type ('guest_upgrade_nudge') pointed at account creation instead, with its own dedupe key
-- so a user who is a guest on one trip and a participant on another can receive both independently.
-- Function-body replace only — no schema change, no cron-schedule change.

CREATE OR REPLACE FUNCTION private.create_guest_nudge_notifications()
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
    SELECT tm.user_id, tm.trip_id, tm.role, t.title AS trip_title
    FROM public.trip_members tm
    JOIN public.trips t ON t.id = tm.trip_id
    LEFT JOIN public.notification_preferences np
      ON np.user_id = tm.user_id AND np.trip_id = tm.trip_id
    WHERE t.deleted_at IS NULL
      AND t.is_example = false
      AND t.end_date = CURRENT_DATE - 1
      AND tm.role IN ('participant', 'guest')
      AND COALESCE(np.reminder, TRUE)
      -- User has never been an organizer of any trip.
      AND NOT EXISTS (
        SELECT 1
        FROM public.trip_members tm2
        WHERE tm2.user_id = tm.user_id
          AND tm2.role    = 'organizer'
      )
      -- Dedup: no nudge of the role-appropriate kind already sent for this user+trip.
      AND NOT EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.user_id      = tm.user_id
          AND n.trip_id      = tm.trip_id
          AND n.related_type = (CASE WHEN tm.role = 'guest' THEN 'guest_upgrade_nudge' ELSE 'guest_nudge' END)
      )
  LOOP
    IF v_rec.role = 'guest' THEN
      INSERT INTO public.notifications (
        trip_id, user_id, type, title, body,
        related_type, related_id,
        context_entity, context_trip, context_creator
      ) VALUES (
        v_rec.trip_id,
        v_rec.user_id,
        'reminder',
        'Keep your trip access',
        'Create a free account to keep access to "' || v_rec.trip_title || '" and everything you added.',
        'guest_upgrade_nudge',
        v_rec.trip_id,
        NULL,
        v_rec.trip_title,
        NULL
      );
    ELSE
      INSERT INTO public.notifications (
        trip_id, user_id, type, title, body,
        related_type, related_id,
        context_entity, context_trip, context_creator
      ) VALUES (
        v_rec.trip_id,
        v_rec.user_id,
        'reminder',
        'Plan your own trip!',
        'You helped plan "' || v_rec.trip_title || '". Create your own trip — it''s free!',
        'guest_nudge',
        v_rec.trip_id,
        NULL,
        v_rec.trip_title,
        NULL
      );
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;
