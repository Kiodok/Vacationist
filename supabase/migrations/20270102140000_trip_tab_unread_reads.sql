-- v1.43.4: Unread message badge in Trip Chat & unread activity dots across all trip tabs
--
-- 1. Creates public.trip_tab_reads storing per-(trip_id, user_id, tab_key) last_seen_at watermarks.
-- 2. Seeds baseline last_seen_at = NOW() for all existing trip members so existing trips do not
--    flash unread dots on upgrade. New members fall back to trip_members.joined_at.
-- 3. Adds RPC public.mark_trip_tab_seen(p_trip_id, p_tab_key).
-- 4. Adds SECURITY INVOKER RPC public.get_trip_tab_unread(p_trip_id) so RLS automatically enforces
--    blind-voting and mystery-activity visibility.
-- 5. Adds SECURITY INVOKER RPC public.get_my_trips_unread_summary() delegating to
--    get_trip_tab_unread() for TripCard badges on the Trips screen.
--
-- ON DELETE CASCADE on user_id ensures delete_own_account() and account merges clean up cleanly.

----------------------------------------------------------------------
-- 1. Table: public.trip_tab_reads
----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_tab_reads (
  trip_id      UUID        NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tab_key      TEXT        NOT NULL CHECK (tab_key IN (
    'chat',
    'prework',
    'base',
    'transfer',
    'expenses',
    'activities',
    'calendar',
    'stuff',
    'shopping',
    'notes',
    'settings'
  )),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (trip_id, user_id, tab_key)
);

CREATE INDEX IF NOT EXISTS idx_trip_tab_reads_user_trip
  ON public.trip_tab_reads (user_id, trip_id);

