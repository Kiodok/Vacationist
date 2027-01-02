-- Read-only, service_role-only RPC backing scripts/signups-report.mjs (npm run signups:report).
-- Aggregates Monthly Active Users (MAU) across auth.sessions / auth.refresh_tokens, non-example
-- public.* product writes, and push-token updates, returning p_months complete calendar months
-- plus the current month-to-date (all normalized in UTC).
--
-- Notes:
--   - Excludes the Deleted User anonymization sentinel (00000000-0000-0000-0000-000000000000).
--   - Excludes is_example = true demo trips from product_writes and real_trips_created.
--   - Deliberately excludes public.trip_tab_reads (baseline-seeded for historical members on 2027-01-02).
--   - Locked down to service_role only (never callable by anon or authenticated clients).

CREATE OR REPLACE FUNCTION public.get_monthly_active_users_report(
  p_months INTEGER DEFAULT 6
)
RETURNS TABLE (
  month                 TEXT,
  is_current_month      BOOLEAN,
  total_mau             INTEGER,
  full_mau              INTEGER,
  guest_mau             INTEGER,
  new_mau               INTEGER,
  returning_mau         INTEGER,
  returning_full_mau    INTEGER,
  auth_active_mau       INTEGER,
  engaged_real_trip_mau INTEGER,
  engaged_full_mau      INTEGER,
  real_trips_created    INTEGER,
  retained_next_month   INTEGER,
  rt_active_mau         INTEGER,
  users_2plus_days      INTEGER,
  avg_active_days       NUMERIC,
  ios_native_users      INTEGER,
  android_native_users  INTEGER,
  mobile_web_users      INTEGER,
  desktop_web_users     INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH params AS (
    SELECT LEAST(GREATEST(COALESCE(p_months, 6), 1), 24) AS n_months
  ),
  bounds AS (
    SELECT date_trunc('month', now() AT TIME ZONE 'UTC') AS cur_month_utc
  ),
  months AS (
    SELECT generate_series(
      (SELECT cur_month_utc FROM bounds) - make_interval(months => (SELECT n_months FROM params)),
      (SELECT cur_month_utc FROM bounds),
      '1 month'::interval
    ) AT TIME ZONE 'UTC' AS m
  ),
  win AS (
    SELECT min(m) AS start_ts, max(m) + interval '1 month' AS end_ts FROM months
  ),
  auth_events AS (
    SELECT user_id::uuid AS uid, date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m
    FROM auth.sessions, win
    WHERE created_at >= win.start_ts AND created_at < win.end_ts
    UNION
    SELECT user_id::uuid AS uid, date_trunc('month', refreshed_at) AT TIME ZONE 'UTC' AS m
    FROM auth.sessions, win
    WHERE refreshed_at IS NOT NULL
      AND (refreshed_at AT TIME ZONE 'UTC') >= win.start_ts
      AND (refreshed_at AT TIME ZONE 'UTC') < win.end_ts
    UNION
    SELECT user_id::uuid AS uid, date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m
    FROM auth.refresh_tokens, win
    WHERE user_id IS NOT NULL AND user_id <> ''
      AND created_at >= win.start_ts AND created_at < win.end_ts
    UNION
    SELECT user_id::uuid AS uid, date_trunc('month', updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m
    FROM auth.refresh_tokens, win
    WHERE user_id IS NOT NULL AND user_id <> ''
      AND updated_at >= win.start_ts AND updated_at < win.end_ts
  ),
  real_trips AS (
    SELECT id FROM public.trips WHERE is_example = false
  ),
  product_writes AS (
    SELECT created_by AS uid, date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.trips WHERE is_example = false AND created_by IS NOT NULL
    UNION
    SELECT created_by AS uid, date_trunc('month', updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.trips WHERE is_example = false AND created_by IS NOT NULL AND updated_at > created_at + interval '1 minute'
    UNION
    SELECT tm.user_id AS uid, date_trunc('month', tm.joined_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.trip_members tm JOIN real_trips rt ON rt.id = tm.trip_id
    UNION
    SELECT a.created_by AS uid, date_trunc('month', a.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.activities a JOIN real_trips rt ON rt.id = a.trip_id WHERE a.created_by IS NOT NULL
    UNION
    SELECT v.user_id AS uid, date_trunc('month', v.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.activity_votes v JOIN real_trips rt ON rt.id = v.trip_id
    UNION
    SELECT v.user_id AS uid, date_trunc('month', v.updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.activity_votes v JOIN real_trips rt ON rt.id = v.trip_id
    UNION
    SELECT v.user_id AS uid, date_trunc('month', v.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.accommodation_votes v JOIN real_trips rt ON rt.id = v.trip_id
    UNION
    SELECT v.user_id AS uid, date_trunc('month', v.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_flight_votes v JOIN real_trips rt ON rt.id = v.trip_id
    UNION
    SELECT ac.created_by AS uid, date_trunc('month', ac.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.accommodations ac JOIN real_trips rt ON rt.id = ac.trip_id WHERE ac.created_by IS NOT NULL
    UNION
    SELECT e.created_by AS uid, date_trunc('month', e.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.expenses e JOIN real_trips rt ON rt.id = e.trip_id WHERE e.created_by IS NOT NULL
    UNION
    SELECT e.updated_by AS uid, date_trunc('month', e.updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.expenses e JOIN real_trips rt ON rt.id = e.trip_id WHERE e.updated_by IS NOT NULL
    UNION
    SELECT s.created_by AS uid, date_trunc('month', s.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.shopping_lists s JOIN real_trips rt ON rt.id = s.trip_id WHERE s.created_by IS NOT NULL
    UNION
    SELECT s.created_by AS uid, date_trunc('month', s.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.shopping_items s JOIN real_trips rt ON rt.id = s.trip_id WHERE s.created_by IS NOT NULL
    UNION
    SELECT p.user_id AS uid, date_trunc('month', p.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.packing_items p JOIN real_trips rt ON rt.id = p.trip_id
    UNION
    SELECT p.created_by AS uid, date_trunc('month', p.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.shared_packing_items p JOIN real_trips rt ON rt.id = p.trip_id WHERE p.created_by IS NOT NULL
    UNION
    SELECT msg.created_by AS uid, date_trunc('month', msg.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.trip_messages msg JOIN real_trips rt ON rt.id = msg.trip_id WHERE msg.created_by IS NOT NULL
    UNION
    SELECT n.created_by AS uid, date_trunc('month', n.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.trip_notes n JOIN real_trips rt ON rt.id = n.trip_id WHERE n.created_by IS NOT NULL
    UNION
    SELECT n.created_by AS uid, date_trunc('month', n.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.activity_notes n JOIN public.activities a ON a.id = n.activity_id JOIN real_trips rt ON rt.id = a.trip_id WHERE n.created_by IS NOT NULL
    UNION
    SELECT n.created_by AS uid, date_trunc('month', n.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.accommodation_notes n JOIN public.accommodations ac ON ac.id = n.accommodation_id JOIN real_trips rt ON rt.id = ac.trip_id WHERE n.created_by IS NOT NULL
    UNION
    SELECT r.created_by AS uid, date_trunc('month', r.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.recipes r JOIN real_trips rt ON rt.id = r.trip_id WHERE r.created_by IS NOT NULL
    UNION
    SELECT tf.created_by AS uid, date_trunc('month', tf.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_flights tf JOIN real_trips rt ON rt.id = tf.trip_id WHERE tf.created_by IS NOT NULL
    UNION
    SELECT tv.created_by AS uid, date_trunc('month', tv.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_vehicles tv JOIN real_trips rt ON rt.id = tv.trip_id WHERE tv.created_by IS NOT NULL
    UNION
    SELECT tp.created_by AS uid, date_trunc('month', tp.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_public_transport tp JOIN real_trips rt ON rt.id = tp.trip_id WHERE tp.created_by IS NOT NULL
    UNION
    SELECT tr.created_by AS uid, date_trunc('month', tr.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_rentals tr JOIN real_trips rt ON rt.id = tr.trip_id WHERE tr.created_by IS NOT NULL
    UNION
    SELECT it.created_by AS uid, date_trunc('month', it.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.invite_tokens it JOIN real_trips rt ON rt.id = it.trip_id WHERE it.created_by IS NOT NULL
    UNION
    SELECT sr.settled_by AS uid, date_trunc('month', sr.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.settlement_receipts sr JOIN real_trips rt ON rt.id = sr.trip_id WHERE sr.settled_by IS NOT NULL
    UNION
    SELECT ed.uploaded_by AS uid, date_trunc('month', ed.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.expense_documents ed JOIN real_trips rt ON rt.id = ed.trip_id WHERE ed.uploaded_by IS NOT NULL
    UNION
    SELECT ad.user_id AS uid, date_trunc('month', ad.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.activity_documents ad JOIN real_trips rt ON rt.id = ad.trip_id WHERE ad.user_id IS NOT NULL
    UNION
    SELECT td.user_id AS uid, date_trunc('month', td.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.transfer_documents td JOIN real_trips rt ON rt.id = td.trip_id WHERE td.user_id IS NOT NULL
    UNION
    SELECT pt.created_by AS uid, date_trunc('month', pt.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.prework_topics pt JOIN real_trips rt ON rt.id = pt.trip_id WHERE pt.created_by IS NOT NULL
    UNION
    SELECT pp.user_id AS uid, date_trunc('month', pp.updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.prework_preferences pp JOIN public.prework_topics pt ON pt.id = pp.topic_id JOIN real_trips rt ON rt.id = pt.trip_id
    UNION
    SELECT lf.created_by AS uid, date_trunc('month', lf.created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m FROM public.lost_found_cases lf JOIN real_trips rt ON rt.id = lf.trip_id WHERE lf.created_by IS NOT NULL
  ),
  product_writes_window AS (
    SELECT pw.uid, pw.m
    FROM product_writes pw, win
    WHERE pw.m >= win.start_ts AND pw.m < win.end_ts
      AND pw.uid <> '00000000-0000-0000-0000-000000000000'::uuid
  ),
  token_events AS (
    SELECT user_id AS uid, date_trunc('month', updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m
    FROM public.user_push_tokens, win
    WHERE updated_at >= win.start_ts AND updated_at < win.end_ts
    UNION
    SELECT user_id AS uid, date_trunc('month', updated_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m
    FROM public.web_push_subscriptions, win
    WHERE updated_at >= win.start_ts AND updated_at < win.end_ts
  ),
  all_active AS (
    SELECT uid, m FROM auth_events
    UNION
    SELECT uid, m FROM product_writes_window
    UNION
    SELECT uid, m FROM token_events
  ),
  enriched AS (
    SELECT a.m,
           a.uid,
           COALESCE(pu.is_guest, au.is_anonymous, false) AS is_guest,
           (date_trunc('month', COALESCE(pu.created_at, au.created_at) AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') = a.m AS is_new_in_month,
           EXISTS (SELECT 1 FROM auth_events ae WHERE ae.uid = a.uid AND ae.m = a.m) AS has_auth,
           EXISTS (SELECT 1 FROM product_writes_window pw WHERE pw.uid = a.uid AND pw.m = a.m) AS has_real_write
    FROM all_active a
    LEFT JOIN public.users pu ON pu.id = a.uid
    LEFT JOIN auth.users au ON au.id = a.uid
    WHERE a.uid <> '00000000-0000-0000-0000-000000000000'::uuid
  ),
  mau_agg AS (
    SELECT m,
           count(uid)::integer AS total_mau,
           (count(uid) FILTER (WHERE NOT is_guest))::integer AS full_mau,
           (count(uid) FILTER (WHERE is_guest))::integer AS guest_mau,
           (count(uid) FILTER (WHERE is_new_in_month))::integer AS new_mau,
           (count(uid) FILTER (WHERE NOT is_new_in_month))::integer AS returning_mau,
           (count(uid) FILTER (WHERE NOT is_guest AND NOT is_new_in_month))::integer AS returning_full_mau,
           (count(uid) FILTER (WHERE has_auth))::integer AS auth_active_mau,
           (count(uid) FILTER (WHERE has_real_write))::integer AS engaged_real_trip_mau,
           (count(uid) FILTER (WHERE NOT is_guest AND has_real_write))::integer AS engaged_full_mau
    FROM enriched
    GROUP BY m
  ),
  trips_agg AS (
    SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m,
           count(*)::integer AS real_trips_created
    FROM public.trips, win
    WHERE is_example = false AND deleted_at IS NULL
      AND created_at >= win.start_ts AND created_at < win.end_ts
    GROUP BY 1
  ),
  ret_agg AS (
    SELECT a.m,
           count(DISTINCT b.uid)::integer AS retained_next_month
    FROM auth_events a
    JOIN auth_events b ON b.uid = a.uid AND b.m = (a.m + interval '1 month')
    WHERE a.uid <> '00000000-0000-0000-0000-000000000000'::uuid
    GROUP BY a.m
  ),
  rt_days AS (
    SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m,
           user_id::uuid AS uid,
           count(DISTINCT date_trunc('day', created_at AT TIME ZONE 'UTC')) AS active_days
    FROM auth.refresh_tokens, win
    WHERE user_id IS NOT NULL AND user_id <> ''
      AND created_at >= win.start_ts AND created_at < win.end_ts
      AND user_id <> '00000000-0000-0000-0000-000000000000'
    GROUP BY 1, 2
  ),
  rt_agg AS (
    SELECT m,
           count(*)::integer AS rt_active_mau,
           (count(*) FILTER (WHERE active_days >= 2))::integer AS users_2plus_days,
           round(avg(active_days), 2) AS avg_active_days
    FROM rt_days
    GROUP BY m
  ),
  plat_agg AS (
    SELECT date_trunc('month', created_at AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS m,
           (count(DISTINCT user_id) FILTER (WHERE user_agent ILIKE '%CFNetwork%' OR user_agent ILIKE '%Darwin%' OR user_agent ILIKE '%Vacationist%iOS%'))::integer AS ios_native_users,
           (count(DISTINCT user_id) FILTER (WHERE user_agent ILIKE '%okhttp%' OR user_agent ILIKE '%Dalvik%' OR user_agent ILIKE '%Vacationist%Android%'))::integer AS android_native_users,
           (count(DISTINCT user_id) FILTER (WHERE user_agent ILIKE '%Mozilla%' AND (user_agent ILIKE '%Android%' OR user_agent ILIKE '%iPhone%' OR user_agent ILIKE '%iPad%')))::integer AS mobile_web_users,
           (count(DISTINCT user_id) FILTER (WHERE user_agent ILIKE '%Mozilla%' AND NOT (user_agent ILIKE '%Android%' OR user_agent ILIKE '%iPhone%' OR user_agent ILIKE '%iPad%')))::integer AS desktop_web_users
    FROM auth.sessions, win
    WHERE created_at >= win.start_ts AND created_at < win.end_ts
      AND user_id <> '00000000-0000-0000-0000-000000000000'::uuid
    GROUP BY 1
  )
  SELECT
    to_char(months.m AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
    (months.m = ((SELECT cur_month_utc FROM bounds) AT TIME ZONE 'UTC')) AS is_current_month,
    COALESCE(ma.total_mau, 0) AS total_mau,
    COALESCE(ma.full_mau, 0) AS full_mau,
    COALESCE(ma.guest_mau, 0) AS guest_mau,
    COALESCE(ma.new_mau, 0) AS new_mau,
    COALESCE(ma.returning_mau, 0) AS returning_mau,
    COALESCE(ma.returning_full_mau, 0) AS returning_full_mau,
    COALESCE(ma.auth_active_mau, 0) AS auth_active_mau,
    COALESCE(ma.engaged_real_trip_mau, 0) AS engaged_real_trip_mau,
    COALESCE(ma.engaged_full_mau, 0) AS engaged_full_mau,
    COALESCE(ta.real_trips_created, 0) AS real_trips_created,
    COALESCE(re.retained_next_month, 0) AS retained_next_month,
    COALESCE(rt.rt_active_mau, 0) AS rt_active_mau,
    COALESCE(rt.users_2plus_days, 0) AS users_2plus_days,
    COALESCE(rt.avg_active_days, 0) AS avg_active_days,
    COALESCE(pl.ios_native_users, 0) AS ios_native_users,
    COALESCE(pl.android_native_users, 0) AS android_native_users,
    COALESCE(pl.mobile_web_users, 0) AS mobile_web_users,
    COALESCE(pl.desktop_web_users, 0) AS desktop_web_users
  FROM months
  LEFT JOIN mau_agg ma ON ma.m = months.m
  LEFT JOIN trips_agg ta ON ta.m = months.m
  LEFT JOIN ret_agg re ON re.m = months.m
  LEFT JOIN rt_agg rt ON rt.m = months.m
  LEFT JOIN plat_agg pl ON pl.m = months.m
  ORDER BY months.m;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_active_users_report(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_active_users_report(INTEGER) TO service_role;
