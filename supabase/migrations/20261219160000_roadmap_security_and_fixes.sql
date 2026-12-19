-- v1.43.0 — Public Feature Roadmap security hardening & bug fixes
--
-- 1. Scope roadmap_features_updated_at trigger to content columns so upvotes do not
--    overwrite updated_at.
-- 2. Add ip_hash + partial indexes on public.roadmap_feature_upvotes for server-side
--    per-IP burst and per-(feature, IP) stuffing limits.
-- 3. Add service-role-only public.toggle_roadmap_upvote_v2 RPC with advisory locks.
-- 4. Harden legacy public.toggle_roadmap_upvote (same signature, no overload) so direct
--    PostgREST anon callers cannot bypass rate limits with random UUIDs.
-- 5. Add service-role-only public.create_roadmap_feature_request_atomic RPC to eliminate
--    TOCTOU races on the 3/24h per-user quota and 15/24h global Resend circuit breaker.
-- 6. Update public.delete_own_account() to scrub roadmap_feature_requests PII
--    (requester_email + submitted_by_user_id) and unlink account-scoped upvotes while
--    preserving aggregate vote counts.
-- 7. Tighten table grants on roadmap tables as defense-in-depth alongside RLS.

----------------------------------------------------------------------
-- 1. UPDATED_AT TRIGGER SCOPED TO CONTENT COLUMNS
----------------------------------------------------------------------

DROP TRIGGER IF EXISTS roadmap_features_updated_at ON public.roadmap_features;
CREATE TRIGGER roadmap_features_updated_at
  BEFORE UPDATE OF title, description, status, target_version, sort_order
  ON public.roadmap_features
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

----------------------------------------------------------------------
-- 2. IP_HASH COLUMN + PARTIAL INDEXES ON UPVOTES
----------------------------------------------------------------------

ALTER TABLE public.roadmap_feature_upvotes
  ADD COLUMN IF NOT EXISTS ip_hash TEXT DEFAULT NULL
    CHECK (ip_hash IS NULL OR char_length(ip_hash) BETWEEN 1 AND 128);

