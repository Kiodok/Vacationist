-- All three read paths (PostgREST, Realtime and the slot feed) use the
-- same recipient clock. Invalid device zones fall through to the trip zone.
CREATE FUNCTION private.activity_details_visible(a public.activities, viewer uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  zone_name text;
  reveal_day date := coalesce(a.mystery_reveal_date, a.activity_date);
BEGIN
  IF viewer IS NULL OR a.deleted_at IS NOT NULL OR NOT private.is_trip_member(a.trip_id, viewer) THEN
    RETURN false;
  END IF;
  IF NOT a.is_mystery OR a.created_by = viewer OR a.mystery_revealed_at IS NOT NULL THEN
    RETURN true;
  END IF;
  IF reveal_day IS NULL THEN RETURN false; END IF;
  SELECT coalesce(u.timezone, t.timezone, 'Europe/Berlin') INTO zone_name
    FROM public.trips t LEFT JOIN public.users u ON u.id = viewer WHERE t.id = a.trip_id;
  BEGIN
    RETURN timezone(zone_name, reveal_day + coalesce(a.mystery_reveal_time, a.start_time, time '00:00')) <= now();
  EXCEPTION WHEN invalid_parameter_value THEN
    SELECT coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE name = t.timezone), 'Europe/Berlin')
      INTO zone_name FROM public.trips t WHERE t.id = a.trip_id;
    RETURN timezone(zone_name, reveal_day + coalesce(a.mystery_reveal_time, a.start_time, time '00:00')) <= now();
  END;
END;
$$;

DROP POLICY activities_select_member ON public.activities;
CREATE POLICY activities_select_member ON public.activities FOR SELECT TO authenticated
  USING (private.activity_details_visible(activities, (SELECT auth.uid())));

-- Restrictive policies retain all existing ownership and trip membership checks.
CREATE POLICY visible_activity_notes ON public.activity_notes AS RESTRICTIVE TO authenticated
  USING (EXISTS (SELECT FROM public.activities a WHERE a.id = activity_id))
  WITH CHECK (EXISTS (SELECT FROM public.activities a WHERE a.id = activity_id));
CREATE POLICY visible_activity_documents ON public.activity_documents AS RESTRICTIVE TO authenticated
  USING (EXISTS (SELECT FROM public.activities a WHERE a.id = activity_id))
  WITH CHECK (EXISTS (SELECT FROM public.activities a WHERE a.id = activity_id));
CREATE POLICY visible_activity_files ON storage.objects AS RESTRICTIVE TO authenticated
  USING (bucket_id <> 'activity-documents' OR EXISTS (
    SELECT FROM public.activities a
     WHERE a.id::text = split_part(objects.name, '/', 3)
       AND a.trip_id::text = split_part(objects.name, '/', 1)
       AND split_part(objects.name, '/', 2) = 'activities'
  ));

