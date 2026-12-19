-- v1.43.0 — Add German (DE) translations to public.roadmap_features
--
-- Strictly additive migration:
-- 1. Adds nullable title_de and description_de columns with length CHECK constraints
--    matching title and description.
-- 2. Extends roadmap_features_updated_at trigger column list to include title_de and
--    description_de so editing German copy updates updated_at while upvotes still do not.
-- 3. Drops and recreates get_roadmap_features(TEXT) and get_roadmap_feature(UUID, TEXT)
--    with the exact same input signatures (zero overloads) so RETURNS TABLE includes
--    title_de and description_de (CREATE OR REPLACE cannot change RETURNS TABLE shape).

----------------------------------------------------------------------
-- 1. ADD DE TRANSLATION COLUMNS
----------------------------------------------------------------------

ALTER TABLE public.roadmap_features
  ADD COLUMN IF NOT EXISTS title_de TEXT DEFAULT NULL
    CHECK (title_de IS NULL OR char_length(trim(title_de)) BETWEEN 1 AND 120),
  ADD COLUMN IF NOT EXISTS description_de TEXT DEFAULT NULL
    CHECK (description_de IS NULL OR char_length(trim(description_de)) BETWEEN 1 AND 4000);

----------------------------------------------------------------------
-- 2. EXTEND updated_at TRIGGER TO INCLUDE DE COLUMNS
----------------------------------------------------------------------

DROP TRIGGER IF EXISTS roadmap_features_updated_at ON public.roadmap_features;
CREATE TRIGGER roadmap_features_updated_at
  BEFORE UPDATE OF title, description, title_de, description_de, status, target_version, sort_order
  ON public.roadmap_features
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

----------------------------------------------------------------------
-- 3. RECREATE PUBLIC READ RPCs WITH title_de & description_de
----------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_roadmap_features(TEXT);

CREATE FUNCTION public.get_roadmap_features(p_client_voter_id TEXT DEFAULT NULL)
RETURNS TABLE (
  id              UUID,
  title           TEXT,
  description     TEXT,
  title_de        TEXT,
  description_de  TEXT,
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
    f.title_de,
    f.description_de,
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

DROP FUNCTION IF EXISTS public.get_roadmap_feature(UUID, TEXT);

CREATE FUNCTION public.get_roadmap_feature(
  p_feature_id      UUID,
  p_client_voter_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  id              UUID,
  title           TEXT,
  description     TEXT,
  title_de        TEXT,
  description_de  TEXT,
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
    f.title_de,
    f.description_de,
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