CREATE INDEX IF NOT EXISTS idx_roadmap_feature_upvotes_ip_recent
  ON public.roadmap_feature_upvotes (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_roadmap_feature_upvotes_feature_ip
  ON public.roadmap_feature_upvotes (feature_id, ip_hash)
  WHERE ip_hash IS NOT NULL;

----------------------------------------------------------------------
-- 3. SERVICE-ROLE-ONLY TOGGLE UPVOTE V2 RPC
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.toggle_roadmap_upvote_v2(
  p_feature_id       UUID,
  p_voter_key        TEXT,
  p_ip_hash          TEXT DEFAULT NULL,
  p_is_authenticated BOOLEAN DEFAULT false
)
RETURNS TABLE (
  upvoted       BOOLEAN,
  upvote_count  INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
VOLATILE
AS $$
DECLARE
  v_new_count          INTEGER;
  v_recent_ip_count    INTEGER;
  v_feature_ip_count   INTEGER;
  v_recent_voter_count INTEGER;
BEGIN
  IF p_voter_key IS NULL OR char_length(p_voter_key) < 3 OR char_length(p_voter_key) > 128 THEN
    RAISE EXCEPTION 'invalid_voter_id';
  END IF;

  PERFORM 1
    FROM public.roadmap_features f
   WHERE f.id = p_feature_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'feature_not_found';
  END IF;

  DELETE FROM public.roadmap_feature_upvotes u
   WHERE u.feature_id = p_feature_id
     AND u.voter_key = p_voter_key;

  IF FOUND THEN
    UPDATE public.roadmap_features f
       SET upvote_count = GREATEST(0, f.upvote_count - 1)
     WHERE f.id = p_feature_id
     RETURNING f.upvote_count INTO v_new_count;

    RETURN QUERY SELECT false, v_new_count;
    RETURN;
  END IF;

  IF NOT COALESCE(p_is_authenticated, false) THEN
    IF p_ip_hash IS NULL OR char_length(p_ip_hash) < 1 OR char_length(p_ip_hash) > 128 THEN
      RAISE EXCEPTION 'invalid_ip_hash';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('roadmap_upvote_ip:' || p_ip_hash));

    SELECT COUNT(*)::INTEGER
      INTO v_recent_ip_count
      FROM public.roadmap_feature_upvotes u
     WHERE u.ip_hash = p_ip_hash
       AND u.created_at > NOW() - INTERVAL '1 hour';

    IF v_recent_ip_count >= 30 THEN
      RAISE EXCEPTION 'rate_limited';
    END IF;

    SELECT COUNT(*)::INTEGER
      INTO v_feature_ip_count
      FROM public.roadmap_feature_upvotes u
     WHERE u.feature_id = p_feature_id
       AND u.ip_hash = p_ip_hash;

    IF v_feature_ip_count >= 5 THEN
      RAISE EXCEPTION 'rate_limited';
    END IF;
  END IF;

  -- Always acquire voter lock after IP lock to avoid lock-ordering deadlocks.
  PERFORM pg_advisory_xact_lock(hashtext('roadmap_upvote_voter:' || p_voter_key));

  SELECT COUNT(*)::INTEGER
    INTO v_recent_voter_count
    FROM public.roadmap_feature_upvotes u
   WHERE u.voter_key = p_voter_key
     AND u.created_at > NOW() - INTERVAL '1 hour';

  IF v_recent_voter_count >= 60 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;

  INSERT INTO public.roadmap_feature_upvotes (feature_id, voter_key, ip_hash)
  VALUES (
    p_feature_id,
    p_voter_key,
    CASE WHEN COALESCE(p_is_authenticated, false) THEN NULL ELSE p_ip_hash END
  );

  UPDATE public.roadmap_features f
     SET upvote_count = f.upvote_count + 1
   WHERE f.id = p_feature_id
   RETURNING f.upvote_count INTO v_new_count;

  RETURN QUERY SELECT true, v_new_count;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_roadmap_upvote_v2(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_roadmap_upvote_v2(UUID, TEXT, TEXT, BOOLEAN) TO service_role;

----------------------------------------------------------------------
-- 4. HARDEN LEGACY toggle_roadmap_upvote (IN PLACE — EXACT SAME SIGNATURE)
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.toggle_roadmap_upvote(
  p_feature_id      UUID,
  p_client_voter_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  upvoted       BOOLEAN,
  upvote_count  INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
VOLATILE
AS $$
DECLARE
  v_voter_key TEXT;
  v_headers   JSONB;
  v_ip        TEXT;
  v_ip_hash   TEXT;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_voter_key := 'u:' || auth.uid()::text;
    RETURN QUERY
      SELECT r.upvoted, r.upvote_count
      FROM public.toggle_roadmap_upvote_v2(p_feature_id, v_voter_key, NULL, true) r;
    RETURN;
  END IF;

  IF p_client_voter_id IS NULL
    OR lower(trim(p_client_voter_id)) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'invalid_voter_id';
  END IF;

  v_voter_key := 'v:' || lower(trim(p_client_voter_id));

  BEGIN
    v_headers := COALESCE(NULLIF(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;

  v_ip := COALESCE(
    NULLIF(trim(v_headers->>'cf-connecting-ip'), ''),
    NULLIF(trim(v_headers->>'x-real-ip'), ''),
    NULLIF(trim(split_part(COALESCE(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    'unknown'
  );

  v_ip_hash := encode(
    extensions.digest(
      convert_to(v_ip || '|' || (NOW() AT TIME ZONE 'UTC')::date::text, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  RETURN QUERY
    SELECT r.upvoted, r.upvote_count
    FROM public.toggle_roadmap_upvote_v2(p_feature_id, v_voter_key, v_ip_hash, false) r;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) TO anon, authenticated;

----------------------------------------------------------------------
-- 5. ATOMIC FEATURE REQUEST INSERT + QUOTA + EMAIL SLOT RESERVATION
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_roadmap_feature_request_atomic(
  p_user_id          UUID,
  p_title            TEXT,
  p_description      TEXT,
  p_requester_email  TEXT,
  p_locale           TEXT,
  p_visitor_hash     TEXT,
  p_user_limit       INTEGER DEFAULT 3,
  p_global_email_cap INTEGER DEFAULT 15
)
RETURNS TABLE (
  request_id        UUID,
  should_send_email BOOLEAN,
  error_code        TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
VOLATILE
AS $$
DECLARE
  v_user_count    INTEGER;
  v_recent_emails INTEGER;
  v_should_send   BOOLEAN;
  v_id            UUID;
BEGIN
  -- Deterministic lock ordering to avoid deadlocks.
  PERFORM pg_advisory_xact_lock(hashtext('roadmap_req_global_email'));
  PERFORM pg_advisory_xact_lock(hashtext('roadmap_req_user:' || p_user_id::text));

  SELECT COUNT(*)::INTEGER
    INTO v_user_count
    FROM public.roadmap_feature_requests r
   WHERE r.submitted_by_user_id = p_user_id
     AND r.created_at >= NOW() - INTERVAL '24 hours';

  IF v_user_count >= p_user_limit THEN
    RETURN QUERY SELECT NULL::UUID, false, 'rate_limited'::TEXT;
    RETURN;
  END IF;

  SELECT COUNT(*)::INTEGER
    INTO v_recent_emails
    FROM public.roadmap_feature_requests r
   WHERE r.email_sent = true
     AND r.created_at >= NOW() - INTERVAL '24 hours';

  v_should_send := (v_recent_emails < p_global_email_cap);

  INSERT INTO public.roadmap_feature_requests (
    title,
    description,
    requester_email,
    locale,
    visitor_hash,
    submitted_by_user_id,
    email_sent,
    status,
    promoted_feature_id
  ) VALUES (
    p_title,
    p_description,
    p_requester_email,
    p_locale,
    p_visitor_hash,
    p_user_id,
    v_should_send,
    'pending',
    NULL
  )
  RETURNING id INTO v_id;

  RETURN QUERY SELECT v_id, v_should_send, NULL::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.create_roadmap_feature_request_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_roadmap_feature_request_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

----------------------------------------------------------------------
-- 6. UPDATE delete_own_account() — SCRUB ROADMAP PII & UNLINK UPVOTES
--    Latest body copied verbatim from 20261016100000_transfer_document_leg_prod.sql
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller   UUID := auth.uid();
  v_sentinel UUID := '00000000-0000-0000-0000-000000000000';
  v_trip_id  UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_caller = v_sentinel THEN
    RAISE EXCEPTION 'Cannot delete the sentinel user';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE id = v_caller AND is_guest) THEN
    RAISE EXCEPTION 'Guest accounts cannot be deleted via this RPC';
  END IF;

  SET LOCAL session_replication_role = 'replica';

  FOR v_trip_id IN
    SELECT tm.trip_id
    FROM   public.trip_members tm
    WHERE  tm.user_id = v_caller
    AND    tm.role = 'organizer'
    AND    NOT EXISTS (
      SELECT 1 FROM public.trip_members tm2
      WHERE  tm2.trip_id  = tm.trip_id
      AND    tm2.role     = 'organizer'
      AND    tm2.user_id != v_caller
    )
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.trip_members
      WHERE trip_id = v_trip_id AND user_id != v_caller
    ) THEN
      UPDATE public.trip_members
      SET    role = 'organizer'
      WHERE  id = (
        SELECT id FROM public.trip_members
        WHERE  trip_id = v_trip_id
        AND    user_id != v_caller
        ORDER BY (role = 'guest'), joined_at ASC
        LIMIT 1
      );
    ELSE
      UPDATE public.trips
      SET    deleted_at = now()
      WHERE  id = v_trip_id
      AND    deleted_at IS NULL;
    END IF;
  END LOOP;

  ----------------------------------------------------------------
  -- v1.39.5: Transfer main-organizer status (trips.created_by) off the
  -- caller's created trips, preferring an existing/just-promoted organizer,
  -- so a trip never permanently loses the ability to appoint new organizers
  -- just because its creator deleted their account. Trips with no other
  -- members are left alone here — they were soft-deleted above, and the
  -- generic sentinel reassignment below covers them.
  ----------------------------------------------------------------
  UPDATE public.trips t
  SET    created_by = (
    SELECT user_id FROM public.trip_members
    WHERE  trip_id = t.id AND user_id != v_caller
    ORDER BY (role = 'organizer') DESC, (role = 'guest') ASC, joined_at ASC
    LIMIT 1
  )
  WHERE  t.created_by = v_caller
  AND    t.deleted_at IS NULL
  AND    EXISTS (SELECT 1 FROM public.trip_members WHERE trip_id = t.id AND user_id != v_caller);

  UPDATE public.trips                    SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.activities               SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.accommodations           SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.shopping_lists           SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.shopping_items           SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.recipes                  SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_flights         SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_vehicles        SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_rentals         SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_public_transport SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.trip_notes               SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.activity_notes           SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.accommodation_notes      SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.prework_topics           SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.invite_tokens            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.trip_messages            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.expense_documents        SET uploaded_by = v_sentinel WHERE uploaded_by = v_caller;

  UPDATE public.expenses
  SET    created_by = CASE WHEN created_by = v_caller THEN v_sentinel ELSE created_by END,
         paid_by    = CASE WHEN paid_by    = v_caller THEN v_sentinel ELSE paid_by    END,
         updated_by = CASE WHEN updated_by = v_caller THEN NULL       ELSE updated_by END
  WHERE  created_by = v_caller OR paid_by = v_caller OR updated_by = v_caller;

  UPDATE public.settlement_receipts  SET settled_by = v_sentinel WHERE settled_by = v_caller;

  DELETE FROM public.expense_splits
  WHERE  user_id    = v_caller
  AND    expense_id IN (
    SELECT expense_id FROM public.expense_splits WHERE user_id = v_sentinel
  );

  UPDATE public.expense_splits
  SET    user_id    = CASE WHEN user_id    = v_caller THEN v_sentinel ELSE user_id    END,
         covered_by = CASE WHEN covered_by = v_caller THEN NULL       ELSE covered_by END
  WHERE  user_id = v_caller OR covered_by = v_caller;

  -- v1.39.6: dedupe on (flight_id, leg) / (public_transport_id, leg) now that leg is part of the
  -- unique key — a correlated EXISTS against each row's own leg, not just its parent id, since two
  -- different legs for the same flight must NOT be treated as conflicting.
  DELETE FROM public.transfer_documents td
  WHERE  td.user_id = v_caller
  AND    (
    (td.flight_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.transfer_documents s
      WHERE  s.user_id = v_sentinel AND s.flight_id = td.flight_id AND s.leg = td.leg
    ))
    OR (td.public_transport_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.transfer_documents s
      WHERE  s.user_id = v_sentinel AND s.public_transport_id = td.public_transport_id
    ))
  );

  UPDATE public.transfer_documents
  SET    user_id     = CASE WHEN user_id     = v_caller THEN v_sentinel ELSE user_id     END,
         uploaded_by = CASE WHEN uploaded_by = v_caller THEN v_sentinel ELSE uploaded_by END
  WHERE  user_id = v_caller OR uploaded_by = v_caller;

  -- activity_documents: drop rows that would conflict with an existing sentinel document
  -- (UNIQUE(activity_id, user_id) blocks reassignment when a prior deletion already placed the
  -- sentinel on the same activity) — same shape transfer_documents originally used for its
  -- flight_id-only case.
  DELETE FROM public.activity_documents
  WHERE  user_id     = v_caller
  AND    activity_id IN (
    SELECT activity_id FROM public.activity_documents WHERE user_id = v_sentinel
  );

  UPDATE public.activity_documents
  SET    user_id     = CASE WHEN user_id     = v_caller THEN v_sentinel ELSE user_id     END,
         uploaded_by = CASE WHEN uploaded_by = v_caller THEN v_sentinel ELSE uploaded_by END
  WHERE  user_id = v_caller OR uploaded_by = v_caller;

  UPDATE public.shared_packing_items
  SET    created_by = CASE WHEN created_by = v_caller THEN v_sentinel ELSE created_by END,
         claimed_by = CASE WHEN claimed_by = v_caller THEN NULL       ELSE claimed_by END
  WHERE  created_by = v_caller OR claimed_by = v_caller;

  UPDATE public.lost_found_cases
  SET    created_by  = CASE WHEN created_by  = v_caller THEN v_sentinel ELSE created_by  END,
         target_user = CASE WHEN target_user = v_caller THEN NULL       ELSE target_user END
  WHERE  created_by = v_caller OR target_user = v_caller;

  DELETE FROM storage.objects
  WHERE  bucket_id = 'avatars'
  AND    name LIKE v_caller::text || '/%';

  DELETE FROM public.trip_members WHERE user_id = v_caller;

  -- Clear PII from private roadmap feature requests and unlink account-scoped upvotes
  -- while preserving aggregate vote counts.
  UPDATE public.roadmap_feature_requests
  SET    requester_email      = NULL,
         submitted_by_user_id = NULL
  WHERE  submitted_by_user_id = v_caller;

  UPDATE public.roadmap_feature_upvotes
  SET    voter_key = 'd:' || id::text
  WHERE  voter_key = 'u:' || v_caller::text;

  SET LOCAL session_replication_role = 'origin';

  DELETE FROM auth.users WHERE id = v_caller;

END;
$$;

----------------------------------------------------------------------
-- 7. DEFENSE-IN-DEPTH TABLE GRANTS
----------------------------------------------------------------------

REVOKE ALL ON TABLE public.roadmap_feature_upvotes FROM anon, authenticated;
REVOKE ALL ON TABLE public.roadmap_feature_requests FROM anon;
REVOKE INSERT, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.roadmap_feature_requests FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.roadmap_features FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.roadmap_features FROM authenticated;
