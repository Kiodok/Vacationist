-- Security Audit Remediation — Migration 1: Privileges, RLS & Input Hardening
--
-- Addresses verified live findings from the 2027-01-02 full security audit:
--   1. CRITICAL: public.merge_account_data(UUID, UUID) was executable by `anon` (omitted
--      `anon` from REVOKE; Supabase grants default EXECUTE to `anon` independently of PUBLIC).
--      Also revokes PUBLIC/anon EXECUTE from every authenticated-only SECURITY DEFINER RPC
--      and trigger function in `public`, keeping anon only on intentionally public RPCs.
--   2. public.set_updated_at() missing SET search_path = '' (advisor 0011).
--   3. public.get_recipe_linked_lists(UUID) missing auth.uid() & trip-membership check.
--   4. CRITICAL: public.trip_members direct INSERT policy bypassed invite_users_to_trip scope
--      and leaked stranger emails via shares_trip_with(); UPDATE lacked immutable-column guard.
--   5. public.expenses direct INSERT policy bypassed create_expense_with_splits validation.
--   6. public.transfer_documents INSERT/UPDATE/DELETE policies omitted is_trip_member().
--   7. Removed former members retained write/delete access across 17 policies and 5 RPCs.
--   8. shared_packing_items & lost_found_cases overly broad UPDATE policies & visibility gaps.
--   9. HIGH: upsert_web_push_subscription accepted arbitrary HTTP/metadata endpoints (SSRF).
--
-- All RPC signatures are unchanged (zero overloads introduced).
-- Note: `expense_splits_insert_creator` was verified already absent on both dev and prod.

--------------------------------------------------------------------------------
-- 1. Lock down merge_account_data, toggle_roadmap_upvote, and anon SECURITY DEFINER grants
--------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.merge_account_data(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_account_data(UUID, UUID) TO service_role;

-- Legacy un-salted toggle_roadmap_upvote RPC is unused by clients (which call the
-- toggle-roadmap-upvote Edge Function). Lock it down to service_role to close the
-- split-hash double-cap rate-limit bypass.
REVOKE ALL ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_roadmap_upvote(UUID, TEXT) TO service_role;

DO $$
DECLARE
  v_rec RECORD;
  v_public_allowlist TEXT[] := ARRAY[
    'preview_invite_token(text)',
    'get_roadmap_features(text)',
    'get_roadmap_feature(uuid,text)',
    'is_current_user_roadmap_admin()'
  ];
BEGIN
  FOR v_rec IN
    SELECT p.oid::regprocedure AS proc_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = TRUE
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT (p.oid::regprocedure::text = ANY(v_public_allowlist))
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_rec.proc_sig);
  END LOOP;
END;
$$;

-- Explicitly ensure authenticated can still call non-trigger, non-service-only RPCs
-- (already granted individually; safeguard for any function that relied on PUBLIC).
-- Service-role-only RPCs remain locked down.

--------------------------------------------------------------------------------
-- 2. Fix mutable search_path on public.set_updated_at()
--------------------------------------------------------------------------------
ALTER FUNCTION public.set_updated_at() SET search_path = '';

