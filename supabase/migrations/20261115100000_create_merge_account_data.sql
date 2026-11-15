-- v1.39.10 — "Connect existing Account" (Google <-> Apple identity linking/merge).
--
-- A user who signed up with one provider (e.g. Google on Android) and later signs in with a
-- different provider (e.g. Apple on iPhone) ends up with two separate auth.users/public.users
-- rows and two disjoint sets of trips, because Supabase Auth has no automatic link between
-- unrelated OAuth identities. This RPC reassigns every row the "source" (losing) account owns
-- onto the "destination" (surviving) account so both logins end up seeing the same data, right
-- before the calling Edge Function deletes the now-empty source auth.users row and the client
-- completes a genuine supabase.auth.linkIdentity() call.
--
-- Modeled directly on public.delete_own_account()'s latest body
-- (20261016100000_transfer_document_leg_prod.sql:73-244) — same session_replication_role
-- trick to dodge the trip_members organizer-guard triggers and per-row notification triggers
-- while bulk-reassigning, and the same "DELETE the loser's duplicate, then UPDATE the rest"
-- shape for every UNIQUE-constrained table. The key difference: delete_own_account always
-- reassigns to the fixed sentinel user and acts on auth.uid(); this function reassigns between
-- two arbitrary, explicitly-passed real users and is NEVER granted to `authenticated` — it is
-- only safe to call with ids a server has already independently verified (see
-- supabase/functions/link-existing-account/index.ts), since it would otherwise let any
-- authenticated caller absorb any other account's data.
--
-- trip_members is special-cased per the Tech Lead's explicit call: if both accounts are already
-- members of the same trip with different roles, the MORE PRIVILEGED role wins (organizer >
-- participant > guest) rather than unconditionally keeping the destination's row — this avoids
-- ever silently downgrading someone's own organizer status just because they happened to
-- initiate the merge from the lower-privileged side.
--
-- Known accepted limitation, inherited from delete_own_account's existing pattern (not a
-- regression introduced here): merged expense_documents/transfer_documents/activity_documents
-- rows get user_id/uploaded_by = destination, but the underlying Storage object's path still has
-- the SOURCE id in its leaf segment. Per 20261021130000_require_trip_membership_on_document_storage.sql,
-- viewing stays fine (SELECT is trip-membership-gated only), but re-uploading/deleting that
-- specific file later requires the destination to also be that trip's organizer. Not solved here.
--
-- Deliberately NOT reassigned (cascade/null away naturally when the source auth.users row is
-- deleted, and acceptable to lose — avoids overengineering a merge of ephemeral/low-value data):
-- notifications, restore_credentials, restore_credential_challenges, analytics_events (already
-- ON DELETE SET NULL). The source's avatar storage object is also left orphaned — harmless, since
-- nothing references it once the source public.users row is gone.