-- Return an allowlist for hidden slots. No sensitive values are sent to
-- the client, including when requesting just one activity by ID.
CREATE FUNCTION public.get_visible_activities(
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

-- RLS hides the original change event on conversion. Publish a separate,
-- content-free signal, keeping just the most recent change per activity.
CREATE TABLE public.activity_changes (
  activity_id uuid PRIMARY KEY REFERENCES public.activities(id) ON DELETE CASCADE,
  trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.activity_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_changes FROM anon, authenticated;
GRANT SELECT ON public.activity_changes TO authenticated;
CREATE POLICY activity_changes_member ON public.activity_changes FOR SELECT TO authenticated
  USING (private.is_trip_member(trip_id, (SELECT auth.uid())));
ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_changes;

CREATE FUNCTION private.signal_activity_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.is_mystery OR (TG_OP = 'UPDATE' AND OLD.is_mystery) THEN
    INSERT INTO public.activity_changes(activity_id, trip_id) VALUES (NEW.id, NEW.trip_id)
    ON CONFLICT (activity_id) DO UPDATE SET changed_at = clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER signal_activity_change AFTER INSERT OR UPDATE ON public.activities
  FOR EACH ROW EXECUTE FUNCTION private.signal_activity_change();

-- Serialize vote insertion and conversion on the same parent row. Even
-- blind votes must prevent conversion without disclosing who voted.
CREATE FUNCTION private.guard_activity_vote() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT is_mystery FROM public.activities WHERE id = NEW.activity_id FOR UPDATE) THEN
    RAISE EXCEPTION 'Voting is closed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_activity_vote BEFORE INSERT ON public.activity_votes
  FOR EACH ROW EXECUTE FUNCTION private.guard_activity_vote();

CREATE OR REPLACE FUNCTION public.check_activity_update_permissions() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller uuid := auth.uid();
  creator boolean := OLD.created_by IS NOT DISTINCT FROM caller;
  organizer boolean := private.is_trip_organizer(OLD.trip_id, caller);
  converting boolean := NOT OLD.is_mystery AND NEW.is_mystery;
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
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
     OR (NOT converting AND (OLD.voting_open, OLD.auto_close, OLD.blind_voting)
       IS DISTINCT FROM (NEW.voting_open, NEW.auto_close, NEW.blind_voting)))
  THEN RAISE EXCEPTION 'Only organizers can change voting or status settings'; END IF;

  IF converting THEN
    IF EXISTS (SELECT FROM public.activity_votes WHERE activity_id = OLD.id) THEN
      RAISE EXCEPTION 'MYSTERY_HAS_VOTES';
    END IF;
    NEW.mystery_revealed_at := NULL;
    NEW.voting_open := false;
    NEW.auto_close := false;
    NEW.blind_voting := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER trg_notify_activity_vote_finalized ON public.activities;
CREATE TRIGGER trg_notify_activity_vote_finalized AFTER UPDATE ON public.activities
  FOR EACH ROW WHEN (NOT NEW.is_mystery) EXECUTE FUNCTION private.notify_activity_vote_finalized();

-- Final per-recipient guard after fan-out. Rebuild the fallback body as
-- well as context_entity so legacy clients and queued pushes agree.
CREATE FUNCTION private.localize_mystery_visibility() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  a public.activities;
  label text;
BEGIN
  SELECT * INTO a FROM public.activities WHERE id = NEW.related_id AND is_mystery;
  IF NOT FOUND THEN RETURN NEW; END IF;
  label := CASE WHEN private.activity_details_visible(a, NEW.user_id)
    THEN a.title ELSE 'Mystery Surprise' END;
  NEW.context_entity := label;
  NEW.body := CASE NEW.type
    WHEN 'new_activity' THEN coalesce(NEW.context_creator, 'Someone') || ' added "' || label || '" to "' || NEW.context_trip || '".'
    WHEN 'activity_note' THEN coalesce(NEW.context_creator, 'Someone') || ' added a note to "' || label || '" in "' || NEW.context_trip || '".'
    WHEN 'schedule_change' THEN '"' || label || '" in "' || NEW.context_trip || '" has been rescheduled.'
    ELSE NULL END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER apply_activity_visibility BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.related_type IN ('activity', 'activity_reminder')
    AND NEW.type IN ('new_activity', 'schedule_change', 'activity_note', 'reminder'))
  EXECUTE FUNCTION private.localize_mystery_visibility();

