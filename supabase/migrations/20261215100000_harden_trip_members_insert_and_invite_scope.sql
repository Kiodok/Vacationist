-- Security hardening, 2026-12-15 full-app review.
--
-- 1. trip_members INSERT policy (live since 20260512000001) only checked that the CALLER is an
--    organizer — never what role/user_id was being inserted. 20261007100000's "only the main
--    organizer may appoint organizers" rule was enforced on UPDATE only (policy +
--    check_organizer_role_change, BEFORE UPDATE OF role); there was no BEFORE INSERT guard. Any
--    appointed (non-creator) organizer could therefore
--    `supabase.from('trip_members').insert({ trip_id, user_id, role: 'organizer' })` directly via
--    PostgREST and hand full organizer powers to any account — bypassing the creator's consent,
--    the 20-person cap, and the notification flow entirely. Fixed by tightening the INSERT
--    WITH CHECK and adding a mirroring BEFORE INSERT trigger (defence in depth for any future
--    SECURITY DEFINER RPC that takes a role from client input, same shape as
--    check_organizer_role_change already does for UPDATE).
--
-- 2. invite_users_to_trip (20261212100000) is documented as adding "people they already share a
--    past trip with" but never actually checked that — any organizer who knew a UUID could
--    silently enroll that user into a brand-new trip with no accept step. Fixed by filtering
--    p_user_ids down to users who share at least one existing trip with the caller, mirroring
--    get_recent_collaborators' own scoping in the same migration. Per the Tech Lead's call,
--    out-of-scope ids are silently skipped (same shape as the existing already-a-member dedupe)
--    rather than raising, so no legitimate call can ever hard-fail.

----------------------------------------------------------------------
-- 1a. Tighten trip_members INSERT policy
----------------------------------------------------------------------

DROP POLICY IF EXISTS "trip_members_insert_organizer_or_system" ON public.trip_members;
CREATE POLICY "trip_members_insert_organizer_or_system"
  ON public.trip_members FOR INSERT TO authenticated
  WITH CHECK (
    private.is_trip_organizer(trip_id, auth.uid())
    AND (role <> 'organizer' OR private.is_trip_creator(trip_id, auth.uid()))
  );

----------------------------------------------------------------------
-- 1b. Mirror the guard as a BEFORE INSERT trigger (SECURITY DEFINER RPCs bypass RLS)
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_organizer_role_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.role = 'organizer'
     AND auth.uid() IS NOT NULL
     AND NOT private.is_trip_creator(NEW.trip_id, auth.uid())
     AND NEW.user_id IS DISTINCT FROM (SELECT created_by FROM public.trips WHERE id = NEW.trip_id)
  THEN
    RAISE EXCEPTION 'Only the main organizer can appoint organizers';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_organizer_role_insert ON public.trip_members;
CREATE TRIGGER trg_check_organizer_role_insert
  BEFORE INSERT ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.check_organizer_role_insert();

----------------------------------------------------------------------
-- 1c. Re-scope invite_users_to_trip to only ever add users who share an existing trip with the
--     caller. Same signature as 20261212100000 (no overload); full current body copied verbatim
--     with exactly one added clause in the INSERT ... SELECT WHERE.
----------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.invite_users_to_trip(p_trip_id UUID, p_user_ids UUID[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_trip_title TEXT;
  v_organizer_name TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = p_trip_id AND user_id = v_caller AND role = 'organizer'
  ) THEN
    RAISE EXCEPTION 'Only the organizer can invite members';
  END IF;

  IF p_user_ids IS NULL OR array_length(p_user_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  IF array_length(p_user_ids, 1) > 20 THEN
    RAISE EXCEPTION 'Cannot invite more than 20 people at once';
  END IF;

  SELECT title INTO v_trip_title FROM public.trips WHERE id = p_trip_id;
  SELECT name INTO v_organizer_name FROM public.users WHERE id = v_caller;

  WITH added AS (
    INSERT INTO public.trip_members (trip_id, user_id, role)
    SELECT p_trip_id, u.id, CASE WHEN u.is_guest THEN 'guest' ELSE 'participant' END
    FROM public.users u
    WHERE u.id = ANY(p_user_ids)
      AND u.id != v_caller
      AND NOT EXISTS (
        SELECT 1 FROM public.trip_members tm
        WHERE tm.trip_id = p_trip_id AND tm.user_id = u.id
      )
      AND EXISTS (
        SELECT 1
        FROM public.trip_members tm_self
        JOIN public.trip_members tm_other ON tm_other.trip_id = tm_self.trip_id
        WHERE tm_self.user_id = v_caller
          AND tm_other.user_id = u.id
      )
    RETURNING user_id
  )
  INSERT INTO public.notifications (
    trip_id, user_id, type, title, body, related_type, related_id,
    context_trip, context_creator
  )
  SELECT
    p_trip_id,
    added.user_id,
    'trip_invite',
    'Added to a trip',
    COALESCE(v_organizer_name, 'Someone') || ' added you to "' || COALESCE(v_trip_title, 'a trip') || '".',
    'trip_invite',
    p_trip_id,
    v_trip_title,
    v_organizer_name
  FROM added;
END;
$$;

GRANT EXECUTE ON FUNCTION public.invite_users_to_trip(UUID, UUID[]) TO authenticated;