CREATE OR REPLACE FUNCTION public.merge_account_data(p_source UUID, p_destination UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sentinel UUID := '00000000-0000-0000-0000-000000000000';
BEGIN
  IF p_source IS NULL OR p_destination IS NULL THEN
    RAISE EXCEPTION 'Both source and destination user ids are required';
  END IF;

  IF p_source = p_destination THEN
    RAISE EXCEPTION 'Source and destination must be different accounts';
  END IF;

  IF p_source = v_sentinel OR p_destination = v_sentinel THEN
    RAISE EXCEPTION 'Cannot merge the sentinel user';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_source) THEN
    RAISE EXCEPTION 'Source account does not exist';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_destination) THEN
    RAISE EXCEPTION 'Destination account does not exist';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE id IN (p_source, p_destination) AND is_guest) THEN
    RAISE EXCEPTION 'Guest accounts cannot be merged';
  END IF;

  SET LOCAL session_replication_role = 'replica';

  ----------------------------------------------------------------
  -- trip_members FIRST (role-upgrade + dedupe), before trips.created_by below, so the
  -- destination already holds an organizer row for any trip it is about to become created_by
  -- for.
  ----------------------------------------------------------------
  UPDATE public.trip_members dst
  SET    role = CASE
    WHEN 'organizer'   IN (dst.role, src.role) THEN 'organizer'
    WHEN 'participant' IN (dst.role, src.role) THEN 'participant'
    ELSE 'guest'
  END
  FROM   public.trip_members src
  WHERE  dst.user_id = p_destination
  AND    src.user_id = p_source
  AND    src.trip_id = dst.trip_id;

  DELETE FROM public.trip_members src
  WHERE  src.user_id = p_source
  AND    EXISTS (
    SELECT 1 FROM public.trip_members dst
    WHERE  dst.user_id = p_destination AND dst.trip_id = src.trip_id
  );

  UPDATE public.trip_members SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- trips.created_by — plain reassignment. The trip_members step above already guarantees the
  -- destination is (at least) an organizer on any trip the source created, so this never leaves
  -- a trip's main-organizer without a matching trip_members row.
  ----------------------------------------------------------------
  UPDATE public.trips                     SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.invite_tokens             SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.activities                SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.accommodations            SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.shopping_lists            SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.shopping_items            SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.recipes                   SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.transfer_flights          SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.transfer_vehicles         SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.transfer_rentals          SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.transfer_public_transport SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.trip_notes                SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.activity_notes            SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.accommodation_notes       SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.prework_topics            SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.trip_messages             SET created_by = p_destination WHERE created_by = p_source;
  UPDATE public.expense_documents         SET uploaded_by = p_destination WHERE uploaded_by = p_source;

  UPDATE public.expenses
  SET    created_by = CASE WHEN created_by = p_source THEN p_destination ELSE created_by END,
         paid_by    = CASE WHEN paid_by    = p_source THEN p_destination ELSE paid_by    END,
         updated_by = CASE WHEN updated_by = p_source THEN p_destination ELSE updated_by END
  WHERE  created_by = p_source OR paid_by = p_source OR updated_by = p_source;

  UPDATE public.settlement_receipts SET settled_by = p_destination WHERE settled_by = p_source;

  ----------------------------------------------------------------
  -- expense_splits — UNIQUE(expense_id, user_id). If both accounts already have a split on the
  -- same expense, keep the destination's and drop the source's.
  ----------------------------------------------------------------
  DELETE FROM public.expense_splits
  WHERE  user_id    = p_source
  AND    expense_id IN (
    SELECT expense_id FROM public.expense_splits WHERE user_id = p_destination
  );

  UPDATE public.expense_splits
  SET    user_id    = CASE WHEN user_id    = p_source THEN p_destination ELSE user_id    END,
         covered_by = CASE WHEN covered_by = p_source THEN p_destination ELSE covered_by END
  WHERE  user_id = p_source OR covered_by = p_source;

  ----------------------------------------------------------------
  -- transfer_documents — UNIQUE(flight_id, user_id, leg) and UNIQUE(public_transport_id, user_id).
  ----------------------------------------------------------------
  DELETE FROM public.transfer_documents td
  WHERE  td.user_id = p_source
  AND    (
    (td.flight_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.transfer_documents d
      WHERE  d.user_id = p_destination AND d.flight_id = td.flight_id AND d.leg = td.leg
    ))
    OR (td.public_transport_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.transfer_documents d
      WHERE  d.user_id = p_destination AND d.public_transport_id = td.public_transport_id
    ))
  );

  UPDATE public.transfer_documents
  SET    user_id     = CASE WHEN user_id     = p_source THEN p_destination ELSE user_id     END,
         uploaded_by = CASE WHEN uploaded_by = p_source THEN p_destination ELSE uploaded_by END
  WHERE  user_id = p_source OR uploaded_by = p_source;

  ----------------------------------------------------------------
  -- activity_documents — UNIQUE(activity_id, user_id).
  ----------------------------------------------------------------
  DELETE FROM public.activity_documents
  WHERE  user_id     = p_source
  AND    activity_id IN (
    SELECT activity_id FROM public.activity_documents WHERE user_id = p_destination
  );

  UPDATE public.activity_documents
  SET    user_id     = CASE WHEN user_id     = p_source THEN p_destination ELSE user_id     END,
         uploaded_by = CASE WHEN uploaded_by = p_source THEN p_destination ELSE uploaded_by END
  WHERE  user_id = p_source OR uploaded_by = p_source;

  ----------------------------------------------------------------
  -- Vote / passenger join tables — UNIQUE(parent_id, user_id). Re-voting/re-assigning under the
  -- destination's existing row always wins; the source's duplicate is simply dropped.
  ----------------------------------------------------------------
  DELETE FROM public.activity_votes av
  WHERE  av.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.activity_votes d WHERE d.user_id = p_destination AND d.activity_id = av.activity_id);
  UPDATE public.activity_votes SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.accommodation_votes acv
  WHERE  acv.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.accommodation_votes d WHERE d.user_id = p_destination AND d.accommodation_id = acv.accommodation_id);
  UPDATE public.accommodation_votes SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.transfer_flight_votes tfv
  WHERE  tfv.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.transfer_flight_votes d WHERE d.user_id = p_destination AND d.flight_id = tfv.flight_id);
  UPDATE public.transfer_flight_votes SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.transfer_flight_passengers tfp
  WHERE  tfp.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.transfer_flight_passengers d WHERE d.user_id = p_destination AND d.flight_id = tfp.flight_id);
  UPDATE public.transfer_flight_passengers SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.transfer_vehicle_passengers tvp
  WHERE  tvp.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.transfer_vehicle_passengers d WHERE d.user_id = p_destination AND d.vehicle_id = tvp.vehicle_id);
  UPDATE public.transfer_vehicle_passengers SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.transfer_public_transport_passengers tpp
  WHERE  tpp.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.transfer_public_transport_passengers d WHERE d.user_id = p_destination AND d.public_transport_id = tpp.public_transport_id);
  UPDATE public.transfer_public_transport_passengers SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- prework_preferences — UNIQUE(topic_id, user_id).
  ----------------------------------------------------------------
  DELETE FROM public.prework_preferences pp
  WHERE  pp.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.prework_preferences d WHERE d.user_id = p_destination AND d.topic_id = pp.topic_id);
  UPDATE public.prework_preferences SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- document_access_grants — UNIQUE(request_id, user_id).
  ----------------------------------------------------------------
  DELETE FROM public.document_access_grants g
  WHERE  g.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.document_access_grants d WHERE d.user_id = p_destination AND d.request_id = g.request_id);
  UPDATE public.document_access_grants SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- notification_preferences — UNIQUE(user_id, trip_id).
  ----------------------------------------------------------------
  DELETE FROM public.notification_preferences np
  WHERE  np.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.notification_preferences d WHERE d.user_id = p_destination AND d.trip_id = np.trip_id);
  UPDATE public.notification_preferences SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- user_push_tokens — UNIQUE(user_id, push_token). web_push_subscriptions — UNIQUE(user_id, endpoint).
  -- Collisions are only theoretically possible (same physical token string under both accounts),
  -- but handled for robustness.
  ----------------------------------------------------------------
  DELETE FROM public.user_push_tokens upt
  WHERE  upt.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.user_push_tokens d WHERE d.user_id = p_destination AND d.push_token = upt.push_token);
  UPDATE public.user_push_tokens SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.web_push_subscriptions wps
  WHERE  wps.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.web_push_subscriptions d WHERE d.user_id = p_destination AND d.endpoint = wps.endpoint);
  UPDATE public.web_push_subscriptions SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- packing_items — personal packing list, partial UNIQUE(trip_id, user_id, source_shared_item_id)
  -- WHERE source_shared_item_id IS NOT NULL. Only items claimed from a shared "who has" item can
  -- collide; freeform items never do.
  ----------------------------------------------------------------
  DELETE FROM public.packing_items pi
  WHERE  pi.user_id = p_source
  AND    pi.source_shared_item_id IS NOT NULL
  AND    EXISTS (
    SELECT 1 FROM public.packing_items d
    WHERE  d.user_id = p_destination
    AND    d.trip_id = pi.trip_id
    AND    d.source_shared_item_id = pi.source_shared_item_id
  );
  UPDATE public.packing_items SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- user_travel_documents — UNIQUE(user_id, document_type). This is the one real, user-visible
  -- data loss case: if both accounts already have a document of the same type on file, the
  -- source's is dropped (surfaced in the confirmation UI before commit, not silently).
  ----------------------------------------------------------------
  DELETE FROM public.user_travel_documents td
  WHERE  td.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.user_travel_documents d WHERE d.user_id = p_destination AND d.document_type = td.document_type);
  UPDATE public.user_travel_documents SET user_id = p_destination WHERE user_id = p_source;

  ----------------------------------------------------------------
  -- shared_packing_items / lost_found_cases — plain FK + nullable secondary FK, no unique key.
  ----------------------------------------------------------------
  UPDATE public.shared_packing_items
  SET    created_by = CASE WHEN created_by = p_source THEN p_destination ELSE created_by END,
         claimed_by = CASE WHEN claimed_by = p_source THEN p_destination ELSE claimed_by END
  WHERE  created_by = p_source OR claimed_by = p_source;

  UPDATE public.lost_found_cases
  SET    created_by  = CASE WHEN created_by  = p_source THEN p_destination ELSE created_by  END,
         target_user = CASE WHEN target_user = p_source THEN p_destination ELSE target_user END
  WHERE  created_by = p_source OR target_user = p_source;

  -- Safety net — every table above should have already moved every trip_members row, but in
  -- case a future table is added here without a matching line, this still lets the final DELETE
  -- below proceed instead of failing on a stray FK.
  DELETE FROM public.trip_members WHERE user_id = p_source;

  SET LOCAL session_replication_role = 'origin';
END;
$$;

-- Callable ONLY by the service role (via the link-existing-account Edge Function, which has
-- already independently verified both ids server-side). Unlike delete_own_account() — safe for
-- any authenticated caller because it only ever acts on auth.uid() — this function takes two
-- explicit ids and must never be reachable by an ordinary authenticated client. Lives in
-- `public` (not `private`) because it must be callable via supabase-js .rpc() from the Edge
-- Function, and PostgREST only exposes functions in the schemas listed under api.schemas
-- (public, graphql_public) — the REVOKE/GRANT pair below, not schema placement, is what locks
-- it down.
REVOKE ALL ON FUNCTION public.merge_account_data(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.merge_account_data(UUID, UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.merge_account_data(UUID, UUID) TO service_role;