-- Preserve the latest trip-scoped expense exclusions while filtering estimates.
CREATE OR REPLACE FUNCTION public.get_trip_cost_summary(p_trip_id UUID)
RETURNS TABLE(source TEXT, currency TEXT, amount NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_base_currency TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, auth.uid()) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  SELECT t.base_currency INTO v_base_currency FROM public.trips t WHERE t.id = p_trip_id;

  RETURN QUERY
  SELECT 'accommodation'::TEXT, a.currency, ROUND(SUM(a.price_total), 2)::NUMERIC
    FROM public.accommodations a
   WHERE a.trip_id = p_trip_id
     AND a.deleted_at IS NULL
     AND a.status IN ('reserved', 'booked', 'completed')
     AND a.price_total IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = a.id AND e2.trip_id = a.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY a.currency

  UNION ALL
  SELECT 'transfer_flight'::TEXT, f.currency,
         ROUND(SUM(f.price_per_person * pc.participant_count), 2)::NUMERIC
    FROM public.transfer_flights f
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS participant_count FROM (
        SELECT user_id FROM public.transfer_flight_passengers WHERE flight_id = f.id
        UNION
        SELECT user_id FROM public.transfer_documents WHERE flight_id = f.id
      ) x
    ) pc ON TRUE
   WHERE f.trip_id = p_trip_id
     AND f.deleted_at IS NULL
     AND f.status IN ('booked', 'completed')
     AND f.price_per_person IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = f.id AND e2.trip_id = f.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY f.currency

  UNION ALL
  SELECT 'transfer_rental'::TEXT, r.currency, ROUND(SUM(r.price_total), 2)::NUMERIC
    FROM public.transfer_rentals r
   WHERE r.trip_id = p_trip_id
     AND r.deleted_at IS NULL
     AND r.price_total IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = r.id AND e2.trip_id = r.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY r.currency

  UNION ALL
  SELECT 'transfer_public_transport'::TEXT, pt.currency,
         ROUND(SUM(pt.price_total * ptc.participant_count), 2)::NUMERIC
    FROM public.transfer_public_transport pt
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS participant_count FROM (
        SELECT user_id FROM public.transfer_public_transport_passengers WHERE public_transport_id = pt.id
        UNION
        SELECT user_id FROM public.transfer_documents WHERE public_transport_id = pt.id
      ) x
    ) ptc ON TRUE
   WHERE pt.trip_id = p_trip_id
     AND pt.deleted_at IS NULL
     AND pt.price_total IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = pt.id AND e2.trip_id = pt.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY pt.currency

  UNION ALL
  SELECT 'activity'::TEXT, v_base_currency, ROUND(SUM(act.cost_estimate), 2)::NUMERIC
    FROM public.activities act
   WHERE act.trip_id = p_trip_id
     AND act.deleted_at IS NULL
     AND act.status IN ('reserved', 'completed')
     AND act.cost_estimate IS NOT NULL
     AND private.activity_details_visible(act, auth.uid())
   GROUP BY v_base_currency

  UNION ALL
  SELECT 'expense_' || e.related_type, v_base_currency, ROUND(SUM(e.converted_amount), 2)::NUMERIC
    FROM public.expenses e
   WHERE e.trip_id = p_trip_id
     AND e.archived_at IS NULL
   GROUP BY e.related_type;
END;
$$;

