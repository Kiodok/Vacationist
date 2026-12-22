-- v1.43.1: Smart Link Previews metadata column + server-side rate limiting
-- Adds nullable JSONB link_preview on activities and accommodations, extends
-- create_activity (single overload, backwards-compatible with 14-arg callers),
-- and creates a service-role-only per-user rate limit RPC for the
-- fetch-link-preview Edge Function.

ALTER TABLE public.activities
  ADD COLUMN link_preview JSONB DEFAULT NULL
  CONSTRAINT activities_link_preview_check CHECK (
    link_preview IS NULL
    OR (jsonb_typeof(link_preview) = 'object' AND pg_column_size(link_preview) <= 4096)
  );

ALTER TABLE public.accommodations
  ADD COLUMN link_preview JSONB DEFAULT NULL
  CONSTRAINT accommodations_link_preview_check CHECK (
    link_preview IS NULL
    OR (jsonb_typeof(link_preview) = 'object' AND pg_column_size(link_preview) <= 4096)
  );

-- Replace create_activity cleanly (single overload with trailing DEFAULT NULL
-- parameter so existing 14-arg callers continue working unchanged).
-- Latest prior body: 20261004100000_add_activity_currency_column.sql.
DROP FUNCTION IF EXISTS public.create_activity(UUID, TEXT, TEXT, TEXT, NUMERIC, DATE, TIME, TIME, TEXT, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, TEXT);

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
  p_link_preview          JSONB   DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller   UUID := auth.uid();
  v_id       UUID;
  v_currency TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  -- Defensive fallback only — the client always sends p_currency explicitly (same client/
  -- migration deploy), but this keeps the NOT NULL constraint safe against any stale caller.
  v_currency := COALESCE(p_currency, (SELECT base_currency FROM public.trips WHERE id = p_trip_id));

  INSERT INTO public.activities (
    trip_id, title, description, category, cost_estimate,
    activity_date, start_time, end_time, external_url, maps_url,
    reservation_required, auto_close, documents_enabled, currency,
    link_preview, created_by
  )
  VALUES (
    p_trip_id, p_title, p_description, p_category, p_cost_estimate,
    p_activity_date, p_start_time, p_end_time, p_external_url, p_maps_url,
    p_reservation_required, p_auto_close, p_documents_enabled, v_currency,
    p_link_preview, v_caller
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Per-user fixed-window rate limiter for fetch-link-preview Edge Function.
-- Cascades automatically on user deletion (no change needed to delete_own_account).
CREATE TABLE private.link_preview_rate_limits (
  user_id       UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  window_start  TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION public.check_link_preview_rate_limit(
  p_user_id        UUID,
  p_max_requests   INTEGER DEFAULT 30,
  p_window_seconds INTEGER DEFAULT 600
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
VOLATILE
AS $$
DECLARE
  v_now   TIMESTAMPTZ := NOW();
  v_row   private.link_preview_rate_limits%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('link_preview_rl:' || p_user_id::text));

  SELECT *
    INTO v_row
    FROM private.link_preview_rate_limits
   WHERE user_id = p_user_id;

  IF NOT FOUND OR v_row.window_start + make_interval(secs => p_window_seconds) <= v_now THEN
    INSERT INTO private.link_preview_rate_limits (user_id, window_start, request_count)
    VALUES (p_user_id, v_now, 1)
    ON CONFLICT (user_id) DO UPDATE
      SET window_start  = v_now,
          request_count = 1;
    RETURN TRUE;
  END IF;

  IF v_row.request_count >= p_max_requests THEN
    RETURN FALSE;
  END IF;

  UPDATE private.link_preview_rate_limits
     SET request_count = v_row.request_count + 1
   WHERE user_id = p_user_id;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.check_link_preview_rate_limit(UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_link_preview_rate_limit(UUID, INTEGER, INTEGER) TO service_role;
