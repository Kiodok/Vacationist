-- v1.43.3: Passport & ID Expiry Reminders (upcoming-trip + trip-independent)
--
-- 1. Allow trip-independent notifications (notifications.trip_id nullable).
-- 2. Add metadata-only RPC public.get_my_travel_document_expiry_summary() returning
--    only (id, document_type, expiry_date) — zero encrypted PII, safe without biometric prompt.
-- 3. Add private.create_document_expiry_reminders() + daily pg_cron job (09:00 UTC):
--    - Upcoming trips (0..90 days away, real non-deleted trips, honours np.reminder):
--        passport < end_date + 6 months; id_card < end_date + 3 months.
--        Buckets: 90d / 30d / 7d before start_date (deduped per user+trip+doc per bucket).
--    - Trip-independent (saved doc expired or within 6mo passport / 3mo ID card of today):
--        skips if a trip-linked reminder for that doc fired in the last 14 days.
--        trip_id is NULL; routed to /(tabs)/profile.
--
-- Backwards-compatible: existing notifications all have non-null trip_id, and all
-- read/mark-read/delete RPCs already guard with (p_trip_id IS NULL OR trip_id = p_trip_id).

----------------------------------------------------------------------
-- 1. Allow trip-independent notifications
----------------------------------------------------------------------
ALTER TABLE public.notifications ALTER COLUMN trip_id DROP NOT NULL;

