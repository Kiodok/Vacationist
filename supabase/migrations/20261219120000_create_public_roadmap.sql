-- v1.43.0 — Public Feature Roadmap (web.vacationist.app/roadmap)
--
-- Strictly additive migration: introduces three new tables, one private admin helper,
-- and four public RPCs. Zero changes to existing tables, policies, or account deletion
-- (roadmap_feature_upvotes stores only an opaque voter_key with no FK to public.users,
-- and roadmap_feature_requests has no FK to public.users either).

----------------------------------------------------------------------
-- 1. ADMIN CHECK HELPER (private schema, bypasses RLS safely)
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_roadmap_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER SET search_path = ''
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = auth.uid()
      AND lower(email) = 'tdkiodok@gmail.com'
      AND email_confirmed_at IS NOT NULL
      AND COALESCE(is_anonymous, false) = false
  );
$$;

REVOKE ALL ON FUNCTION private.is_roadmap_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_roadmap_admin() TO authenticated;

----------------------------------------------------------------------
-- 2. PUBLIC ROADMAP FEATURES TABLE
----------------------------------------------------------------------

CREATE TABLE public.roadmap_features (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  description     TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 4000),
  status          TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'planned', 'in_progress', 'shipped')),
  target_version  TEXT DEFAULT NULL CHECK (target_version IS NULL OR char_length(trim(target_version)) BETWEEN 1 AND 32),
  sort_order      INTEGER NOT NULL DEFAULT 0,
  upvote_count    INTEGER NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_roadmap_features_board
  ON public.roadmap_features (status, sort_order ASC, upvote_count DESC, created_at DESC);

CREATE INDEX idx_roadmap_features_target_version
  ON public.roadmap_features (target_version)
  WHERE target_version IS NOT NULL;

CREATE OR REPLACE TRIGGER roadmap_features_updated_at
  BEFORE UPDATE ON public.roadmap_features
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.roadmap_features ENABLE ROW LEVEL SECURITY;

CREATE POLICY roadmap_features_select_public
  ON public.roadmap_features
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY roadmap_features_insert_admin
  ON public.roadmap_features
  FOR INSERT
  TO authenticated
  WITH CHECK (private.is_roadmap_admin());

CREATE POLICY roadmap_features_update_admin
  ON public.roadmap_features
  FOR UPDATE
  TO authenticated
  USING (private.is_roadmap_admin())
  WITH CHECK (private.is_roadmap_admin());

CREATE POLICY roadmap_features_delete_admin
  ON public.roadmap_features
  FOR DELETE
  TO authenticated
  USING (private.is_roadmap_admin());

----------------------------------------------------------------------
-- 3. UPVOTES TABLE (no direct client access — RPC only)
----------------------------------------------------------------------

CREATE TABLE public.roadmap_feature_upvotes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_id  UUID NOT NULL REFERENCES public.roadmap_features(id) ON DELETE CASCADE,
  voter_key   TEXT NOT NULL CHECK (char_length(voter_key) BETWEEN 3 AND 128),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (feature_id, voter_key)
);

CREATE INDEX idx_roadmap_feature_upvotes_voter_recent
  ON public.roadmap_feature_upvotes (voter_key, created_at DESC);

ALTER TABLE public.roadmap_feature_upvotes ENABLE ROW LEVEL SECURITY;
-- Deliberately NO client policies: anon/authenticated cannot read voter_keys or
-- insert/delete rows directly. All access flows through the SECURITY DEFINER RPCs below.

----------------------------------------------------------------------
-- 4. PRIVATE FEATURE REQUEST INBOX (admin read/update/delete, Edge Function insert)
----------------------------------------------------------------------