ALTER TABLE public.trip_tab_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trip_tab_reads_select_own" ON public.trip_tab_reads;
CREATE POLICY "trip_tab_reads_select_own"
  ON public.trip_tab_reads FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND private.is_trip_member(trip_id, (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "trip_tab_reads_insert_own" ON public.trip_tab_reads;
CREATE POLICY "trip_tab_reads_insert_own"
  ON public.trip_tab_reads FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND private.is_trip_member(trip_id, (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "trip_tab_reads_update_own" ON public.trip_tab_reads;
CREATE POLICY "trip_tab_reads_update_own"
  ON public.trip_tab_reads FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND private.is_trip_member(trip_id, (SELECT auth.uid()))
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND private.is_trip_member(trip_id, (SELECT auth.uid()))
  );

----------------------------------------------------------------------
-- 2. Baseline seed for existing members
----------------------------------------------------------------------
INSERT INTO public.trip_tab_reads (trip_id, user_id, tab_key, last_seen_at)
SELECT tm.trip_id, tm.user_id, t.tab_key, NOW()
FROM public.trip_members tm
CROSS JOIN (VALUES
  ('chat'),
  ('prework'),
  ('base'),
  ('transfer'),
  ('expenses'),
  ('activities'),
  ('calendar'),
  ('stuff'),
  ('shopping'),
  ('notes'),
  ('settings')
) AS t(tab_key)
ON CONFLICT (trip_id, user_id, tab_key) DO NOTHING;

----------------------------------------------------------------------
-- 3. RPC: public.mark_trip_tab_seen
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_trip_tab_seen(
  p_trip_id UUID,
  p_tab_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  IF p_tab_key NOT IN (
    'chat',
    'prework',
    'base',
    'transfer',
    'expenses',
    'activities',
    'calendar',
    'stuff',
    'shopping',
    'notes',
    'settings'
  ) THEN
    RAISE EXCEPTION 'Invalid tab key: %', p_tab_key;
  END IF;

  INSERT INTO public.trip_tab_reads (trip_id, user_id, tab_key, last_seen_at)
  VALUES (p_trip_id, v_caller, p_tab_key, NOW())
  ON CONFLICT (trip_id, user_id, tab_key)
  DO UPDATE SET last_seen_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_trip_tab_seen(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_trip_tab_seen(UUID, TEXT) TO authenticated;

----------------------------------------------------------------------
-- 4. RPC: public.get_trip_tab_unread (SECURITY INVOKER — honors RLS)
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trip_tab_unread(p_trip_id UUID)
RETURNS TABLE (
  chat       BOOLEAN,
  prework    BOOLEAN,
  base       BOOLEAN,
  transfer   BOOLEAN,
  expenses   BOOLEAN,
  activities BOOLEAN,
  calendar   BOOLEAN,
  stuff      BOOLEAN,
  shopping   BOOLEAN,
  notes      BOOLEAN,
  settings   BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_caller     UUID := auth.uid();
  v_joined_at  TIMESTAMPTZ;
  w_chat       TIMESTAMPTZ;
  w_prework    TIMESTAMPTZ;
  w_base       TIMESTAMPTZ;
  w_transfer   TIMESTAMPTZ;
  w_expenses   TIMESTAMPTZ;
  w_activities TIMESTAMPTZ;
  w_calendar   TIMESTAMPTZ;
  w_stuff      TIMESTAMPTZ;
  w_shopping   TIMESTAMPTZ;
  w_notes      TIMESTAMPTZ;
  w_settings   TIMESTAMPTZ;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT tm.joined_at INTO v_joined_at
    FROM public.trip_members tm
   WHERE tm.trip_id = p_trip_id
     AND tm.user_id = v_caller;

  IF v_joined_at IS NULL THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  w_chat       := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'chat'),       v_joined_at);
  w_prework    := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'prework'),    v_joined_at);
  w_base       := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'base'),       v_joined_at);
  w_transfer   := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'transfer'),   v_joined_at);
  w_expenses   := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'expenses'),   v_joined_at);
  w_activities := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'activities'), v_joined_at);
  w_calendar   := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'calendar'),   v_joined_at);
  w_stuff      := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'stuff'),      v_joined_at);
  w_shopping   := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'shopping'),   v_joined_at);
  w_notes      := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'notes'),      v_joined_at);
  w_settings   := COALESCE((SELECT r.last_seen_at FROM public.trip_tab_reads r WHERE r.trip_id = p_trip_id AND r.user_id = v_caller AND r.tab_key = 'settings'),   v_joined_at);

  RETURN QUERY
  SELECT
    EXISTS (
      SELECT 1 FROM public.trip_messages m
       WHERE m.trip_id = p_trip_id
         AND m.deleted_at IS NULL
         AND m.created_by IS DISTINCT FROM v_caller
         AND m.created_at > w_chat
    ) AS chat,
    (
      EXISTS (
        SELECT 1 FROM public.prework_topics pt
         WHERE pt.trip_id = p_trip_id
           AND pt.created_by IS DISTINCT FROM v_caller
           AND GREATEST(pt.created_at, pt.updated_at) > w_prework
      )
      OR EXISTS (
        SELECT 1 FROM public.prework_preferences pp
         WHERE pp.trip_id = p_trip_id
           AND pp.user_id IS DISTINCT FROM v_caller
           AND pp.updated_at > w_prework
      )
    ) AS prework,
    (
      EXISTS (
        SELECT 1 FROM public.accommodations a
         WHERE a.trip_id = p_trip_id
           AND a.deleted_at IS NULL
           AND a.created_by IS DISTINCT FROM v_caller
           AND GREATEST(a.created_at, a.updated_at) > w_base
      )
      OR EXISTS (
        SELECT 1 FROM public.accommodation_notes an
         WHERE an.trip_id = p_trip_id
           AND an.created_by IS DISTINCT FROM v_caller
           AND GREATEST(an.created_at, an.updated_at) > w_base
      )
      OR EXISTS (
        SELECT 1 FROM public.accommodation_votes av
         WHERE av.trip_id = p_trip_id
           AND av.user_id IS DISTINCT FROM v_caller
           AND GREATEST(av.created_at, av.updated_at) > w_base
      )
    ) AS base,
    (
      EXISTS (
        SELECT 1 FROM public.transfer_flights tf
         WHERE tf.trip_id = p_trip_id
           AND tf.deleted_at IS NULL
           AND tf.created_by IS DISTINCT FROM v_caller
           AND GREATEST(tf.created_at, tf.updated_at) > w_transfer
      )
      OR EXISTS (
        SELECT 1 FROM public.transfer_flight_votes tfv
         WHERE tfv.trip_id = p_trip_id
           AND tfv.user_id IS DISTINCT FROM v_caller
           AND GREATEST(tfv.created_at, tfv.updated_at) > w_transfer
      )
      OR EXISTS (
        SELECT 1 FROM public.transfer_vehicles tv
         WHERE tv.trip_id = p_trip_id
           AND tv.deleted_at IS NULL
           AND tv.created_by IS DISTINCT FROM v_caller
           AND GREATEST(tv.created_at, tv.updated_at) > w_transfer
      )
      OR EXISTS (
        SELECT 1 FROM public.transfer_rentals tr
         WHERE tr.trip_id = p_trip_id
           AND tr.deleted_at IS NULL
           AND tr.created_by IS DISTINCT FROM v_caller
           AND GREATEST(tr.created_at, tr.updated_at) > w_transfer
      )
      OR EXISTS (
        SELECT 1 FROM public.transfer_public_transport tp
         WHERE tp.trip_id = p_trip_id
           AND tp.deleted_at IS NULL
           AND tp.created_by IS DISTINCT FROM v_caller
           AND GREATEST(tp.created_at, tp.updated_at) > w_transfer
      )
      OR EXISTS (
        SELECT 1 FROM public.transfer_documents td
         WHERE td.trip_id = p_trip_id
           AND td.uploaded_by IS DISTINCT FROM v_caller
           AND GREATEST(td.created_at, td.updated_at) > w_transfer
      )
    ) AS transfer,
    (
      EXISTS (
        SELECT 1 FROM public.expenses e
         WHERE e.trip_id = p_trip_id
           AND e.archived_at IS NULL
           AND COALESCE(e.updated_by, e.created_by) IS DISTINCT FROM v_caller
           AND GREATEST(e.created_at, e.updated_at) > w_expenses
      )
      OR EXISTS (
        SELECT 1 FROM public.settlement_receipts sr
         WHERE sr.trip_id = p_trip_id
           AND sr.settled_by IS DISTINCT FROM v_caller
           AND sr.created_at > w_expenses
      )
    ) AS expenses,
    (
      EXISTS (
        SELECT 1 FROM public.activities act
         WHERE act.trip_id = p_trip_id
           AND act.deleted_at IS NULL
           AND act.created_by IS DISTINCT FROM v_caller
           AND GREATEST(act.created_at, act.updated_at) > w_activities
      )
      OR EXISTS (
        SELECT 1 FROM public.activity_notes actn
         WHERE actn.trip_id = p_trip_id
           AND actn.created_by IS DISTINCT FROM v_caller
           AND GREATEST(actn.created_at, actn.updated_at) > w_activities
      )
      OR EXISTS (
        SELECT 1 FROM public.activity_votes actv
         WHERE actv.trip_id = p_trip_id
           AND actv.user_id IS DISTINCT FROM v_caller
           AND GREATEST(actv.created_at, actv.updated_at) > w_activities
      )
      OR EXISTS (
        SELECT 1 FROM public.activity_documents actd
         WHERE actd.trip_id = p_trip_id
           AND actd.uploaded_by IS DISTINCT FROM v_caller
           AND GREATEST(actd.created_at, actd.updated_at) > w_activities
      )
    ) AS activities,
    EXISTS (
      SELECT 1 FROM public.activities act
       WHERE act.trip_id = p_trip_id
         AND act.deleted_at IS NULL
         AND act.activity_date IS NOT NULL
         AND act.created_by IS DISTINCT FROM v_caller
         AND GREATEST(act.created_at, act.updated_at) > w_calendar
    ) AS calendar,
    (
      EXISTS (
        SELECT 1 FROM public.shared_packing_items spi
         WHERE spi.trip_id = p_trip_id
           AND spi.deleted_at IS NULL
           AND COALESCE(spi.claimed_by, spi.created_by) IS DISTINCT FROM v_caller
           AND GREATEST(spi.created_at, spi.updated_at) > w_stuff
      )
      OR EXISTS (
        SELECT 1 FROM public.lost_found_cases lfc
         WHERE lfc.trip_id = p_trip_id
           AND lfc.created_by IS DISTINCT FROM v_caller
           AND GREATEST(lfc.created_at, lfc.updated_at) > w_stuff
      )
    ) AS stuff,
    (
      EXISTS (
        SELECT 1 FROM public.shopping_lists sl
         WHERE sl.trip_id = p_trip_id
           AND sl.archived_at IS NULL
           AND sl.created_by IS DISTINCT FROM v_caller
           AND GREATEST(sl.created_at, sl.updated_at) > w_shopping
      )
      OR EXISTS (
        SELECT 1 FROM public.shopping_items si
         WHERE si.trip_id = p_trip_id
           AND si.deleted_at IS NULL
           AND si.created_by IS DISTINCT FROM v_caller
           AND GREATEST(si.created_at, si.updated_at) > w_shopping
      )
      OR EXISTS (
        SELECT 1 FROM public.recipes r
         WHERE r.trip_id = p_trip_id
           AND r.created_by IS DISTINCT FROM v_caller
           AND GREATEST(r.created_at, r.updated_at) > w_shopping
      )
    ) AS shopping,
    EXISTS (
      SELECT 1 FROM public.trip_notes tn
       WHERE tn.trip_id = p_trip_id
         AND tn.created_by IS DISTINCT FROM v_caller
         AND GREATEST(tn.created_at, tn.updated_at) > w_notes
    ) AS notes,
    EXISTS (
      SELECT 1 FROM public.trip_members tm2
       WHERE tm2.trip_id = p_trip_id
         AND tm2.user_id IS DISTINCT FROM v_caller
         AND tm2.joined_at > w_settings
    ) AS settings;
END;
$$;

REVOKE ALL ON FUNCTION public.get_trip_tab_unread(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_trip_tab_unread(UUID) TO authenticated;

----------------------------------------------------------------------
-- 5. RPC: public.get_my_trips_unread_summary (SECURITY INVOKER)
----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_trips_unread_summary()
RETURNS TABLE (
  trip_id         UUID,
  has_unread_chat BOOLEAN,
  has_any_unread  BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    t.id AS trip_id,
    u.chat AS has_unread_chat,
    (
      u.chat OR u.prework OR u.base OR u.transfer OR u.expenses
      OR u.activities OR u.calendar OR u.stuff OR u.shopping OR u.notes OR u.settings
    ) AS has_any_unread
  FROM public.trips t
  JOIN public.trip_members tm
    ON tm.trip_id = t.id
   AND tm.user_id = (SELECT auth.uid())
  CROSS JOIN LATERAL public.get_trip_tab_unread(t.id) u
  WHERE t.deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.get_my_trips_unread_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_trips_unread_summary() TO authenticated;