----------------------------------------------------------------------
-- 2. Metadata-only expiry summary RPC (no PII decryption)
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_travel_document_expiry_summary()
RETURNS TABLE (
  id            UUID,
  document_type TEXT,
  expiry_date   DATE
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  SELECT
    d.id,
    d.document_type,
    d.expiry_date
  FROM public.user_travel_documents d
  WHERE d.user_id = v_caller
  ORDER BY d.document_type;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_travel_document_expiry_summary() TO authenticated;

----------------------------------------------------------------------
-- 3. Daily reminder cron function
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.create_document_expiry_reminders()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today    DATE := CURRENT_DATE;
  v_count    INT  := 0;
  v_inserted INT  := 0;
BEGIN
  -- Defer push dispatch to private.dispatch_pending_push_notifications() (depth 0)
  -- matching create_activity_reminders().
  PERFORM set_config('app.batch_push_pending', 'true', true);

  -- Part A: Upcoming-trip reminders (0..90 days before start_date)
  WITH candidates AS (
    SELECT
      d.id AS document_id,
      d.user_id,
      d.document_type,
      d.expiry_date,
      t.id AS trip_id,
      t.title AS trip_title,
      t.start_date,
      COALESCE(t.end_date, t.start_date) AS effective_end,
      CASE WHEN d.document_type = 'passport' THEN 6 ELSE 3 END AS required_months,
      (t.start_date - v_today) AS days_until
    FROM public.user_travel_documents d
    JOIN public.trip_members tm ON tm.user_id = d.user_id
    JOIN public.trips t ON t.id = tm.trip_id
    LEFT JOIN public.notification_preferences np
      ON np.user_id = d.user_id AND np.trip_id = t.id
    WHERE d.expiry_date IS NOT NULL
      AND t.deleted_at IS NULL
      AND t.is_example = false
      AND t.start_date IS NOT NULL
      AND t.start_date >= v_today
      AND t.start_date <= v_today + 90
      AND COALESCE(np.reminder, TRUE)
      AND d.expiry_date < (
        COALESCE(t.end_date, t.start_date)
        + make_interval(months => CASE WHEN d.document_type = 'passport' THEN 6 ELSE 3 END)
      )
  ),
  flagged AS (
    SELECT
      c.*,
      CASE
        WHEN c.expiry_date < c.start_date THEN 'doc_expiry_trip_expired'
        WHEN c.expiry_date <= c.effective_end THEN 'doc_expiry_trip_during'
        ELSE 'doc_expiry_trip_window'
      END AS rel_type,
      CASE
        WHEN c.document_type = 'passport' THEN 'Passport'
        ELSE 'ID card'
      END AS doc_label,
      CASE
        WHEN c.days_until <= 7 THEN '7d'
        WHEN c.days_until <= 30 THEN '30d'
        ELSE '90d'
      END AS bucket
    FROM candidates c
  ),
  deduped AS (
    SELECT DISTINCT ON (f.user_id, f.document_id, f.trip_id) f.*
    FROM flagged f
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = f.user_id
        AND n.trip_id = f.trip_id
        AND n.related_id = f.document_id
        AND n.related_type IN ('doc_expiry_trip_expired', 'doc_expiry_trip_during', 'doc_expiry_trip_window')
        AND (
          (f.bucket = '90d')
          OR (f.bucket = '30d' AND n.created_at::date >= f.start_date - 30)
          OR (f.bucket = '7d' AND n.created_at::date >= f.start_date - 7)
        )
    )
    ORDER BY f.user_id, f.document_id, f.trip_id, f.start_date ASC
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
    CASE
      WHEN d.rel_type = 'doc_expiry_trip_expired' THEN d.doc_label || ' expired before trip'
      WHEN d.rel_type = 'doc_expiry_trip_during'  THEN d.doc_label || ' expires during trip'
      ELSE d.doc_label || ' validity check'
    END,
    CASE
      WHEN d.rel_type = 'doc_expiry_trip_expired'
        THEN 'Your ' || d.doc_label || ' expires before "' || d.trip_title || '" (' || to_char(d.expiry_date, 'YYYY-MM-DD') || '). Renew it in time.'
      WHEN d.rel_type = 'doc_expiry_trip_during'
        THEN 'Your ' || d.doc_label || ' expires during "' || d.trip_title || '" (' || to_char(d.expiry_date, 'YYYY-MM-DD') || ').'
      ELSE 'Your ' || d.doc_label || ' (' || to_char(d.expiry_date, 'YYYY-MM-DD') || ') may fall below common validity rules for "' || d.trip_title || '".'
    END,
    d.rel_type,
    d.document_id,
    d.document_type,
    d.trip_title,
    to_char(d.expiry_date, 'YYYY-MM-DD')
  FROM deduped d;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  v_count := v_count + v_inserted;

  -- Part B: Trip-independent reminders (expired or within 6mo passport / 3mo ID card of today)
  WITH standalone AS (
    SELECT
      d.id AS document_id,
      d.user_id,
      d.document_type,
      d.expiry_date,
      CASE WHEN d.document_type = 'passport' THEN 'Passport' ELSE 'ID card' END AS doc_label,
      CASE
        WHEN d.expiry_date < v_today THEN 'doc_expiry_standalone_expired'
        ELSE 'doc_expiry_standalone_soon'
      END AS rel_type,
      (d.expiry_date - v_today) AS days_left
    FROM public.user_travel_documents d
    WHERE d.expiry_date IS NOT NULL
      AND d.expiry_date < (
        v_today
        + make_interval(months => CASE WHEN d.document_type = 'passport' THEN 6 ELSE 3 END)
      )
      -- Avoid double-notifying if an upcoming-trip reminder for this doc fired recently.
      AND NOT EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.user_id = d.user_id
          AND n.related_id = d.document_id
          AND n.related_type IN ('doc_expiry_trip_expired', 'doc_expiry_trip_during', 'doc_expiry_trip_window')
          AND n.created_at >= NOW() - INTERVAL '14 days'
      )
  ),
  standalone_deduped AS (
    SELECT s.*
    FROM standalone s
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.notifications n
      WHERE n.user_id = s.user_id
        AND n.related_id = s.document_id
        AND n.related_type = s.rel_type
        AND (
          (s.rel_type = 'doc_expiry_standalone_expired' AND n.created_at >= NOW() - INTERVAL '90 days')
          OR (s.rel_type = 'doc_expiry_standalone_soon' AND s.days_left <= 30 AND n.created_at >= NOW() - INTERVAL '30 days')
          OR (s.rel_type = 'doc_expiry_standalone_soon' AND s.days_left > 30 AND n.created_at >= NOW() - INTERVAL '60 days')
        )
    )
  )
  INSERT INTO public.notifications (
    trip_id, user_id, type, title, body,
    related_type, related_id,
    context_entity, context_trip, context_creator
  )
  SELECT
    NULL,
    s.user_id,
    'reminder',
    CASE
      WHEN s.rel_type = 'doc_expiry_standalone_expired' THEN s.doc_label || ' expired'
      ELSE s.doc_label || ' expiring soon'
    END,
    CASE
      WHEN s.rel_type = 'doc_expiry_standalone_expired'
        THEN 'Your saved ' || s.doc_label || ' expired on ' || to_char(s.expiry_date, 'YYYY-MM-DD') || '. Update it before your next trip.'
      ELSE 'Your saved ' || s.doc_label || ' expires on ' || to_char(s.expiry_date, 'YYYY-MM-DD') || '. Check if you need to renew it soon.'
    END,
    s.rel_type,
    s.document_id,
    s.document_type,
    NULL,
    to_char(s.expiry_date, 'YYYY-MM-DD')
  FROM standalone_deduped s;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  v_count := v_count + v_inserted;

  PERFORM set_config('app.batch_push_pending', 'false', true);

  RETURN v_count;
END;
$$;

----------------------------------------------------------------------
-- 4. Schedule daily cron job (09:00 UTC)
----------------------------------------------------------------------
SELECT cron.unschedule('document-expiry-reminders-daily')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'document-expiry-reminders-daily'
);

SELECT cron.schedule(
  'document-expiry-reminders-daily',
  '0 9 * * *',
  $$SELECT private.create_document_expiry_reminders();$$
);