CREATE TABLE public.roadmap_feature_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title               TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  description         TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 4000),
  requester_email     TEXT DEFAULT NULL CHECK (requester_email IS NULL OR char_length(trim(requester_email)) BETWEEN 3 AND 254),
  locale              TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'de')),
  visitor_hash        TEXT NOT NULL CHECK (char_length(visitor_hash) BETWEEN 1 AND 128),
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  promoted_feature_id UUID DEFAULT NULL REFERENCES public.roadmap_features(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_roadmap_feature_requests_status
  ON public.roadmap_feature_requests (status, created_at DESC);

CREATE INDEX idx_roadmap_feature_requests_rate_limit
  ON public.roadmap_feature_requests (visitor_hash, created_at DESC);

CREATE OR REPLACE TRIGGER roadmap_feature_requests_updated_at
  BEFORE UPDATE ON public.roadmap_feature_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.roadmap_feature_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY roadmap_feature_requests_select_admin
  ON public.roadmap_feature_requests
  FOR SELECT
  TO authenticated
  USING (private.is_roadmap_admin());

CREATE POLICY roadmap_feature_requests_update_admin
  ON public.roadmap_feature_requests
  FOR UPDATE
  TO authenticated
  USING (private.is_roadmap_admin())
  WITH CHECK (private.is_roadmap_admin());

CREATE POLICY roadmap_feature_requests_delete_admin
  ON public.roadmap_feature_requests
  FOR DELETE
  TO authenticated
  USING (private.is_roadmap_admin());
-- Deliberately NO INSERT policy for anon/authenticated: inserts go through the
-- submit-feature-request Edge Function using the service/secret key.

----------------------------------------------------------------------
-- 5. PUBLIC RPCs
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_current_user_roadmap_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER SET search_path = ''
STABLE
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    ELSE private.is_roadmap_admin()
  END;
$$;

REVOKE ALL ON FUNCTION public.is_current_user_roadmap_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_roadmap_admin() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_roadmap_features(p_client_voter_id TEXT DEFAULT NULL)
RETURNS TABLE (
  id              UUID,
  title           TEXT,
  description     TEXT,
  status          TEXT,
  target_version  TEXT,
  sort_order      INTEGER,
  upvote_count    INTEGER,
  created_at      TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ,
  has_upvoted     BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
STABLE
AS $$
DECLARE
  v_voter_key TEXT;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_voter_key := 'u:' || auth.uid()::text;
  ELSIF p_client_voter_id IS NOT NULL
    AND lower(trim(p_client_voter_id)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_voter_key := 'v:' || lower(trim(p_client_voter_id));
  ELSE
    v_voter_key := NULL;
  END IF;

  RETURN QUERY
  SELECT
    f.id,
    f.title,
    f.description,
    f.status,
    f.target_version,
    f.sort_order,
    f.upvote_count,
    f.created_at,
    f.updated_at,
    CASE
      WHEN v_voter_key IS NULL THEN false
      ELSE EXISTS (
        SELECT 1
        FROM public.roadmap_feature_upvotes u
        WHERE u.feature_id = f.id
          AND u.voter_key = v_voter_key
      )
    END AS has_upvoted
  FROM public.roadmap_features f
  ORDER BY f.sort_order ASC, f.upvote_count DESC, f.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_roadmap_features(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_roadmap_features(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_roadmap_feature(
  p_feature_id      UUID,
  p_client_voter_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  id              UUID,
  title           TEXT,
  description     TEXT,
  status          TEXT,
  target_version  TEXT,
  sort_order      INTEGER,
  upvote_count    INTEGER,
  created_at      TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ,
  has_upvoted     BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
STABLE
AS $$
DECLARE
  v_voter_key TEXT;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_voter_key := 'u:' || auth.uid()::text;
  ELSIF p_client_voter_id IS NOT NULL
    AND lower(trim(p_client_voter_id)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_voter_key := 'v:' || lower(trim(p_client_voter_id));
  ELSE
    v_voter_key := NULL;
  END IF;

  RETURN QUERY
  SELECT
    f.id,
    f.title,
    f.description,
    f.status,
    f.target_version,
    f.sort_order,
    f.upvote_count,
    f.created_at,
    f.updated_at,
    CASE
      WHEN v_voter_key IS NULL THEN false
      ELSE EXISTS (
        SELECT 1
        FROM public.roadmap_feature_upvotes u
        WHERE u.feature_id = f.id
          AND u.voter_key = v_voter_key
      )
    END AS has_upvoted
  FROM public.roadmap_features f
  WHERE f.id = p_feature_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_roadmap_feature(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_roadmap_feature(UUID, TEXT) TO anon, authenticated;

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
  v_voter_key     TEXT;
  v_current_count INTEGER;
  v_new_count     INTEGER;
  v_recent_count  INTEGER;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_voter_key := 'u:' || auth.uid()::text;
  ELSIF p_client_voter_id IS NOT NULL
    AND lower(trim(p_client_voter_id)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_voter_key := 'v:' || lower(trim(p_client_voter_id));
  ELSE
    RAISE EXCEPTION 'invalid_voter_id';
  END IF;

  SELECT f.upvote_count
    INTO v_current_count
    FROM public.roadmap_features f
   WHERE f.id = p_feature_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'feature_not_found';
  END IF;

  DELETE FROM public.roadmap_feature_upvotes u
   WHERE u.feature_id = p_feature_id
     AND u.voter_key = v_voter_key;

  IF FOUND THEN
    UPDATE public.roadmap_features f
       SET upvote_count = GREATEST(0, f.upvote_count - 1)
     WHERE f.id = p_feature_id
     RETURNING f.upvote_count INTO v_new_count;

    RETURN QUERY SELECT false, v_new_count;
    RETURN;
  END IF;

  SELECT COUNT(*)::INTEGER
    INTO v_recent_count
    FROM public.roadmap_feature_upvotes u
   WHERE u.voter_key = v_voter_key
     AND u.created_at > NOW() - INTERVAL '1 hour';

  IF v_recent_count >= 60 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;

  INSERT INTO public.roadmap_feature_upvotes (feature_id, voter_key)
  VALUES (p_feature_id, v_voter_key);

  UPDATE public.roadmap_features f
     SET upvote_count = f.upvote_count + 1
   WHERE f.id = p_feature_id
   RETURNING f.upvote_count INTO v_new_count;

  RETURN QUERY SELECT true, v_new_count;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) TO anon, authenticated;