----------------------------------------------------------------------
-- get_my_trip_cost_shares
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_trip_cost_shares()
RETURNS TABLE(
  trip_id UUID,
  trip_title TEXT,
  start_date DATE,
  member_count INT,
  source TEXT,
  currency TEXT,
  amount NUMERIC,
  is_mine BOOLEAN,
  related_type TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  WITH my_trips AS (
    SELECT t.id AS trip_id, t.title AS trip_title, t.start_date, t.base_currency,
           (SELECT COUNT(*)::INT FROM public.trip_members tm WHERE tm.trip_id = t.id) AS member_count
      FROM public.trips t
     WHERE t.deleted_at IS NULL
       AND private.is_trip_member(t.id, v_user_id)
  )
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'accommodation'::TEXT, a.currency, ROUND(SUM(a.price_total), 2)::NUMERIC, NULL::BOOLEAN, NULL::TEXT
    FROM public.accommodations a
    JOIN my_trips mt ON mt.trip_id = a.trip_id
   WHERE a.deleted_at IS NULL
     AND a.status IN ('reserved', 'booked', 'completed')
     AND a.price_total IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = a.id AND e2.trip_id = a.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY mt.trip_id, mt.trip_title, mt.start_date, mt.member_count, a.currency

  UNION ALL
  -- One row per flight (not aggregated) — is_mine needs per-flight passenger/ticket membership.
  -- Only flights with >= 1 participant (passenger OR ticket-holder), mirroring the group card's
  -- price_per_person * participant_count (a zero-participant flight contributes 0 there).
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'transfer_flight'::TEXT, f.currency, f.price_per_person,
         (fp.user_id IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.transfer_documents td
             WHERE td.flight_id = f.id AND td.user_id = v_user_id)), NULL::TEXT
    FROM public.transfer_flights f
    JOIN my_trips mt ON mt.trip_id = f.trip_id
    LEFT JOIN public.transfer_flight_passengers fp ON fp.flight_id = f.id AND fp.user_id = v_user_id
   WHERE f.deleted_at IS NULL
     AND f.status IN ('booked', 'completed')
     AND f.price_per_person IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.transfer_flight_passengers p WHERE p.flight_id = f.id
       UNION ALL
       SELECT 1 FROM public.transfer_documents d WHERE d.flight_id = f.id
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = f.id AND e2.trip_id = f.trip_id AND e2.archived_at IS NULL
     )

  UNION ALL
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'transfer_rental'::TEXT, r.currency, ROUND(SUM(r.price_total), 2)::NUMERIC, NULL::BOOLEAN, NULL::TEXT
    FROM public.transfer_rentals r
    JOIN my_trips mt ON mt.trip_id = r.trip_id
   WHERE r.deleted_at IS NULL
     AND r.price_total IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = r.id AND e2.trip_id = r.trip_id AND e2.archived_at IS NULL
     )
   GROUP BY mt.trip_id, mt.trip_title, mt.start_date, mt.member_count, r.currency

  UNION ALL
  -- One row per PT entry, same participant gate as flights.
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'transfer_public_transport'::TEXT, pt.currency, pt.price_total,
         (ptp.user_id IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.transfer_documents td
             WHERE td.public_transport_id = pt.id AND td.user_id = v_user_id)), NULL::TEXT
    FROM public.transfer_public_transport pt
    JOIN my_trips mt ON mt.trip_id = pt.trip_id
    LEFT JOIN public.transfer_public_transport_passengers ptp
           ON ptp.public_transport_id = pt.id AND ptp.user_id = v_user_id
   WHERE pt.deleted_at IS NULL
     AND pt.price_total IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.transfer_public_transport_passengers p WHERE p.public_transport_id = pt.id
       UNION ALL
       SELECT 1 FROM public.transfer_documents d WHERE d.public_transport_id = pt.id
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.expenses e2
        WHERE e2.related_id = pt.id AND e2.trip_id = pt.trip_id AND e2.archived_at IS NULL
     )

  UNION ALL
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'activity'::TEXT, mt.base_currency, ROUND(SUM(act.cost_estimate), 2)::NUMERIC, NULL::BOOLEAN, NULL::TEXT
    FROM public.activities act
    JOIN my_trips mt ON mt.trip_id = act.trip_id
   WHERE act.deleted_at IS NULL
     AND act.status IN ('reserved', 'completed')
     AND act.cost_estimate IS NOT NULL
     AND private.activity_details_visible(act, auth.uid())
   GROUP BY mt.trip_id, mt.trip_title, mt.start_date, mt.member_count, mt.base_currency

  UNION ALL
  SELECT mt.trip_id, mt.trip_title, mt.start_date, mt.member_count,
         'expense_owed_by_me'::TEXT, mt.base_currency, ROUND(SUM(es.amount_owed), 2)::NUMERIC,
         NULL::BOOLEAN, e.related_type
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
    JOIN my_trips mt ON mt.trip_id = e.trip_id
   WHERE es.user_id = v_user_id
     AND e.archived_at IS NULL
   GROUP BY mt.trip_id, mt.trip_title, mt.start_date, mt.member_count, mt.base_currency, e.related_type;
END;
$$;