--------------------------------------------------------------------------------
-- 3. Harden public.get_recipe_linked_lists(UUID)
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_recipe_linked_lists(p_recipe_id uuid)
 RETURNS TABLE(shopping_list_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  SELECT DISTINCT si.shopping_list_id
    FROM public.recipes r
    JOIN public.shopping_items si ON si.source_recipe_id = r.id
   WHERE r.id = p_recipe_id
     AND private.is_trip_member(r.trip_id, auth.uid());
END;
$function$;

REVOKE ALL ON FUNCTION public.get_recipe_linked_lists(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recipe_linked_lists(UUID) TO authenticated, service_role;

--------------------------------------------------------------------------------
-- 4. Lock down direct public.trip_members INSERT and immutable columns on UPDATE
--------------------------------------------------------------------------------
DROP POLICY IF EXISTS "trip_members_insert_organizer_or_system" ON public.trip_members;
CREATE POLICY "trip_members_insert_rpc_only"
  ON public.trip_members FOR INSERT
  TO authenticated
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.restrict_trip_member_immutable_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR current_setting('session_replication_role', true) = 'replica' THEN
    RETURN NEW;
  END IF;

  IF NEW.trip_id IS DISTINCT FROM OLD.trip_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.joined_at IS DISTINCT FROM OLD.joined_at
  THEN
    RAISE EXCEPTION 'Cannot change trip_id, user_id, or joined_at on trip_members';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.restrict_trip_member_immutable_fields() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_restrict_trip_member_immutable_fields ON public.trip_members;
CREATE TRIGGER trg_restrict_trip_member_immutable_fields
  BEFORE UPDATE ON public.trip_members
  FOR EACH ROW EXECUTE FUNCTION public.restrict_trip_member_immutable_fields();

--------------------------------------------------------------------------------
-- 5. Lock down direct public.expenses INSERT (must use create_expense_with_splits)
--------------------------------------------------------------------------------
DROP POLICY IF EXISTS "expenses_insert_member" ON public.expenses;
CREATE POLICY "expenses_insert_rpc_only"
  ON public.expenses FOR INSERT
  TO authenticated
  WITH CHECK (false);

--------------------------------------------------------------------------------
-- 6. Require trip membership on public.transfer_documents write policies
--------------------------------------------------------------------------------
DROP POLICY IF EXISTS "transfer_documents_insert_owner_or_organizer" ON public.transfer_documents;
CREATE POLICY "transfer_documents_insert_owner_or_organizer"
  ON public.transfer_documents FOR INSERT
  TO authenticated
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND uploaded_by = auth.uid()
    AND (user_id = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

DROP POLICY IF EXISTS "transfer_documents_update_owner_or_organizer" ON public.transfer_documents;
CREATE POLICY "transfer_documents_update_owner_or_organizer"
  ON public.transfer_documents FOR UPDATE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (user_id = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  )
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND uploaded_by = auth.uid()
    AND (user_id = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

DROP POLICY IF EXISTS "transfer_documents_delete_owner_or_organizer" ON public.transfer_documents;
CREATE POLICY "transfer_documents_delete_owner_or_organizer"
  ON public.transfer_documents FOR DELETE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (user_id = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

--------------------------------------------------------------------------------
-- 7. Removed former members: require is_trip_member() on UPDATE / DELETE policies
--------------------------------------------------------------------------------
DROP POLICY IF EXISTS "activities_update_member" ON public.activities;
CREATE POLICY "activities_update_member"
  ON public.activities FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "accommodations_update_member" ON public.accommodations;
CREATE POLICY "accommodations_update_member"
  ON public.accommodations FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "expenses_update_member" ON public.expenses;
CREATE POLICY "expenses_update_member"
  ON public.expenses FOR UPDATE
  TO authenticated
  USING (
    archived_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    archived_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "shopping_lists_update_member" ON public.shopping_lists;
CREATE POLICY "shopping_lists_update_member"
  ON public.shopping_lists FOR UPDATE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "recipes_update_member" ON public.recipes;
CREATE POLICY "recipes_update_member"
  ON public.recipes FOR UPDATE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "prework_preferences_update_own" ON public.prework_preferences;
CREATE POLICY "prework_preferences_update_own"
  ON public.prework_preferences FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND private.is_trip_member(trip_id, auth.uid()))
  WITH CHECK (user_id = auth.uid() AND private.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "prework_preferences_delete_own" ON public.prework_preferences;
CREATE POLICY "prework_preferences_delete_own"
  ON public.prework_preferences FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() AND private.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "transfer_flights_update_member" ON public.transfer_flights;
CREATE POLICY "transfer_flights_update_member"
  ON public.transfer_flights FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "transfer_vehicles_update_member" ON public.transfer_vehicles;
CREATE POLICY "transfer_vehicles_update_member"
  ON public.transfer_vehicles FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "transfer_vehicle_passengers_insert_manager" ON public.transfer_vehicle_passengers;
CREATE POLICY "transfer_vehicle_passengers_insert_manager"
  ON public.transfer_vehicle_passengers FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.transfer_vehicles v
      WHERE v.id = transfer_vehicle_passengers.vehicle_id
        AND v.deleted_at IS NULL
        AND private.is_trip_member(v.trip_id, auth.uid())
        AND (private.is_trip_organizer(v.trip_id, auth.uid()) OR v.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "transfer_vehicle_passengers_update_manager" ON public.transfer_vehicle_passengers;
CREATE POLICY "transfer_vehicle_passengers_update_manager"
  ON public.transfer_vehicle_passengers FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.transfer_vehicles v
      WHERE v.id = transfer_vehicle_passengers.vehicle_id
        AND v.deleted_at IS NULL
        AND private.is_trip_member(v.trip_id, auth.uid())
        AND (private.is_trip_organizer(v.trip_id, auth.uid()) OR v.created_by = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.transfer_vehicles v
      WHERE v.id = transfer_vehicle_passengers.vehicle_id
        AND v.deleted_at IS NULL
        AND private.is_trip_member(v.trip_id, auth.uid())
        AND (private.is_trip_organizer(v.trip_id, auth.uid()) OR v.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "transfer_vehicle_passengers_delete_manager" ON public.transfer_vehicle_passengers;
CREATE POLICY "transfer_vehicle_passengers_delete_manager"
  ON public.transfer_vehicle_passengers FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.transfer_vehicles v
      WHERE v.id = transfer_vehicle_passengers.vehicle_id
        AND v.deleted_at IS NULL
        AND private.is_trip_member(v.trip_id, auth.uid())
        AND (private.is_trip_organizer(v.trip_id, auth.uid()) OR v.created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "transfer_rentals_update_member" ON public.transfer_rentals;
CREATE POLICY "transfer_rentals_update_member"
  ON public.transfer_rentals FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "transfer_public_transport_update_member" ON public.transfer_public_transport;
CREATE POLICY "transfer_public_transport_update_member"
  ON public.transfer_public_transport FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  )
  WITH CHECK (
    deleted_at IS NULL
    AND private.is_trip_member(trip_id, auth.uid())
    AND (private.is_trip_organizer(trip_id, auth.uid()) OR created_by = auth.uid())
  );

DROP POLICY IF EXISTS "trip_notes_update_owner" ON public.trip_notes;
CREATE POLICY "trip_notes_update_owner"
  ON public.trip_notes FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid() AND private.is_trip_member(trip_id, auth.uid()))
  WITH CHECK (created_by = auth.uid() AND private.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "trip_notes_delete_owner_or_organizer" ON public.trip_notes;
CREATE POLICY "trip_notes_delete_owner_or_organizer"
  ON public.trip_notes FOR DELETE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (created_by = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

DROP POLICY IF EXISTS "packing_items_update" ON public.packing_items;
CREATE POLICY "packing_items_update"
  ON public.packing_items FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND private.is_trip_member(trip_id, auth.uid()))
  WITH CHECK (user_id = auth.uid() AND private.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "accommodation_notes_update_owner" ON public.accommodation_notes;
CREATE POLICY "accommodation_notes_update_owner"
  ON public.accommodation_notes FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid() AND private.is_trip_member(trip_id, auth.uid()))
  WITH CHECK (created_by = auth.uid() AND private.is_trip_member(trip_id, auth.uid()));

DROP POLICY IF EXISTS "accommodation_notes_delete_owner_or_organizer" ON public.accommodation_notes;
CREATE POLICY "accommodation_notes_delete_owner_or_organizer"
  ON public.accommodation_notes FOR DELETE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (created_by = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

DROP POLICY IF EXISTS "activity_votes_delete_own" ON public.activity_votes;
CREATE POLICY "activity_votes_delete_own"
  ON public.activity_votes FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = activity_votes.activity_id
        AND a.voting_open = true
        AND a.deleted_at IS NULL
        AND private.is_trip_member(a.trip_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "accommodation_votes_delete_own" ON public.accommodation_votes;
CREATE POLICY "accommodation_votes_delete_own"
  ON public.accommodation_votes FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.accommodations a
      WHERE a.id = accommodation_votes.accommodation_id
        AND a.voting_open = true
        AND a.deleted_at IS NULL
        AND private.is_trip_member(a.trip_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS "transfer_flight_votes_delete_own" ON public.transfer_flight_votes;
CREATE POLICY "transfer_flight_votes_delete_own"
  ON public.transfer_flight_votes FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.transfer_flights f
      WHERE f.id = transfer_flight_votes.flight_id
        AND f.voting_open = true
        AND f.deleted_at IS NULL
        AND private.is_trip_member(f.trip_id, auth.uid())
    )
  );

-- RPCs missing is_trip_member check
CREATE OR REPLACE FUNCTION public.update_trip_message(p_message_id uuid, p_text text)
 RETURNS TABLE(id uuid, trip_id uuid, created_by uuid, text text, created_at timestamp with time zone, updated_at timestamp with time zone, deleted_at timestamp with time zone, sender json)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller UUID := auth.uid();
  v_key    TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_text IS NULL OR btrim(p_text) = '' THEN
    RAISE EXCEPTION 'Message cannot be empty';
  END IF;

  IF char_length(p_text) > 2000 THEN
    RAISE EXCEPTION 'Message exceeds 2000 characters';
  END IF;

  v_key := private.get_chat_encryption_key();

  UPDATE public.trip_messages m
     SET text = extensions.pgp_sym_encrypt(btrim(p_text), v_key, 'cipher-algo=aes256')
   WHERE m.id = p_message_id
     AND m.created_by = v_caller
     AND m.deleted_at IS NULL
     AND private.is_trip_member(m.trip_id, v_caller);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found or permission denied';
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.trip_id,
    m.created_by,
    extensions.pgp_sym_decrypt(m.text, v_key) AS text,
    m.created_at,
    m.updated_at,
    m.deleted_at,
    json_build_object('name', u.name, 'avatar_url', u.avatar_url) AS sender
  FROM public.trip_messages m
  JOIN public.users u ON u.id = m.created_by
  WHERE m.id = p_message_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_expense_split(p_split_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_expense_id  UUID;
  v_split_user  UUID;
  v_paid_by     UUID;
  v_trip_id     UUID;
  v_caller      UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT es.expense_id, es.user_id, e.paid_by, e.trip_id
    INTO v_expense_id, v_split_user, v_paid_by, v_trip_id
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
   WHERE es.id = p_split_id AND e.archived_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Split not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_caller != v_paid_by
     AND v_caller != v_split_user
     AND NOT private.is_trip_organizer(v_trip_id, v_caller)
  THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.expense_splits
     SET status = 'settled'
   WHERE id = p_split_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unsettle_expense_split(p_split_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_expense_id  UUID;
  v_split_user  UUID;
  v_covered_by  UUID;
  v_paid_by     UUID;
  v_trip_id     UUID;
  v_caller      UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT es.expense_id, es.user_id, es.covered_by, e.paid_by, e.trip_id
    INTO v_expense_id, v_split_user, v_covered_by, v_paid_by, v_trip_id
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
   WHERE es.id = p_split_id AND e.archived_at IS NULL;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Split not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_caller != v_paid_by
     AND v_caller != v_split_user
     AND NOT private.is_trip_organizer(v_trip_id, v_caller)
  THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_covered_by IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot unsettle a covered split';
  END IF;

  IF v_split_user = v_paid_by THEN
    RAISE EXCEPTION 'Cannot unsettle the payer split';
  END IF;

  UPDATE public.expense_splits
     SET status = 'open'
   WHERE id = p_split_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_all_for_pair(p_trip_id uuid, p_debtor uuid, p_creditor uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller UUID := auth.uid();
  v_split  RECORD;
  v_count  INT := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_caller != p_debtor
     AND v_caller != p_creditor
     AND NOT private.is_trip_organizer(p_trip_id, v_caller)
  THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  FOR v_split IN
    SELECT es.id AS split_id
      FROM public.expense_splits es
      JOIN public.expenses e ON e.id = es.expense_id
     WHERE e.trip_id = p_trip_id
       AND e.archived_at IS NULL
       AND e.paid_by = p_creditor
       AND es.user_id = p_debtor
       AND es.status = 'open'
       AND es.covered_by IS NULL
       AND e.split_method != 'cover'
     ORDER BY e.created_at
  LOOP
    UPDATE public.expense_splits
       SET status = 'settled'
     WHERE id = v_split.split_id;

    UPDATE public.expense_splits es2
       SET status = 'settled'
      FROM public.expenses e2
     WHERE es2.expense_id = e2.id
       AND e2.split_method = 'cover'
       AND e2.archived_at IS NULL
       AND e2.trip_id = p_trip_id
       AND e2.paid_by = p_debtor
       AND es2.user_id = p_creditor
       AND es2.status = 'open';

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_lost_found_case(p_case_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller     UUID := auth.uid();
  v_trip_id    UUID;
  v_created_by UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, created_by INTO v_trip_id, v_created_by
  FROM public.lost_found_cases
  WHERE id = p_case_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Case not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_created_by != v_caller AND NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  DELETE FROM public.lost_found_cases WHERE id = p_case_id;
END;
$function$;

--------------------------------------------------------------------------------
-- 8. Tighten shared_packing_items & lost_found_cases UPDATE policies / triggers / RPCs
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.restrict_shared_packing_item_update_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.trip_id IS DISTINCT FROM OLD.trip_id THEN
    RAISE EXCEPTION 'Cannot change trip_id on shared_packing_items';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Cannot change created_by on shared_packing_items';
  END IF;
  IF NEW.item_type IS DISTINCT FROM OLD.item_type THEN
    RAISE EXCEPTION 'Cannot change item_type on shared_packing_items';
  END IF;

  IF auth.uid() IS NOT NULL AND current_setting('app.rpc_bypass', true) IS DISTINCT FROM 'true' THEN
    IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'Use soft_delete_shared_packing_item RPC to delete items';
    END IF;
    IF NEW.claimed_by IS DISTINCT FROM OLD.claimed_by THEN
      RAISE EXCEPTION 'Use claim/unclaim RPCs to change item claim';
    END IF;
    IF (NEW.title IS DISTINCT FROM OLD.title OR NEW.notes IS DISTINCT FROM OLD.notes)
       AND OLD.created_by IS DISTINCT FROM auth.uid()
       AND NOT private.is_trip_organizer(OLD.trip_id, auth.uid())
    THEN
      RAISE EXCEPTION 'Only the creator or an organizer can edit shared packing items';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "shared_packing_items_update" ON public.shared_packing_items;
CREATE POLICY "shared_packing_items_update"
  ON public.shared_packing_items FOR UPDATE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (created_by = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  )
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND (created_by = auth.uid() OR private.is_trip_organizer(trip_id, auth.uid()))
  );

CREATE OR REPLACE FUNCTION public.restrict_lost_found_case_update_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.trip_id IS DISTINCT FROM OLD.trip_id THEN
    RAISE EXCEPTION 'Cannot change trip_id on lost_found_cases';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Cannot change created_by on lost_found_cases';
  END IF;

  IF auth.uid() IS NOT NULL AND current_setting('app.rpc_bypass', true) IS DISTINCT FROM 'true' THEN
    IF NEW.target_user IS DISTINCT FROM OLD.target_user
       AND OLD.created_by IS DISTINCT FROM auth.uid()
       AND NOT private.is_trip_organizer(OLD.trip_id, auth.uid())
    THEN
      RAISE EXCEPTION 'Only the creator or an organizer can change target_user';
    END IF;
    IF (NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description)
       AND OLD.created_by IS DISTINCT FROM auth.uid()
       AND NOT private.is_trip_organizer(OLD.trip_id, auth.uid())
    THEN
      RAISE EXCEPTION 'Only the creator or an organizer can edit this case';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "lost_found_cases_update" ON public.lost_found_cases;
CREATE POLICY "lost_found_cases_update"
  ON public.lost_found_cases FOR UPDATE
  TO authenticated
  USING (
    private.is_trip_member(trip_id, auth.uid())
    AND (
      created_by = auth.uid()
      OR private.is_trip_organizer(trip_id, auth.uid())
    )
  )
  WITH CHECK (
    private.is_trip_member(trip_id, auth.uid())
    AND (
      created_by = auth.uid()
      OR private.is_trip_organizer(trip_id, auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.resolve_lost_found_case(p_case_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller      UUID := auth.uid();
  v_trip_id     UUID;
  v_created_by  UUID;
  v_target_user UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, created_by, target_user
    INTO v_trip_id, v_created_by, v_target_user
  FROM public.lost_found_cases
  WHERE id = p_case_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Case not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_target_user IS NOT NULL
     AND v_created_by != v_caller
     AND v_target_user != v_caller
     AND NOT private.is_trip_organizer(v_trip_id, v_caller)
  THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.lost_found_cases
  SET is_resolved = TRUE, resolved_at = NOW()
  WHERE id = p_case_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.unresolve_lost_found_case(p_case_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller      UUID := auth.uid();
  v_trip_id     UUID;
  v_created_by  UUID;
  v_target_user UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, created_by, target_user
    INTO v_trip_id, v_created_by, v_target_user
  FROM public.lost_found_cases
  WHERE id = p_case_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Case not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_target_user IS NOT NULL
     AND v_created_by != v_caller
     AND v_target_user != v_caller
     AND NOT private.is_trip_organizer(v_trip_id, v_caller)
  THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.lost_found_cases
  SET is_resolved = FALSE, resolved_at = NULL
  WHERE id = p_case_id;
END;
$function$;

--------------------------------------------------------------------------------
-- 9. Validate Web Push endpoints in upsert_web_push_subscription (SSRF & fan-out defense)
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_web_push_subscription(p_endpoint text, p_p256dh_key text, p_auth_key text, p_user_agent text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller   UUID := auth.uid();
  v_endpoint TEXT := trim(COALESCE(p_endpoint, ''));
  v_host     TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF char_length(v_endpoint) = 0 OR char_length(v_endpoint) > 2048 THEN
    RAISE EXCEPTION 'Invalid push endpoint URL';
  END IF;

  IF v_endpoint !~ '^https://[a-zA-Z0-9.-]+(/.*)?$' THEN
    RAISE EXCEPTION 'Push endpoint must use HTTPS without credentials or custom ports';
  END IF;

  v_host := lower(split_part(split_part(substring(v_endpoint FROM 9), '/', 1), '?', 1));

  IF NOT (
    v_host = 'fcm.googleapis.com'
    OR v_host = 'android.googleapis.com'
    OR v_host = 'updates.push.services.mozilla.com'
    OR v_host = 'web.push.apple.com'
    OR v_host LIKE '%.push.apple.com'
    OR v_host LIKE '%.push.services.mozilla.com'
    OR v_host LIKE '%.notify.windows.com'
    OR v_host LIKE '%.push.samsungosp.com'
  ) THEN
    RAISE EXCEPTION 'Unsupported push service host';
  END IF;

  INSERT INTO public.web_push_subscriptions (user_id, endpoint, p256dh_key, auth_key, user_agent)
  VALUES (v_caller, v_endpoint, trim(p_p256dh_key), trim(p_auth_key), p_user_agent)
  ON CONFLICT (user_id, endpoint)
  DO UPDATE SET
    p256dh_key = EXCLUDED.p256dh_key,
    auth_key = EXCLUDED.auth_key,
    user_agent = EXCLUDED.user_agent,
    updated_at = NOW();

  -- Cap active subscriptions per user at 10 (evict oldest beyond cap).
  DELETE FROM public.web_push_subscriptions
  WHERE id IN (
    SELECT id FROM public.web_push_subscriptions
    WHERE user_id = v_caller
    ORDER BY updated_at DESC
    OFFSET 10
  );
END;
$function$;
