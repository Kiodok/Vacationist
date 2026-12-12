-- v1.41.0 Growth Loop batch, Item 2.4 — "sleeper" nudge for converted-but-dormant users.
-- finalize_guest_account_upgrade() (v1.40.0, 20261202100000) flips users.is_guest to false
-- but never recorded *when* that happened, so there was no durable signal to key a cohort
-- window off. Adds guest_upgraded_at and a daily cron that nudges a converted user, every 30
-- days, for as long as they haven't organized a trip of their own — and stops permanently the
-- moment they do.

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS guest_upgraded_at TIMESTAMPTZ;

-- CREATE OR REPLACE carries forward the full body of 20261202100000_finalize_guest_account_upgrade.sql
-- (confirmed the latest/only definition) plus one new line setting guest_upgraded_at.
CREATE OR REPLACE FUNCTION public.finalize_guest_account_upgrade()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, true) THEN
    RAISE EXCEPTION 'A real identity must be linked before finalizing the upgrade';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_caller AND is_guest) THEN
    RETURN;
  END IF;

  SET LOCAL session_replication_role = 'replica';

  UPDATE public.users SET is_guest = false, guest_upgraded_at = NOW() WHERE id = v_caller;
  UPDATE public.trip_members SET role = 'participant' WHERE user_id = v_caller AND role = 'guest';
END;
$$;

----------------------------------------------------------------------
-- private.create_sleeper_nudge_notifications()
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.create_sleeper_nudge_notifications()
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
    SELECT
      u.id AS user_id,
      (
        SELECT tm.trip_id FROM public.trip_members tm
        WHERE tm.user_id = u.id
        ORDER BY tm.joined_at DESC
        LIMIT 1
      ) AS trip_id,
      (
        SELECT t.title FROM public.trip_members tm
        JOIN public.trips t ON t.id = tm.trip_id
        WHERE tm.user_id = u.id
        ORDER BY tm.joined_at DESC
        LIMIT 1
      ) AS trip_title
    FROM public.users u
    WHERE u.guest_upgraded_at IS NOT NULL
      AND u.guest_upgraded_at <= NOW() - INTERVAL '30 days'
      -- Permanent stop condition: never fires again once the user has organized any trip.
      AND NOT EXISTS (
        SELECT 1 FROM public.trip_members tm2
        WHERE tm2.user_id = u.id AND tm2.role = 'organizer'
      )
      -- Rolling dedup: nudge again every 30 days, not one-shot.
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id      = u.id
          AND n.related_type = 'sleeper_nudge'
          AND n.created_at  >= NOW() - INTERVAL '30 days'
      )
  LOOP
    IF v_rec.trip_id IS NULL THEN
      CONTINUE;
    END IF;

    -- context_trip is set (though unused by the client's static template) purely so the
    -- client's hasContext gate renders the German template instead of this English DB
    -- fallback text — same trick create_review_nudge_cron (20260619120000) already uses.
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body, related_type, related_id, context_trip
    ) VALUES (
      v_rec.trip_id,
      v_rec.user_id,
      'reminder',
      'Ready to plan your own trip?',
      'Create one in seconds. It''s free.',
      'sleeper_nudge',
      v_rec.user_id,
      v_rec.trip_title
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

----------------------------------------------------------------------
-- Schedule: daily at 13:00 UTC (offset from the 11:00/12:00 nudge crons)
----------------------------------------------------------------------
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'create-sleeper-nudge-notifications';

SELECT cron.schedule(
  'create-sleeper-nudge-notifications',
  '0 13 * * *',
  $$SELECT private.create_sleeper_nudge_notifications()$$
);
