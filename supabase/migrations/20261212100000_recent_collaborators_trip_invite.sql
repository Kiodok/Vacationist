-- v1.41.0 Growth Loop batch, Item 2.2 — "carry over the friend group" + "invite everyone
-- from a past trip". Lets an organizer, while creating a new trip, directly add people they
-- already share a past trip with (or everyone from a picked past trip) as members of the new
-- trip — silently, no invite token / accept step, matching how other group apps do this. Each
-- added person gets a 'trip_invite' notification informing them they were added.

-- 1. Extend the notifications type constraint.
ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'new_activity', 'vote_update', 'expense_change', 'new_member',
    'schedule_change', 'reminder', 'vote_finalized', 'document_access_request',
    'lost_found', 'shared_packing', 'activity_note', 'expense_settlement',
    'trip_deleted', 'member_left', 'new_chat_message', 'document_access_granted',
    'trip_invite'
  )
);

-- 2. get_recent_collaborators — everyone the caller shares at least one past/current trip
-- with, most-recently-shared first. Scoped entirely to the caller's own trips (tm1.user_id =
-- auth.uid()), so it can never surface a user from a trip the caller isn't themselves on.
CREATE OR REPLACE FUNCTION public.get_recent_collaborators(p_limit INT DEFAULT 30)
RETURNS TABLE (
  user_id UUID,
  name TEXT,
  avatar_url TEXT,
  last_shared_trip_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    u.id,
    u.name,
    u.avatar_url,
    MAX(tm2.joined_at) AS last_shared_trip_at
  FROM public.trip_members tm1
  JOIN public.trip_members tm2 ON tm2.trip_id = tm1.trip_id AND tm2.user_id != tm1.user_id
  JOIN public.users u ON u.id = tm2.user_id
  WHERE tm1.user_id = auth.uid()
    AND u.id != '00000000-0000-0000-0000-000000000000'
  GROUP BY u.id, u.name, u.avatar_url
  ORDER BY MAX(tm2.joined_at) DESC
  LIMIT p_limit;
$$;

GRANT EXECUTE ON FUNCTION public.get_recent_collaborators(INT) TO authenticated;

-- 3. invite_users_to_trip — organizer-only. Directly adds the given users as trip members
-- (role mirrors their current is_guest flag) and notifies each one that they were added.
-- SECURITY DEFINER bypasses trip_members' RLS INSERT policy entirely, so the organizer check
-- below is the only gate — same pattern as set_transfer_flight_passengers.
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
