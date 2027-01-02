-- Security Audit Remediation — Migration 2: Concurrency Locks, Data Integrity & Atomic RPCs
--
-- Addresses verified live findings from the 2027-01-02 full security audit:
--   1. Travel document access: require active trip membership on list/reveal, lock grant
--      row FOR UPDATE against revoke TOCTOU, serialize create_document_access_request.
--   2. Expenses & settlements: lock parent expense row FOR UPDATE in cover/uncover/update,
--      prevent settled-split silent debt erasure in cover_split, guard concurrent
--      settle_all_expenses with advisory lock.
--   3. Account merge & deletion: preserve colliding expense_splits sums (sum into surviving
--      row instead of dropping!), ordered advisory locks on merge, migrate user_apple_tokens,
--      document_access_requests, trip_tab_reads, roadmap_feature_requests & roadmap_feature_upvotes,
--      revoke solo-trip invite tokens on delete, resync trips.member_count & backfill existing
--      drifted trips, reset session_replication_role in finalize_guest_account_upgrade.
--   4. Voting concurrency, deadlines, organizer guards & mystery privacy:
--      FOR UPDATE locks on auto_finalize_* triggers, blocker check + votes_revealed_at in
--      retroactive_auto_close_activity, organizer guards in create_activity + BEFORE INSERT
--      triggers on activities/accommodations/transfer_flights, avoid bumping updated_at when
--      only voting_deadline_reminded_at changes, FOR UPDATE SKIP LOCKED on cron scans,
--      redact mystery creator identity in notifications, fix activity currency in cost RPCs,
--      drop unused public.auto_finalize_flight_voting().
--   5. Packing, invites, notifications & service-role Edge Function atomic helpers:
--      FOR UPDATE + re-claim soft-delete fix in claim_shared_packing_item, rpc_bypass GUC,
--      redeem_invite_token deleted_at check, sleeper nudge deleted_at + reminder pref,
--      restrict_notification_update_fields locks context_* columns, service-role helpers
--      for restore-credential (atomic consume/replace/rate-limit) and link-existing-account
--      (side-effect-free identity lookup).
--
-- All existing RPC signatures are unchanged (zero overloads introduced).

--------------------------------------------------------------------------------
-- 1. Travel document access: membership check, FOR UPDATE lock, request serialization
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_document_access_request(p_trip_id uuid, p_duration_minutes integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller     UUID := auth.uid();
  v_request_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_organizer(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only trip organizers can request document access';
  END IF;

  IF p_duration_minutes NOT IN (15, 30, 60) THEN
    RAISE EXCEPTION 'Duration must be 15, 30, or 60 minutes';
  END IF;

  -- Serialize concurrent organizers on the same trip.
  PERFORM pg_advisory_xact_lock(hashtext('doc_access_req:' || p_trip_id::text));

  -- Match respond_to_document_access_request's 24h response window so overlapping open
  -- requests cannot be created while an earlier request is still respondable.
  IF EXISTS (
    SELECT 1 FROM public.document_access_requests r
    WHERE r.trip_id = p_trip_id
      AND (
        r.created_at > NOW() - INTERVAL '24 hours'
        OR EXISTS (
          SELECT 1 FROM public.document_access_grants g
          WHERE g.request_id = r.id
            AND g.granted     = true
            AND (
              (g.expires_at IS NULL AND g.grant_deadline > NOW())
              OR g.expires_at > NOW()
            )
        )
      )
  ) THEN
    RAISE EXCEPTION 'There is already an active document access request for this trip';
  END IF;

  INSERT INTO public.document_access_requests (trip_id, requested_by, duration_minutes)
  VALUES (p_trip_id, v_caller, p_duration_minutes)
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_member_document_access_list(p_trip_id uuid)
 RETURNS TABLE(user_id uuid, user_name text, user_avatar text, document_type text, activated_at timestamp with time zone, expires_at timestamp with time zone, grant_deadline timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_organizer(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only trip organizers can view member documents';
  END IF;

  RETURN QUERY
  SELECT
    d.user_id,
    u.name        AS user_name,
    u.avatar_url  AS user_avatar,
    d.document_type,
    g.activated_at,
    g.expires_at,
    g.grant_deadline
  FROM public.document_access_grants g
  JOIN public.document_access_requests r ON r.id = g.request_id
  JOIN public.user_travel_documents d    ON d.user_id = g.user_id
  JOIN public.users u                    ON u.id = d.user_id
  WHERE r.trip_id      = p_trip_id
    AND r.requested_by = v_caller
    AND g.granted      = true
    AND g.grant_deadline > NOW()
    AND (g.expires_at IS NULL OR g.expires_at > NOW())
    AND private.is_trip_member(p_trip_id, g.user_id)
  ORDER BY u.name ASC, d.document_type ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reveal_member_documents(p_trip_id uuid, p_member_user_id uuid)
 RETURNS TABLE(user_id uuid, user_name text, user_avatar text, document_type text, full_legal_name text, document_number text, date_of_birth text, nationality text, issuing_country text, expiry_date date, notes text, grant_expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller            UUID := auth.uid();
  v_key               TEXT;
  v_grant             RECORD;
  v_effective_expires TIMESTAMPTZ;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_organizer(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Only trip organizers can view member documents';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, p_member_user_id) THEN
    RAISE EXCEPTION 'No active document access grant for this member';
  END IF;

  -- Lock the grant row to serialize with revoke_document_access() and concurrent first opens.
  SELECT g.*, r.duration_minutes
  INTO v_grant
  FROM public.document_access_grants g
  JOIN public.document_access_requests r ON r.id = g.request_id
  WHERE r.trip_id      = p_trip_id
    AND r.requested_by = v_caller
    AND g.user_id      = p_member_user_id
    AND g.granted      = true
  ORDER BY g.responded_at DESC
  LIMIT 1
  FOR UPDATE OF g;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active document access grant for this member';
  END IF;

  IF v_grant.grant_deadline <= NOW() THEN
    RAISE EXCEPTION 'This document access grant expired before it was opened';
  END IF;

  v_effective_expires := v_grant.expires_at;

  IF v_grant.activated_at IS NULL THEN
    UPDATE public.document_access_grants
    SET activated_at = NOW(),
        expires_at   = NOW() + (v_grant.duration_minutes || ' minutes')::INTERVAL
    WHERE id = v_grant.id
      AND granted = true
      AND activated_at IS NULL
    RETURNING expires_at INTO v_effective_expires;

    IF v_effective_expires IS NULL THEN
      RAISE EXCEPTION 'No active document access grant for this member';
    END IF;
  END IF;

  IF v_effective_expires <= NOW() THEN
    RAISE EXCEPTION 'This document access grant has expired';
  END IF;

  v_key := private.get_travel_doc_encryption_key();

  INSERT INTO public.document_access_audit_log (organizer_id, trip_id, member_id, document_type)
  SELECT v_caller, p_trip_id, d.user_id, d.document_type
  FROM public.user_travel_documents d
  WHERE d.user_id = p_member_user_id;

  RETURN QUERY
  SELECT
    d.user_id,
    u.name                                                          AS user_name,
    u.avatar_url                                                    AS user_avatar,
    d.document_type,
    extensions.pgp_sym_decrypt(d.full_legal_name, v_key)            AS full_legal_name,
    extensions.pgp_sym_decrypt(d.document_number, v_key)            AS document_number,
    CASE WHEN d.date_of_birth IS NOT NULL
         THEN extensions.pgp_sym_decrypt(d.date_of_birth, v_key) END AS date_of_birth,
    d.nationality,
    d.issuing_country,
    d.expiry_date,
    CASE WHEN d.notes IS NOT NULL
         THEN extensions.pgp_sym_decrypt(d.notes, v_key) END        AS notes,
    v_effective_expires                                             AS grant_expires_at
  FROM public.user_travel_documents d
  JOIN public.users u ON u.id = d.user_id
  WHERE d.user_id = p_member_user_id
  ORDER BY d.document_type ASC;
END;
$function$;

--------------------------------------------------------------------------------
-- 2. Expense splits, cover/uncover, update_expense_with_splits, settle_all_expenses
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cover_split(p_split_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller        UUID := auth.uid();
  v_expense_id    UUID;
  v_split_user    UUID;
  v_paid_by       UUID;
  v_trip_id       UUID;
  v_amount        NUMERIC(10,2);
  v_covering_id   UUID;
  v_role          TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Look up parent expense first and lock it to serialize concurrent cover/uncover/update/settle.
  SELECT es.expense_id INTO v_expense_id
    FROM public.expense_splits es
   WHERE es.id = p_split_id;

  IF v_expense_id IS NULL THEN
    RAISE EXCEPTION 'Split not found, already covered, or not open';
  END IF;

  PERFORM 1 FROM public.expenses WHERE id = v_expense_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Split not found, already covered, or not open';
  END IF;

  SELECT es.user_id, e.paid_by, e.trip_id, es.amount_owed
    INTO v_split_user, v_paid_by, v_trip_id, v_amount
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
   WHERE es.id = p_split_id
     AND e.archived_at IS NULL
     AND es.covered_by IS NULL
     AND es.status = 'open'
   FOR UPDATE OF es;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Split not found, already covered, or not open';
  END IF;
  IF v_caller = v_split_user THEN
    RAISE EXCEPTION 'Cannot cover your own split';
  END IF;

  SELECT role INTO v_role
    FROM public.trip_members
   WHERE trip_id = v_trip_id AND user_id = v_caller;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;
  IF v_role = 'guest' THEN
    RAISE EXCEPTION 'Guests cannot cover splits';
  END IF;

  UPDATE public.expense_splits
     SET amount_owed = 0,
         covered_by = v_caller,
         original_amount = v_amount,
         status = 'settled'
   WHERE id = p_split_id
     AND covered_by IS NULL
     AND status = 'open';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Split not found, already covered, or not open';
  END IF;

  SELECT id INTO v_covering_id
    FROM public.expense_splits
   WHERE expense_id = v_expense_id AND user_id = v_caller
   FOR UPDATE;

  IF v_covering_id IS NOT NULL THEN
    -- Re-open the covering member's split when they are not the payer so debt is never
    -- silently absorbed into an already-settled split.
    UPDATE public.expense_splits
       SET amount_owed = amount_owed + v_amount,
           status = CASE WHEN v_caller = v_paid_by THEN 'settled' ELSE 'open' END
     WHERE id = v_covering_id;
  ELSE
    INSERT INTO public.expense_splits (expense_id, user_id, amount_owed, status)
    VALUES (
      v_expense_id,
      v_caller,
      v_amount,
      CASE WHEN v_caller = v_paid_by THEN 'settled' ELSE 'open' END
    );
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.uncover_split(p_split_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller             UUID := auth.uid();
  v_expense_id         UUID;
  v_trip_id            UUID;
  v_covered_by         UUID;
  v_orig_amount        NUMERIC(10,2);
  v_covering_amount    NUMERIC(10,2);
  v_role               TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT es.expense_id INTO v_expense_id
    FROM public.expense_splits es
   WHERE es.id = p_split_id;

  IF v_expense_id IS NULL THEN
    RAISE EXCEPTION 'Split not found or not covered';
  END IF;

  PERFORM 1 FROM public.expenses WHERE id = v_expense_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Split not found or not covered';
  END IF;

  SELECT e.trip_id, es.covered_by, es.original_amount
    INTO v_trip_id, v_covered_by, v_orig_amount
    FROM public.expense_splits es
    JOIN public.expenses e ON e.id = es.expense_id
   WHERE es.id = p_split_id
     AND e.archived_at IS NULL
     AND es.covered_by IS NOT NULL
   FOR UPDATE OF es;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Split not found or not covered';
  END IF;

  SELECT role INTO v_role
    FROM public.trip_members
   WHERE trip_id = v_trip_id AND user_id = v_caller;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;
  IF v_caller != v_covered_by AND v_role != 'organizer' THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.expense_splits
     SET amount_owed = v_orig_amount,
         covered_by = NULL,
         original_amount = NULL,
         status = 'open'
   WHERE id = p_split_id
     AND covered_by IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Split not found or not covered';
  END IF;

  SELECT amount_owed INTO v_covering_amount
    FROM public.expense_splits
   WHERE expense_id = v_expense_id AND user_id = v_covered_by
   FOR UPDATE;

  IF v_covering_amount IS NOT NULL THEN
    IF v_covering_amount - v_orig_amount <= 0 THEN
      DELETE FROM public.expense_splits
       WHERE expense_id = v_expense_id AND user_id = v_covered_by;
    ELSE
      UPDATE public.expense_splits
         SET amount_owed = amount_owed - v_orig_amount
       WHERE expense_id = v_expense_id AND user_id = v_covered_by;
    END IF;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_expense_with_splits(p_expense_id uuid, p_title text, p_amount numeric, p_paid_by uuid, p_split_method text, p_splits jsonb, p_currency text DEFAULT NULL::text, p_related_type text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_is_business boolean DEFAULT NULL::boolean, p_tip_amount numeric DEFAULT NULL::numeric, p_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller          UUID := auth.uid();
  v_trip_id         UUID;
  v_created_by      UUID;
  v_role            TEXT;
  v_paid_by         UUID;
  v_split_count     INT;
  v_entry           JSONB;
  v_user_id         UUID;
  v_amount          NUMERIC(10,2);
  v_total_shares    INT;
  v_sum_check       NUMERIC(10,2);
  v_i               INT;
  v_even_amt        NUMERIC(10,2);
  v_running         NUMERIC(10,2) := 0;
  v_shares_val      INT;
  v_base_currency   TEXT;
  v_currency        TEXT;
  v_exchange_rate   NUMERIC(18,8);
  v_rate_base       NUMERIC(18,8);
  v_rate_target     NUMERIC(18,8);
  v_converted_amt   NUMERIC(10,2);
  v_owed_base       NUMERIC(10,2);
  v_existing_tip    NUMERIC(10,2);
  v_tip             NUMERIC(10,2);
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Lock parent expense row to serialize against concurrent settle/cover/update.
  SELECT trip_id, created_by, tip_amount, paid_by
    INTO v_trip_id, v_created_by, v_existing_tip, v_paid_by
    FROM public.expenses
   WHERE id = p_expense_id AND archived_at IS NULL
   FOR UPDATE;

  IF v_trip_id IS NULL THEN
    RAISE EXCEPTION 'Expense not found';
  END IF;

  SELECT role INTO v_role
    FROM public.trip_members
   WHERE trip_id = v_trip_id AND user_id = v_caller;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  IF v_role != 'organizer' AND v_created_by != v_caller THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.expense_splits
     WHERE expense_id = p_expense_id
       AND user_id != v_paid_by
       AND status = 'settled'
  ) THEN
    RAISE EXCEPTION 'Expense has a settled split — unsettle it before changing the amount, payer or split';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = v_trip_id AND user_id = p_paid_by
  ) THEN
    RAISE EXCEPTION 'Payer must be a trip member';
  END IF;

  IF p_currency IS NULL THEN
    SELECT currency INTO v_currency FROM public.expenses WHERE id = p_expense_id;
  ELSE
    v_currency := p_currency;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.currency_catalog WHERE code = v_currency AND is_active
  ) THEN
    RAISE EXCEPTION 'Unsupported currency: %', v_currency;
  END IF;

  IF p_related_type IS NOT NULL AND p_related_type NOT IN (
    'accommodation', 'activity', 'transport', 'shopping', 'manual',
    'food_drink', 'groceries', 'fuel_parking', 'tickets_entry', 'health', 'souvenirs'
  ) THEN
    RAISE EXCEPTION 'Invalid category: %', p_related_type;
  END IF;

  IF p_tip_amount IS NULL THEN
    v_tip := LEAST(v_existing_tip, p_amount);
  ELSE
    v_tip := p_tip_amount;
  END IF;

  IF v_tip < 0 OR v_tip > p_amount THEN
    RAISE EXCEPTION 'Tip must be between 0 and the expense amount';
  END IF;

  IF p_created_at IS NOT NULL AND p_created_at > NOW() + INTERVAL '1 day' THEN
    RAISE EXCEPTION 'Creation date cannot be more than a day in the future';
  END IF;

  v_split_count := jsonb_array_length(p_splits);
  IF v_split_count IS NULL OR v_split_count < 1 THEN
    RAISE EXCEPTION 'At least one split member required';
  END IF;

  IF v_split_count > 50 THEN
    RAISE EXCEPTION 'Too many splits (maximum 50)';
  END IF;

  IF p_split_method NOT IN ('even', 'exact', 'shares', 'cover') THEN
    RAISE EXCEPTION 'Invalid split method: %', p_split_method;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_splits) e
    LEFT JOIN public.trip_members tm
      ON tm.trip_id = v_trip_id AND tm.user_id = (e->>'user_id')::UUID
    WHERE tm.user_id IS NULL
      AND (e->>'user_id')::UUID != '00000000-0000-0000-0000-000000000000'::UUID
  ) THEN
    RAISE EXCEPTION 'All split members must be trip members';
  END IF;

  IF p_split_method = 'exact' THEN
    SELECT COALESCE(SUM((e->>'amount')::NUMERIC), 0)
      INTO v_sum_check
      FROM jsonb_array_elements(p_splits) e;
    IF ROUND(v_sum_check, 2) != ROUND(p_amount, 2) THEN
      RAISE EXCEPTION 'Split amounts (%) do not sum to expense amount (%)', v_sum_check, p_amount;
    END IF;
  END IF;

  IF p_split_method = 'shares' THEN
    SELECT COALESCE(SUM((e->>'shares')::INT), 0)
      INTO v_total_shares
      FROM jsonb_array_elements(p_splits) e;
    IF v_total_shares <= 0 THEN
      RAISE EXCEPTION 'Total shares must be greater than zero';
    END IF;
  END IF;

  IF p_split_method = 'cover' THEN
    IF v_split_count != 1 THEN
      RAISE EXCEPTION 'Cover method requires exactly one split entry';
    END IF;
    IF (p_splits->0->>'user_id')::UUID = p_paid_by THEN
      RAISE EXCEPTION 'Cannot cover yourself';
    END IF;
  END IF;

  SELECT base_currency INTO v_base_currency FROM public.trips WHERE id = v_trip_id;

  IF v_currency = v_base_currency THEN
    v_exchange_rate := 1;
  ELSE
    v_rate_base   := private.get_latest_exchange_rate(v_base_currency);
    v_rate_target := private.get_latest_exchange_rate(v_currency);
    IF v_rate_base IS NULL OR v_rate_target IS NULL THEN
      RAISE EXCEPTION 'Exchange rate unavailable for % -> %', v_currency, v_base_currency;
    END IF;
    v_exchange_rate := v_rate_base / v_rate_target;
  END IF;

  v_converted_amt := ROUND(p_amount * v_exchange_rate, 2);

  UPDATE public.expenses
     SET title            = p_title,
         description      = CASE
                               WHEN p_description IS NULL THEN description
                               WHEN p_description = '' THEN NULL
                               ELSE p_description
                             END,
         amount           = p_amount,
         currency         = v_currency,
         paid_by          = p_paid_by,
         related_type     = COALESCE(p_related_type, related_type),
         split_method     = p_split_method,
         updated_by       = v_caller,
         exchange_rate    = v_exchange_rate,
         converted_amount = v_converted_amt,
         is_business      = COALESCE(p_is_business, is_business),
         tip_amount       = v_tip,
         created_at       = COALESCE(p_created_at, created_at)
   WHERE id = p_expense_id;

  DELETE FROM public.expense_splits WHERE expense_id = p_expense_id;

  IF p_split_method = 'even' THEN
    v_even_amt := ROUND(p_amount / v_split_count, 2);
  END IF;

  FOR v_i IN 0..(v_split_count - 1) LOOP
    v_entry := p_splits->v_i;
    v_user_id := (v_entry->>'user_id')::UUID;

    CASE p_split_method
      WHEN 'even' THEN
        IF v_i = v_split_count - 1 THEN
          v_amount := p_amount - v_running;
        ELSE
          v_amount := v_even_amt;
        END IF;
      WHEN 'exact' THEN
        v_amount := ROUND((v_entry->>'amount')::NUMERIC, 2);
      WHEN 'shares' THEN
        v_shares_val := (v_entry->>'shares')::INT;
        IF v_i = v_split_count - 1 THEN
          v_amount := p_amount - v_running;
        ELSE
          v_amount := ROUND(p_amount * v_shares_val / v_total_shares, 2);
        END IF;
      WHEN 'cover' THEN
        v_amount := p_amount;
    END CASE;

    v_running := v_running + v_amount;
    v_owed_base := ROUND(v_amount * v_exchange_rate, 2);

    INSERT INTO public.expense_splits (expense_id, user_id, amount_owed, status, amount_owed_original_currency)
    VALUES (
      p_expense_id,
      v_user_id,
      v_owed_base,
      CASE WHEN v_user_id = p_paid_by THEN 'settled' ELSE 'open' END,
      CASE WHEN v_currency = v_base_currency THEN NULL ELSE v_amount END
    );
  END LOOP;

  PERFORM private.absorb_split_rounding(p_expense_id, v_converted_amt, p_split_method);
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_all_expenses(p_trip_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller         UUID          := auth.uid();
  v_trip_title     TEXT;
  v_caller_name    TEXT;
  v_currency       TEXT;
  v_creditor_ids   UUID[]        := '{}';
  v_creditor_amts  NUMERIC[]     := '{}';
  v_debtor_ids     UUID[]        := '{}';
  v_debtor_amts    NUMERIC[]     := '{}';
  v_ci             INT           := 1;
  v_di             INT           := 1;
  v_transfer       NUMERIC;
  v_rounded        NUMERIC;
  v_user_names     JSONB         := '{}'::jsonb;
  v_settlements    JSONB         := '[]'::jsonb;
  v_settle_total   NUMERIC(10,2) := 0;
  v_split          RECORD;
  v_count          INT           := 0;
  v_split_ids      UUID[]        := '{}';
  v_members_snap   JSONB;
  v_snapshot       JSONB;
  v_receipt_id     UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_organizer(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  -- Serialize concurrent organizers calling settle_all_expenses on the same trip.
  PERFORM pg_advisory_xact_lock(hashtext('settle_trip:' || p_trip_id::text));

  SELECT title, base_currency INTO v_trip_title, v_currency
    FROM public.trips WHERE id = p_trip_id;

  SELECT name INTO v_caller_name
    FROM public.users WHERE id = v_caller;

  SELECT COALESCE(jsonb_object_agg(u.id::text, COALESCE(u.name, '?')), '{}'::jsonb)
    INTO v_user_names
    FROM public.trip_members tm
    JOIN public.users u ON u.id = tm.user_id
   WHERE tm.trip_id = p_trip_id;

  SELECT
    array_agg(user_id            ORDER BY net_bal DESC) FILTER (WHERE net_bal > 0),
    array_agg(ROUND(net_bal, 2)  ORDER BY net_bal DESC) FILTER (WHERE net_bal > 0),
    array_agg(user_id            ORDER BY net_bal ASC)  FILTER (WHERE net_bal < 0),
    array_agg(ROUND(ABS(net_bal), 2) ORDER BY net_bal ASC)  FILTER (WHERE net_bal < 0)
  INTO v_creditor_ids, v_creditor_amts, v_debtor_ids, v_debtor_amts
  FROM (
    SELECT
      b.user_id,
      CASE WHEN ABS(b.net_balance) < 0.01 THEN 0::NUMERIC ELSE ROUND(b.net_balance, 2)::NUMERIC END AS net_bal
    FROM private.trip_member_balances(p_trip_id) b
  ) nb;

  WHILE v_ci <= COALESCE(array_length(v_creditor_ids, 1), 0)
    AND v_di <= COALESCE(array_length(v_debtor_ids, 1), 0)
  LOOP
    v_transfer := LEAST(v_creditor_amts[v_ci], v_debtor_amts[v_di]);
    v_rounded  := ROUND(v_transfer, 2);

    IF v_rounded > 0 THEN
      v_settlements := v_settlements || jsonb_build_object(
        'from_user_id',   v_debtor_ids[v_di],
        'from_user_name', COALESCE(v_user_names->>(v_debtor_ids[v_di]::text), '?'),
        'to_user_id',     v_creditor_ids[v_ci],
        'to_user_name',   COALESCE(v_user_names->>(v_creditor_ids[v_ci]::text), '?'),
        'amount',         v_rounded
      );
      v_settle_total := v_settle_total + v_rounded;
    END IF;

    v_creditor_amts[v_ci] := v_creditor_amts[v_ci] - v_transfer;
    v_debtor_amts[v_di]   := v_debtor_amts[v_di]   - v_transfer;

    IF v_creditor_amts[v_ci] < 0.01 THEN v_ci := v_ci + 1; END IF;
    IF v_debtor_amts[v_di]   < 0.01 THEN v_di := v_di + 1; END IF;
  END LOOP;

  FOR v_split IN
    SELECT es.id AS split_id
      FROM public.expense_splits es
      JOIN public.expenses e ON e.id = es.expense_id
     WHERE e.trip_id      = p_trip_id
       AND e.archived_at  IS NULL
       AND es.user_id     != e.paid_by
       AND es.status      = 'open'
       AND es.covered_by  IS NULL
       AND e.split_method != 'cover'
     ORDER BY e.created_at
     FOR UPDATE OF es
  LOOP
    UPDATE public.expense_splits SET status = 'settled' WHERE id = v_split.split_id;
    v_split_ids := v_split_ids || v_split.split_id;
    v_count     := v_count + 1;
  END LOOP;

  UPDATE public.expense_splits es2
     SET status = 'settled'
    FROM public.expenses e2
   WHERE es2.expense_id = e2.id
     AND e2.split_method = 'cover'
     AND e2.archived_at IS NULL
     AND e2.trip_id = p_trip_id
     AND es2.status = 'open'
     AND es2.id = ANY(
       SELECT es3.id
         FROM public.expense_splits es3
         JOIN public.expenses e3 ON e3.id = es3.expense_id
        WHERE e3.trip_id = p_trip_id
          AND e3.split_method = 'cover'
          AND e3.archived_at IS NULL
          AND es3.status = 'open'
          AND EXISTS (
            SELECT 1
              FROM public.expense_splits settled_s
              JOIN public.expenses settled_e ON settled_e.id = settled_s.expense_id
             WHERE settled_s.id = ANY(v_split_ids)
               AND settled_s.user_id = e3.paid_by
               AND settled_e.paid_by = es3.user_id
          )
     );

  IF v_count = 0 THEN
    RAISE EXCEPTION 'No open splits to settle';
  END IF;

  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('user_id', tm.user_id, 'name', COALESCE(u.name, '?'))),
    '[]'::jsonb
  )
    INTO v_members_snap
    FROM public.trip_members tm
    JOIN public.users u ON u.id = tm.user_id
   WHERE tm.trip_id = p_trip_id;

  v_snapshot := jsonb_build_object(
    'settlements',       v_settlements,
    'members',           v_members_snap,
    'settled_split_ids', to_jsonb(v_split_ids)
  );

  INSERT INTO public.settlement_receipts (trip_id, settled_by, currency, total_amount, splits_count, snapshot)
  VALUES (p_trip_id, v_caller, v_currency, ROUND(v_settle_total, 2), v_count, v_snapshot)
  RETURNING id INTO v_receipt_id;

  PERFORM private.create_trip_notification(
    p_trip_id,
    v_caller,
    'expense_settlement',
    'Expenses settled',
    COALESCE(v_caller_name, 'Someone') || ' settled all expenses in "'
      || COALESCE(v_trip_title, 'your trip') || '".',
    'settlement_receipt',
    v_receipt_id,
    NULL::TEXT,
    v_trip_title,
    v_caller_name
  );

  RETURN v_receipt_id;
END;
$function$;

--------------------------------------------------------------------------------
-- 3. Account merge, account deletion, finalize_guest_account_upgrade & member_count backfill
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_guest_account_upgrade()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller     UUID := auth.uid();
  v_email      TEXT;
  v_name       TEXT;
  v_avatar_url TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, true) THEN
    RAISE EXCEPTION 'A real identity must be linked before finalizing the upgrade';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_caller AND is_guest) THEN
    RETURN;
  END IF;

  SELECT
    au.email,
    COALESCE(au.raw_user_meta_data ->> 'full_name', au.raw_user_meta_data ->> 'name'),
    COALESCE(au.raw_user_meta_data ->> 'avatar_url', au.raw_user_meta_data ->> 'picture')
  INTO v_email, v_name, v_avatar_url
  FROM auth.users au
  WHERE au.id = v_caller;

  SET LOCAL session_replication_role = 'replica';

  UPDATE public.users
  SET
    is_guest = false,
    guest_upgraded_at = COALESCE(guest_upgraded_at, NOW()),
    email = COALESCE(email, v_email),
    name = CASE WHEN name IN ('Guest', 'User', '') AND v_name IS NOT NULL THEN v_name ELSE name END,
    avatar_url = COALESCE(avatar_url, v_avatar_url)
  WHERE id = v_caller;

  UPDATE public.trip_members
  SET role = 'participant'
  WHERE user_id = v_caller AND role = 'guest';

  SET LOCAL session_replication_role = 'origin';
END;
$function$;

CREATE OR REPLACE FUNCTION public.merge_account_data(p_source UUID, p_destination UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sentinel UUID := '00000000-0000-0000-0000-000000000000';
  v_affected_trips UUID[];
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

  -- Ordered advisory locks prevent concurrent or reciprocal (A->B vs B->A) merge races.
  PERFORM pg_advisory_xact_lock(hashtext('account_merge:' || LEAST(p_source, p_destination)::text));
  PERFORM pg_advisory_xact_lock(hashtext('account_merge:' || GREATEST(p_source, p_destination)::text));

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_source) THEN
    RAISE EXCEPTION 'Source account does not exist';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_destination) THEN
    RAISE EXCEPTION 'Destination account does not exist';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users WHERE id IN (p_source, p_destination) AND is_guest) THEN
    RAISE EXCEPTION 'Guest accounts cannot be merged';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT trip_id), '{}')
    INTO v_affected_trips
    FROM public.trip_members
   WHERE user_id IN (p_source, p_destination);

  SET LOCAL session_replication_role = 'replica';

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

  -- Preserve money conservation: fold colliding source split amounts into destination's row
  -- before deleting the duplicate row.
  UPDATE public.expense_splits dst
  SET    amount_owed = dst.amount_owed + src.amount_owed,
         amount_owed_original_currency = CASE
           WHEN dst.amount_owed_original_currency IS NOT NULL OR src.amount_owed_original_currency IS NOT NULL
           THEN COALESCE(dst.amount_owed_original_currency, 0) + COALESCE(src.amount_owed_original_currency, 0)
           ELSE NULL
         END,
         original_amount = CASE
           WHEN dst.original_amount IS NOT NULL OR src.original_amount IS NOT NULL
           THEN COALESCE(dst.original_amount, 0) + COALESCE(src.original_amount, 0)
           ELSE NULL
         END,
         status = CASE WHEN dst.status = 'open' OR src.status = 'open' THEN 'open' ELSE 'settled' END
  FROM   public.expense_splits src
  WHERE  dst.user_id    = p_destination
  AND    src.user_id    = p_source
  AND    dst.expense_id = src.expense_id;

  DELETE FROM public.expense_splits
  WHERE  user_id    = p_source
  AND    expense_id IN (
    SELECT expense_id FROM public.expense_splits WHERE user_id = p_destination
  );

  UPDATE public.expense_splits
  SET    user_id    = CASE WHEN user_id    = p_source THEN p_destination ELSE user_id    END,
         covered_by = CASE WHEN covered_by = p_source THEN p_destination ELSE covered_by END
  WHERE  user_id = p_source OR covered_by = p_source;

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

  DELETE FROM public.activity_documents
  WHERE  user_id     = p_source
  AND    activity_id IN (
    SELECT activity_id FROM public.activity_documents WHERE user_id = p_destination
  );

  UPDATE public.activity_documents
  SET    user_id     = CASE WHEN user_id     = p_source THEN p_destination ELSE user_id     END,
         uploaded_by = CASE WHEN uploaded_by = p_source THEN p_destination ELSE uploaded_by END
  WHERE  user_id = p_source OR uploaded_by = p_source;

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

  DELETE FROM public.prework_preferences pp
  WHERE  pp.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.prework_preferences d WHERE d.user_id = p_destination AND d.topic_id = pp.topic_id);
  UPDATE public.prework_preferences SET user_id = p_destination WHERE user_id = p_source;

  UPDATE public.document_access_requests SET requested_by = p_destination WHERE requested_by = p_source;

  DELETE FROM public.document_access_grants g
  WHERE  g.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.document_access_grants d WHERE d.user_id = p_destination AND d.request_id = g.request_id);
  UPDATE public.document_access_grants SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.notification_preferences np
  WHERE  np.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.notification_preferences d WHERE d.user_id = p_destination AND d.trip_id = np.trip_id);
  UPDATE public.notification_preferences SET user_id = p_destination WHERE user_id = p_source;

  -- Preserve latest seen watermark per (trip_id, tab_key).
  UPDATE public.trip_tab_reads dst
  SET    last_seen_at = GREATEST(dst.last_seen_at, src.last_seen_at)
  FROM   public.trip_tab_reads src
  WHERE  dst.user_id = p_destination
  AND    src.user_id = p_source
  AND    dst.trip_id = src.trip_id
  AND    dst.tab_key = src.tab_key;

  DELETE FROM public.trip_tab_reads src
  WHERE  src.user_id = p_source
  AND    EXISTS (
    SELECT 1 FROM public.trip_tab_reads dst
    WHERE  dst.user_id = p_destination AND dst.trip_id = src.trip_id AND dst.tab_key = src.tab_key
  );
  UPDATE public.trip_tab_reads SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.user_push_tokens upt
  WHERE  upt.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.user_push_tokens d WHERE d.user_id = p_destination AND d.push_token = upt.push_token);
  UPDATE public.user_push_tokens SET user_id = p_destination WHERE user_id = p_source;

  DELETE FROM public.web_push_subscriptions wps
  WHERE  wps.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.web_push_subscriptions d WHERE d.user_id = p_destination AND d.endpoint = wps.endpoint);
  UPDATE public.web_push_subscriptions SET user_id = p_destination WHERE user_id = p_source;

  -- Preserve Apple refresh token for Guideline 5.1.1(v) revocation on later account deletion.
  IF NOT EXISTS (SELECT 1 FROM public.user_apple_tokens WHERE user_id = p_destination) THEN
    UPDATE public.user_apple_tokens SET user_id = p_destination WHERE user_id = p_source;
  END IF;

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

  DELETE FROM public.user_travel_documents td
  WHERE  td.user_id = p_source
  AND    EXISTS (SELECT 1 FROM public.user_travel_documents d WHERE d.user_id = p_destination AND d.document_type = td.document_type);
  UPDATE public.user_travel_documents SET user_id = p_destination WHERE user_id = p_source;

  UPDATE public.shared_packing_items
  SET    created_by = CASE WHEN created_by = p_source THEN p_destination ELSE created_by END,
         claimed_by = CASE WHEN claimed_by = p_source THEN p_destination ELSE claimed_by END
  WHERE  created_by = p_source OR claimed_by = p_source;

  UPDATE public.lost_found_cases
  SET    created_by  = CASE WHEN created_by  = p_source THEN p_destination ELSE created_by  END,
         target_user = CASE WHEN target_user = p_source THEN p_destination ELSE target_user END
  WHERE  created_by = p_source OR target_user = p_source;

  -- Migrate roadmap requests & upvotes (deduping overlapping feature upvotes and adjusting count).
  UPDATE public.roadmap_feature_requests
  SET    submitted_by_user_id = p_destination
  WHERE  submitted_by_user_id = p_source;

  WITH dup AS (
    DELETE FROM public.roadmap_feature_upvotes src
    WHERE  src.voter_key = 'u:' || p_source::text
    AND    EXISTS (
      SELECT 1 FROM public.roadmap_feature_upvotes dst
      WHERE  dst.voter_key = 'u:' || p_destination::text
      AND    dst.feature_id = src.feature_id
    )
    RETURNING src.feature_id
  ), counts AS (
    SELECT feature_id, count(*)::INT AS c FROM dup GROUP BY feature_id
  )
  UPDATE public.roadmap_features f
  SET    upvote_count = GREATEST(0, f.upvote_count - counts.c)
  FROM   counts
  WHERE  f.id = counts.feature_id;

  UPDATE public.roadmap_feature_upvotes
  SET    voter_key = 'u:' || p_destination::text
  WHERE  voter_key = 'u:' || p_source::text;

  DELETE FROM public.trip_members WHERE user_id = p_source;

  -- Resync denormalized member_count since replica mode suppressed trg_maintain_trip_member_count.
  IF array_length(v_affected_trips, 1) IS NOT NULL THEN
    UPDATE public.trips t
    SET    member_count = (
      SELECT count(*)::INT FROM public.trip_members tm WHERE tm.trip_id = t.id
    )
    WHERE  t.id = ANY(v_affected_trips);
  END IF;

  SET LOCAL session_replication_role = 'origin';
END;
$$;

REVOKE ALL ON FUNCTION public.merge_account_data(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_account_data(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_own_account()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller         UUID := auth.uid();
  v_sentinel       UUID := '00000000-0000-0000-0000-000000000000';
  v_trip_id        UUID;
  v_affected_trips UUID[];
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

  SELECT COALESCE(array_agg(DISTINCT trip_id), '{}')
    INTO v_affected_trips
    FROM public.trip_members
   WHERE user_id = v_caller;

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

      UPDATE public.invite_tokens
      SET    revoked_at = COALESCE(revoked_at, now())
      WHERE  trip_id = v_trip_id
      AND    revoked_at IS NULL;
    END IF;
  END LOOP;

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

  UPDATE public.trips                     SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.activities                SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.accommodations            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.shopping_lists            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.shopping_items            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.recipes                   SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_flights          SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_vehicles         SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_rentals          SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.transfer_public_transport SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.trip_notes                SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.activity_notes            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.accommodation_notes       SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.prework_topics            SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.invite_tokens             SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.trip_messages             SET created_by = v_sentinel WHERE created_by = v_caller;
  UPDATE public.expense_documents         SET uploaded_by = v_sentinel WHERE uploaded_by = v_caller;

  UPDATE public.expenses
  SET    created_by = CASE WHEN created_by = v_caller THEN v_sentinel ELSE created_by END,
         paid_by    = CASE WHEN paid_by    = v_caller THEN v_sentinel ELSE paid_by    END,
         updated_by = CASE WHEN updated_by = v_caller THEN NULL       ELSE updated_by END
  WHERE  created_by = v_caller OR paid_by = v_caller OR updated_by = v_caller;

  UPDATE public.settlement_receipts SET settled_by = v_sentinel WHERE settled_by = v_caller;

  -- Preserve money conservation when 2+ former members share an expense and collide on v_sentinel.
  UPDATE public.expense_splits dst
  SET    amount_owed = dst.amount_owed + src.amount_owed,
         amount_owed_original_currency = CASE
           WHEN dst.amount_owed_original_currency IS NOT NULL OR src.amount_owed_original_currency IS NOT NULL
           THEN COALESCE(dst.amount_owed_original_currency, 0) + COALESCE(src.amount_owed_original_currency, 0)
           ELSE NULL
         END,
         original_amount = CASE
           WHEN dst.original_amount IS NOT NULL OR src.original_amount IS NOT NULL
           THEN COALESCE(dst.original_amount, 0) + COALESCE(src.original_amount, 0)
           ELSE NULL
         END,
         status = CASE WHEN dst.status = 'open' OR src.status = 'open' THEN 'open' ELSE 'settled' END
  FROM   public.expense_splits src
  WHERE  dst.user_id    = v_sentinel
  AND    src.user_id    = v_caller
  AND    dst.expense_id = src.expense_id;

  DELETE FROM public.expense_splits
  WHERE  user_id    = v_caller
  AND    expense_id IN (
    SELECT expense_id FROM public.expense_splits WHERE user_id = v_sentinel
  );

  UPDATE public.expense_splits
  SET    user_id    = CASE WHEN user_id    = v_caller THEN v_sentinel ELSE user_id    END,
         covered_by = CASE WHEN covered_by = v_caller THEN NULL       ELSE covered_by END
  WHERE  user_id = v_caller OR covered_by = v_caller;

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

  IF array_length(v_affected_trips, 1) IS NOT NULL THEN
    UPDATE public.trips t
    SET    member_count = (
      SELECT count(*)::INT FROM public.trip_members tm WHERE tm.trip_id = t.id
    )
    WHERE  t.id = ANY(v_affected_trips);
  END IF;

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
$function$;

-- Backfill existing drifted trips.member_count rows caused by past replica-mode deletes/merges.
UPDATE public.trips t
SET    member_count = sub.real_count
FROM   (
  SELECT t2.id, COUNT(tm.id)::INT AS real_count
  FROM   public.trips t2
  LEFT JOIN public.trip_members tm ON tm.trip_id = t2.id
  GROUP BY t2.id
) sub
WHERE  t.id = sub.id
AND    t.member_count <> sub.real_count;

--------------------------------------------------------------------------------
-- 4. Voting concurrency, organizer guards, deadline updated_at fix, mystery privacy,
--    cost RPC currency fix, drop unused auto_finalize_flight_voting()
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_finalize_activity_voting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id           UUID;
  v_voting_open       BOOLEAN;
  v_auto_close        BOOLEAN;
  v_blind_voting      BOOLEAN;
  v_votes_revealed_at TIMESTAMPTZ;
  v_member_count      INT;
  v_vote_count        INT;
  v_blocker_count     INT;
BEGIN
  SELECT a.trip_id, a.voting_open, a.auto_close, a.blind_voting, a.votes_revealed_at
    INTO v_trip_id, v_voting_open, v_auto_close, v_blind_voting, v_votes_revealed_at
    FROM public.activities a
   WHERE a.id = NEW.activity_id
   FOR UPDATE;

  IF NOT v_voting_open THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.activity_id;
  SELECT COUNT(*) INTO v_blocker_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.activity_id AND v.vote = 'group_blocker';

  IF v_blind_voting AND v_votes_revealed_at IS NULL AND v_member_count > 0 AND v_vote_count >= v_member_count THEN
    IF v_auto_close AND v_blocker_count = 0 THEN
      UPDATE public.activities SET voting_open = FALSE, votes_revealed_at = NOW() WHERE id = NEW.activity_id;
    ELSE
      UPDATE public.activities SET votes_revealed_at = NOW() WHERE id = NEW.activity_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT v_auto_close OR v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.activities
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = NEW.activity_id;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_finalize_accommodation_voting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id           UUID;
  v_voting_open       BOOLEAN;
  v_auto_close        BOOLEAN;
  v_blind_voting      BOOLEAN;
  v_votes_revealed_at TIMESTAMPTZ;
  v_member_count      INT;
  v_vote_count        INT;
  v_blocker_count     INT;
BEGIN
  SELECT a.trip_id, a.voting_open, a.auto_close, a.blind_voting, a.votes_revealed_at
    INTO v_trip_id, v_voting_open, v_auto_close, v_blind_voting, v_votes_revealed_at
    FROM public.accommodations a
   WHERE a.id = NEW.accommodation_id
   FOR UPDATE;

  IF NOT v_voting_open THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = NEW.accommodation_id;
  SELECT COUNT(*) INTO v_blocker_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = NEW.accommodation_id AND v.vote = 'group_blocker';

  IF v_blind_voting AND v_votes_revealed_at IS NULL AND v_member_count > 0 AND v_vote_count >= v_member_count THEN
    IF v_auto_close AND v_blocker_count = 0 THEN
      UPDATE public.accommodations SET voting_open = FALSE, votes_revealed_at = NOW() WHERE id = NEW.accommodation_id;
    ELSE
      UPDATE public.accommodations SET votes_revealed_at = NOW() WHERE id = NEW.accommodation_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT v_auto_close OR v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.accommodations
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = NEW.accommodation_id;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_finalize_transfer_flight_voting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id       UUID;
  v_voting_open   BOOLEAN;
  v_auto_close    BOOLEAN;
  v_member_count  INT;
  v_vote_count    INT;
  v_blocker_count INT;
BEGIN
  SELECT f.trip_id, f.voting_open, f.auto_close
    INTO v_trip_id, v_voting_open, v_auto_close
    FROM public.transfer_flights f
   WHERE f.id = NEW.flight_id
   FOR UPDATE;

  IF NOT v_voting_open OR NOT v_auto_close THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.transfer_flight_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.flight_id = NEW.flight_id AND v.vote = 'group_blocker';

  IF v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.transfer_flight_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.flight_id = NEW.flight_id;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.transfer_flights SET voting_open = FALSE WHERE id = NEW.flight_id;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_finalize_activity_voting_on_blocker_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id       UUID;
  v_voting_open   BOOLEAN;
  v_auto_close    BOOLEAN;
  v_blocker_count INT;
  v_member_count  INT;
  v_vote_count    INT;
BEGIN
  IF OLD.vote <> 'group_blocker' THEN
    RETURN OLD;
  END IF;

  SELECT a.trip_id, a.voting_open, a.auto_close
    INTO v_trip_id, v_voting_open, v_auto_close
    FROM public.activities a
   WHERE a.id = OLD.activity_id
   FOR UPDATE;

  IF NOT v_voting_open OR NOT v_auto_close THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = OLD.activity_id AND v.vote = 'group_blocker';

  IF v_blocker_count > 0 THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = OLD.activity_id;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.activities
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = OLD.activity_id;
  END IF;

  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_finalize_accommodation_voting_on_blocker_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id       UUID;
  v_voting_open   BOOLEAN;
  v_auto_close    BOOLEAN;
  v_blocker_count INT;
  v_member_count  INT;
  v_vote_count    INT;
BEGIN
  IF OLD.vote <> 'group_blocker' THEN
    RETURN OLD;
  END IF;

  SELECT a.trip_id, a.voting_open, a.auto_close
    INTO v_trip_id, v_voting_open, v_auto_close
    FROM public.accommodations a
   WHERE a.id = OLD.accommodation_id
   FOR UPDATE;

  IF NOT v_voting_open OR NOT v_auto_close THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = OLD.accommodation_id AND v.vote = 'group_blocker';

  IF v_blocker_count > 0 THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.accommodation_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.accommodation_id = OLD.accommodation_id;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.accommodations
       SET voting_open = FALSE,
           votes_revealed_at = COALESCE(votes_revealed_at, NOW())
     WHERE id = OLD.accommodation_id;
  END IF;

  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_finalize_flight_voting_on_blocker_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_id       UUID;
  v_voting_open   BOOLEAN;
  v_auto_close    BOOLEAN;
  v_blocker_count INT;
  v_member_count  INT;
  v_vote_count    INT;
BEGIN
  IF OLD.vote <> 'group_blocker' THEN
    RETURN OLD;
  END IF;

  SELECT f.trip_id, f.voting_open, f.auto_close
    INTO v_trip_id, v_voting_open, v_auto_close
    FROM public.transfer_flights f
   WHERE f.id = OLD.flight_id
   FOR UPDATE;

  IF NOT v_voting_open OR NOT v_auto_close THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.transfer_flight_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.flight_id = OLD.flight_id AND v.vote = 'group_blocker';

  IF v_blocker_count > 0 THEN
    RETURN OLD;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = v_trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.transfer_flight_votes v
    JOIN public.trip_members tm ON tm.trip_id = v_trip_id AND tm.user_id = v.user_id
   WHERE v.flight_id = OLD.flight_id;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    UPDATE public.transfer_flights SET voting_open = FALSE WHERE id = OLD.flight_id;
  END IF;

  RETURN OLD;
END;
$function$;

DROP FUNCTION IF EXISTS public.auto_finalize_flight_voting();

CREATE OR REPLACE FUNCTION public.retroactive_auto_close_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_member_count  INT;
  v_vote_count    INT;
  v_blocker_count INT;
BEGIN
  IF NOT (OLD.auto_close = FALSE AND NEW.auto_close = TRUE AND NEW.voting_open = TRUE) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_blocker_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = NEW.trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.id AND v.vote = 'group_blocker';

  IF v_blocker_count > 0 THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_member_count FROM public.trip_members WHERE trip_id = NEW.trip_id;
  SELECT COUNT(*) INTO v_vote_count
    FROM public.activity_votes v
    JOIN public.trip_members tm ON tm.trip_id = NEW.trip_id AND tm.user_id = v.user_id
   WHERE v.activity_id = NEW.id;

  IF v_member_count > 0 AND v_vote_count >= v_member_count THEN
    NEW.voting_open := FALSE;
    NEW.votes_revealed_at := COALESCE(NEW.votes_revealed_at, NOW());
  END IF;

  RETURN NEW;
END;
$function$;

-- Organizer-only check on voting settings in create_activity (same 21-param signature).
CREATE OR REPLACE FUNCTION public.create_activity(p_trip_id uuid, p_title text, p_description text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_cost_estimate numeric DEFAULT NULL::numeric, p_activity_date date DEFAULT NULL::date, p_start_time time without time zone DEFAULT NULL::time without time zone, p_end_time time without time zone DEFAULT NULL::time without time zone, p_external_url text DEFAULT NULL::text, p_maps_url text DEFAULT NULL::text, p_reservation_required boolean DEFAULT false, p_auto_close boolean DEFAULT false, p_documents_enabled boolean DEFAULT false, p_currency text DEFAULT NULL::text, p_link_preview jsonb DEFAULT NULL::jsonb, p_blind_voting boolean DEFAULT false, p_is_mystery boolean DEFAULT false, p_mystery_hint text DEFAULT NULL::text, p_mystery_reveal_date date DEFAULT NULL::date, p_mystery_reveal_time time without time zone DEFAULT NULL::time without time zone, p_voting_closes_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller       UUID := auth.uid();
  v_id           UUID;
  v_currency     TEXT;
  v_mystery      BOOLEAN := COALESCE(p_is_mystery, FALSE);
  v_is_organizer BOOLEAN;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT private.is_trip_member(p_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Not a trip member';
  END IF;

  v_is_organizer := private.is_trip_organizer(p_trip_id, v_caller);

  IF NOT v_mystery AND NOT v_is_organizer AND (
    COALESCE(p_auto_close, FALSE)
    OR COALESCE(p_blind_voting, FALSE)
    OR p_voting_closes_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Only organizers can configure voting settings';
  END IF;

  v_currency := COALESCE(p_currency, (SELECT base_currency FROM public.trips WHERE id = p_trip_id));

  INSERT INTO public.activities (
    trip_id, title, description, category, cost_estimate,
    activity_date, start_time, end_time, external_url, maps_url,
    reservation_required, auto_close, documents_enabled, currency,
    link_preview, voting_open, blind_voting, voting_closes_at,
    is_mystery, mystery_hint, mystery_reveal_date, mystery_reveal_time,
    created_by
  )
  VALUES (
    p_trip_id, p_title, p_description, p_category, p_cost_estimate,
    p_activity_date, p_start_time, p_end_time, p_external_url, p_maps_url,
    p_reservation_required,
    CASE WHEN v_mystery THEN FALSE ELSE COALESCE(p_auto_close, FALSE) END,
    p_documents_enabled,
    v_currency,
    p_link_preview,
    CASE WHEN v_mystery THEN FALSE ELSE TRUE END,
    CASE WHEN v_mystery THEN FALSE ELSE COALESCE(p_blind_voting, FALSE) END,
    CASE WHEN v_mystery THEN NULL ELSE p_voting_closes_at END,
    v_mystery,
    CASE WHEN v_mystery THEN p_mystery_hint ELSE NULL END,
    CASE WHEN v_mystery THEN p_mystery_reveal_date ELSE NULL END,
    CASE WHEN v_mystery THEN p_mystery_reveal_time ELSE NULL END,
    v_caller
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- BEFORE INSERT permission triggers preventing non-organizers from cheating organizer-only
-- voting/status columns via direct PostgREST inserts. Service-role (auth.uid() IS NULL) bypassed.
CREATE OR REPLACE FUNCTION public.check_activity_insert_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
    IF NEW.is_mystery THEN
      NEW.voting_open := FALSE;
      NEW.auto_close := FALSE;
      NEW.blind_voting := FALSE;
      NEW.voting_closes_at := NULL;
      NEW.mystery_revealed_at := NULL;
    ELSIF NOT NEW.voting_open
       OR NEW.auto_close
       OR NEW.blind_voting
       OR NEW.voting_closes_at IS NOT NULL
       OR NEW.votes_revealed_at IS NOT NULL
       OR NEW.status <> 'planned'
    THEN
      RAISE EXCEPTION 'Only organizers can set voting or status flags';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.check_activity_insert_permissions() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_activity_insert_check ON public.activities;
CREATE TRIGGER on_activity_insert_check
  BEFORE INSERT ON public.activities
  FOR EACH ROW EXECUTE FUNCTION public.check_activity_insert_permissions();

CREATE OR REPLACE FUNCTION public.check_accommodation_insert_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
    IF NOT NEW.voting_open
       OR NEW.auto_close
       OR NEW.blind_voting
       OR NEW.voting_closes_at IS NOT NULL
       OR NEW.votes_revealed_at IS NOT NULL
       OR NEW.status <> 'suggested'
    THEN
      RAISE EXCEPTION 'Only organizers can set voting or status flags';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.check_accommodation_insert_permissions() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_accommodation_insert_check ON public.accommodations;
CREATE TRIGGER on_accommodation_insert_check
  BEFORE INSERT ON public.accommodations
  FOR EACH ROW EXECUTE FUNCTION public.check_accommodation_insert_permissions();

CREATE OR REPLACE FUNCTION public.check_transfer_flight_insert_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NOT private.is_trip_organizer(NEW.trip_id, auth.uid()) THEN
    IF NOT NEW.voting_open
       OR NEW.auto_close
       OR NEW.voting_closes_at IS NOT NULL
       OR NEW.status <> 'suggested'
    THEN
      RAISE EXCEPTION 'Only organizers can set voting or status flags';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.check_transfer_flight_insert_permissions() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS on_transfer_flight_insert_check ON public.transfer_flights;
CREATE TRIGGER on_transfer_flight_insert_check
  BEFORE INSERT ON public.transfer_flights
  FOR EACH ROW EXECUTE FUNCTION public.check_transfer_flight_insert_permissions();

-- Prevent voting_deadline_reminded_at cron updates from bumping updated_at (false unread dots).
CREATE OR REPLACE FUNCTION public.set_updated_at_skip_reminder()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF (to_jsonb(NEW) - 'voting_deadline_reminded_at' - 'updated_at')
     IS NOT DISTINCT FROM
     (to_jsonb(OLD) - 'voting_deadline_reminded_at' - 'updated_at')
  THEN
    RETURN NEW;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS activities_updated_at ON public.activities;
CREATE TRIGGER activities_updated_at
  BEFORE UPDATE ON public.activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_skip_reminder();

DROP TRIGGER IF EXISTS accommodations_updated_at ON public.accommodations;
CREATE TRIGGER accommodations_updated_at
  BEFORE UPDATE ON public.accommodations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_skip_reminder();

DROP TRIGGER IF EXISTS transfer_flights_updated_at ON public.transfer_flights;
CREATE TRIGGER transfer_flights_updated_at
  BEFORE UPDATE ON public.transfer_flights
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_skip_reminder();

-- Add FOR UPDATE SKIP LOCKED to voting deadline reminder cron scan.
CREATE OR REPLACE FUNCTION private.create_voting_deadline_reminders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_ids      UUID[];
  v_inserted INT := 0;
  v_total    INT := 0;
BEGIN
  PERFORM set_config('app.voting_deadline_cron', 'true', true);
  PERFORM set_config('app.batch_push_pending', 'true', true);

  SELECT COALESCE(array_agg(id), '{}') INTO v_ids
  FROM (
    SELECT a.id
      FROM public.activities a
      JOIN public.trips t ON t.id = a.trip_id
     WHERE t.deleted_at IS NULL
       AND t.is_example = FALSE
       AND a.deleted_at IS NULL
       AND a.is_mystery = FALSE
       AND a.voting_open = TRUE
       AND a.voting_closes_at IS NOT NULL
       AND a.voting_deadline_reminded_at IS NULL
       AND a.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
       AND a.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes'
     FOR UPDATE OF a SKIP LOCKED
  ) locked;

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      a.trip_id, tm.user_id, 'reminder', 'Voting closes soon',
      'Voting for "' || a.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_activity', a.id, a.title, t.title, NULL
    FROM public.activities a
    JOIN public.trips t ON t.id = a.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    LEFT JOIN public.notification_preferences np ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE a.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.activity_votes v WHERE v.activity_id = a.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;
    UPDATE public.activities SET voting_deadline_reminded_at = NOW() WHERE id = ANY(v_ids);
  END IF;

  SELECT COALESCE(array_agg(id), '{}') INTO v_ids
  FROM (
    SELECT a.id
      FROM public.accommodations a
      JOIN public.trips t ON t.id = a.trip_id
     WHERE t.deleted_at IS NULL
       AND t.is_example = FALSE
       AND a.deleted_at IS NULL
       AND a.voting_open = TRUE
       AND a.voting_closes_at IS NOT NULL
       AND a.voting_deadline_reminded_at IS NULL
       AND a.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
       AND a.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes'
     FOR UPDATE OF a SKIP LOCKED
  ) locked;

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      a.trip_id, tm.user_id, 'reminder', 'Voting closes soon',
      'Voting for "' || a.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_accommodation', a.id, a.title, t.title, NULL
    FROM public.accommodations a
    JOIN public.trips t ON t.id = a.trip_id
    JOIN public.trip_members tm ON tm.trip_id = t.id
    LEFT JOIN public.notification_preferences np ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE a.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.accommodation_votes v WHERE v.accommodation_id = a.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;
    UPDATE public.accommodations SET voting_deadline_reminded_at = NOW() WHERE id = ANY(v_ids);
  END IF;

  SELECT COALESCE(array_agg(id), '{}') INTO v_ids
  FROM (
    SELECT f.id
      FROM public.transfer_flights f
      JOIN public.trips t ON t.id = f.trip_id
     WHERE t.deleted_at IS NULL
       AND t.is_example = FALSE
       AND f.deleted_at IS NULL
       AND f.voting_open = TRUE
       AND f.voting_closes_at IS NOT NULL
       AND f.voting_deadline_reminded_at IS NULL
       AND f.voting_closes_at > NOW() + INTERVAL '2 hours 30 minutes'
       AND f.voting_closes_at <= NOW() + INTERVAL '3 hours 5 minutes'
     FOR UPDATE OF f SKIP LOCKED
  ) locked;

  IF array_length(v_ids, 1) IS NOT NULL THEN
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body,
      related_type, related_id,
      context_entity, context_trip, context_creator
    )
    SELECT
      f.trip_id, tm.user_id, 'reminder', 'Voting closes soon',
      'Voting for "' || f.title || '" in "' || t.title || '" closes in 3 hours. Cast your vote!',
      'voting_deadline_flight', f.id, f.title, t.title, NULL
    FROM public.transfer_flights f
    JOIN public.trips t ON t.id = f.trip_id
    JOIN public.trip_members tm ON tm.trip_id = f.trip_id
    LEFT JOIN public.notification_preferences np ON np.trip_id = t.id AND np.user_id = tm.user_id
    WHERE f.id = ANY(v_ids)
      AND COALESCE(np.reminder, TRUE)
      AND NOT EXISTS (
        SELECT 1 FROM public.transfer_flight_votes v WHERE v.flight_id = f.id AND v.user_id = tm.user_id
      );

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    v_total := v_total + v_inserted;
    UPDATE public.transfer_flights SET voting_deadline_reminded_at = NOW() WHERE id = ANY(v_ids);
  END IF;

  PERFORM set_config('app.batch_push_pending', 'false', true);
  PERFORM set_config('app.voting_deadline_cron', 'false', true);

  RETURN v_total;
END;
$function$;

-- Redact mystery activity creator identity in notifications & skip private note notifications.
CREATE OR REPLACE FUNCTION private.localize_mystery_visibility()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  a         public.activities;
  v_visible BOOLEAN;
  label     TEXT;
BEGIN
  SELECT * INTO a FROM public.activities WHERE id = NEW.related_id AND is_mystery;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_visible := private.activity_details_visible(a, NEW.user_id);
  label := CASE WHEN v_visible THEN a.title ELSE 'Mystery Surprise' END;
  NEW.context_entity := label;
  IF NOT v_visible THEN
    NEW.context_creator := NULL;
  END IF;
  NEW.body := CASE NEW.type
    WHEN 'new_activity' THEN coalesce(NEW.context_creator, 'Someone') || ' added "' || label || '" to "' || NEW.context_trip || '".'
    WHEN 'activity_note' THEN coalesce(NEW.context_creator, 'Someone') || ' added a note to "' || label || '" in "' || NEW.context_trip || '".'
    WHEN 'schedule_change' THEN '"' || label || '" in "' || NEW.context_trip || '" has been rescheduled.'
    ELSE NULL END;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.notify_new_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_trip_title    TEXT;
  v_trip_tz       TEXT;
  v_creator_name  TEXT;
  v_creator_tz    TEXT;
  v_hidden        BOOLEAN;
  v_display_title TEXT;
  v_ctx_creator   TEXT;
BEGIN
  SELECT title, timezone INTO v_trip_title, v_trip_tz FROM public.trips WHERE id = NEW.trip_id;
  SELECT name, timezone INTO v_creator_name, v_creator_tz FROM public.users WHERE id = NEW.created_by;

  v_hidden := private.is_activity_mystery_hidden(
    NEW.is_mystery,
    NEW.mystery_revealed_at,
    NEW.mystery_reveal_date,
    NEW.mystery_reveal_time,
    NEW.activity_date,
    NEW.start_time,
    COALESCE(v_creator_tz, v_trip_tz, 'Europe/Berlin')
  );

  v_display_title := CASE WHEN v_hidden THEN 'Mystery Surprise' ELSE NEW.title END;
  v_ctx_creator   := CASE WHEN v_hidden THEN NULL ELSE v_creator_name END;

  PERFORM private.create_trip_notification(
    NEW.trip_id,
    NEW.created_by,
    'new_activity',
    'New activity added',
    COALESCE(v_ctx_creator, 'Someone') || ' added "' || v_display_title
      || '" to "' || COALESCE(v_trip_title, 'your trip') || '".',
    'activity',
    NEW.id,
    v_display_title,
    v_trip_title,
    v_ctx_creator
  );
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.notify_activity_note_added()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_activity_title TEXT;
  v_trip_title     TEXT;
  v_trip_tz        TEXT;
  v_creator_name   TEXT;
  v_owner_tz       TEXT;
  v_is_mystery     BOOLEAN;
  v_revealed_at    TIMESTAMPTZ;
  v_reveal_date    DATE;
  v_reveal_time    TIME;
  v_activity_date  DATE;
  v_start_time     TIME;
  v_hidden         BOOLEAN;
BEGIN
  SELECT a.title, a.is_mystery, a.mystery_revealed_at, a.mystery_reveal_date,
         a.mystery_reveal_time, a.activity_date, a.start_time,
         t.title, t.timezone, owner_u.timezone
    INTO v_activity_title, v_is_mystery, v_revealed_at, v_reveal_date,
         v_reveal_time, v_activity_date, v_start_time,
         v_trip_title, v_trip_tz, v_owner_tz
    FROM public.activities a
    JOIN public.trips t ON t.id = a.trip_id
    LEFT JOIN public.users owner_u ON owner_u.id = a.created_by
   WHERE a.id = NEW.activity_id;

  v_hidden := private.is_activity_mystery_hidden(
    v_is_mystery,
    v_revealed_at,
    v_reveal_date,
    v_reveal_time,
    v_activity_date,
    v_start_time,
    COALESCE(v_owner_tz, v_trip_tz, 'Europe/Berlin')
  );

  -- Private notes on unrevealed mystery activities are hidden from non-creators; do not notify them.
  IF v_hidden THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_creator_name FROM public.users WHERE id = NEW.created_by;

  PERFORM private.create_trip_notification(
    NEW.trip_id,
    NEW.created_by,
    'activity_note',
    'Note added',
    COALESCE(v_creator_name, 'Someone')
      || ' added a note to "'
      || COALESCE(v_activity_title, 'an activity')
      || '" in "'
      || COALESCE(v_trip_title, 'your trip')
      || '".',
    'activity',
    NEW.activity_id,
    v_activity_title,
    v_trip_title,
    v_creator_name
  );

  RETURN NEW;
END;
$function$;

-- Fix activity currency in cost analysis RPCs (was emitting base_currency instead of act.currency).
CREATE OR REPLACE FUNCTION public.get_trip_cost_summary(p_trip_id uuid)
 RETURNS TABLE(source text, currency text, amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  SELECT 'activity'::TEXT, act.currency, ROUND(SUM(act.cost_estimate), 2)::NUMERIC
    FROM public.activities act
   WHERE act.trip_id = p_trip_id
     AND act.deleted_at IS NULL
     AND act.status IN ('reserved', 'completed')
     AND act.cost_estimate IS NOT NULL
     AND private.activity_details_visible(act, auth.uid())
   GROUP BY act.currency

  UNION ALL
  SELECT 'expense_' || e.related_type, v_base_currency, ROUND(SUM(e.converted_amount), 2)::NUMERIC
    FROM public.expenses e
   WHERE e.trip_id = p_trip_id
     AND e.archived_at IS NULL
   GROUP BY e.related_type;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_trip_cost_shares()
 RETURNS TABLE(trip_id uuid, trip_title text, start_date date, member_count integer, source text, currency text, amount numeric, is_mine boolean, related_type text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
         'activity'::TEXT, act.currency, ROUND(SUM(act.cost_estimate), 2)::NUMERIC, NULL::BOOLEAN, NULL::TEXT
    FROM public.activities act
    JOIN my_trips mt ON mt.trip_id = act.trip_id
   WHERE act.deleted_at IS NULL
     AND act.status IN ('reserved', 'completed')
     AND act.cost_estimate IS NOT NULL
     AND private.activity_details_visible(act, auth.uid())
   GROUP BY mt.trip_id, mt.trip_title, mt.start_date, mt.member_count, act.currency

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
$function$;

--------------------------------------------------------------------------------
-- 5. Packing RPCs, invite redemption, notifications & push dispatch locking
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_shared_packing_item(p_item_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller      UUID := auth.uid();
  v_trip_id     UUID;
  v_title       TEXT;
  v_item_type   TEXT;
  v_claimed     UUID;
  v_category    TEXT;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, title, item_type, claimed_by
  INTO v_trip_id, v_title, v_item_type, v_claimed
  FROM public.shared_packing_items
  WHERE id = p_item_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared packing item not found';
  END IF;

  IF v_item_type != 'who_has' THEN
    RAISE EXCEPTION 'Only who_has items can be claimed';
  END IF;

  IF v_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'Item already claimed';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  SELECT name INTO v_category
  FROM public.packing_categories
  WHERE is_default = TRUE AND name = 'Shared'
  LIMIT 1;

  IF v_category IS NULL THEN
    v_category := 'Shared';
  END IF;

  PERFORM set_config('app.rpc_bypass', 'true', true);

  UPDATE public.shared_packing_items
  SET claimed_by = v_caller, is_resolved = TRUE
  WHERE id = p_item_id AND claimed_by IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item already claimed';
  END IF;

  -- Restore soft-deleted personal copy if re-claiming a previously deleted item.
  INSERT INTO public.packing_items (trip_id, user_id, category, title, source_shared_item_id)
  VALUES (v_trip_id, v_caller, v_category, v_title, p_item_id)
  ON CONFLICT (trip_id, user_id, source_shared_item_id) WHERE source_shared_item_id IS NOT NULL
  DO UPDATE SET deleted_at = NULL, is_packed = FALSE, title = EXCLUDED.title;

  PERFORM set_config('app.rpc_bypass', 'false', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.unclaim_shared_packing_item(p_item_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller     UUID := auth.uid();
  v_trip_id    UUID;
  v_item_type  TEXT;
  v_created_by UUID;
  v_claimed_by UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT trip_id, item_type, created_by, claimed_by
  INTO v_trip_id, v_item_type, v_created_by, v_claimed_by
  FROM public.shared_packing_items
  WHERE id = p_item_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared packing item not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_item_type = 'everyone' THEN
    RAISE EXCEPTION 'Everyone items cannot be unclaimed';
  END IF;

  PERFORM set_config('app.rpc_bypass', 'true', true);

  IF v_item_type = 'i_got_it' THEN
    IF v_caller != v_created_by THEN
      RAISE EXCEPTION 'Only the creator can revert an i_got_it item';
    END IF;
    UPDATE public.shared_packing_items SET is_resolved = FALSE WHERE id = p_item_id;
  ELSIF v_item_type = 'who_has' THEN
    IF v_caller != v_claimed_by AND v_caller != v_created_by THEN
      RAISE EXCEPTION 'Only the claimer or creator can unclaim a who_has item';
    END IF;
    UPDATE public.shared_packing_items SET claimed_by = NULL, is_resolved = FALSE WHERE id = p_item_id;
  END IF;

  PERFORM set_config('app.rpc_bypass', 'false', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.soft_delete_shared_packing_item(p_item_id uuid)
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
  FROM public.shared_packing_items
  WHERE id = p_item_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared packing item not found';
  END IF;

  IF NOT private.is_trip_member(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF v_created_by != v_caller AND NOT private.is_trip_organizer(v_trip_id, v_caller) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  PERFORM set_config('app.rpc_bypass', 'true', true);
  UPDATE public.shared_packing_items SET deleted_at = NOW() WHERE id = p_item_id;
  PERFORM set_config('app.rpc_bypass', 'false', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_invite_token(token_value text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_token    RECORD;
  v_user_id  UUID;
  v_is_guest BOOLEAN;
  v_role     TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_token
  FROM public.invite_tokens
  WHERE token = token_value
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invite link';
  END IF;

  IF v_token.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'This invite link has been revoked';
  END IF;

  IF v_token.expires_at < NOW() THEN
    RAISE EXCEPTION 'This invite link has expired';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trips t WHERE t.id = v_token.trip_id AND t.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Invalid invite link';
  END IF;

  IF v_token.max_uses IS NOT NULL AND v_token.use_count >= v_token.max_uses THEN
    RAISE EXCEPTION 'This invite link has reached its usage limit';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = v_token.trip_id AND user_id = v_user_id
  ) THEN
    RETURN v_token.trip_id;
  END IF;

  SELECT is_guest INTO v_is_guest FROM public.users WHERE id = v_user_id;
  v_role := CASE WHEN v_is_guest THEN 'guest' ELSE 'participant' END;

  UPDATE public.invite_tokens
  SET use_count = use_count + 1,
      used_at   = NOW()
  WHERE id = v_token.id;

  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_token.trip_id, v_user_id, v_role);

  RETURN v_token.trip_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.restrict_notification_update_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.trip_id         IS DISTINCT FROM OLD.trip_id         OR
     NEW.user_id         IS DISTINCT FROM OLD.user_id         OR
     NEW.type            IS DISTINCT FROM OLD.type            OR
     NEW.title           IS DISTINCT FROM OLD.title           OR
     NEW.body            IS DISTINCT FROM OLD.body            OR
     NEW.related_type    IS DISTINCT FROM OLD.related_type    OR
     NEW.related_id      IS DISTINCT FROM OLD.related_id      OR
     NEW.context_entity  IS DISTINCT FROM OLD.context_entity  OR
     NEW.context_trip    IS DISTINCT FROM OLD.context_trip    OR
     NEW.context_creator IS DISTINCT FROM OLD.context_creator OR
     NEW.created_at      IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Cannot modify immutable notification fields';
  END IF;

  IF NEW.push_sent_at IS DISTINCT FROM OLD.push_sent_at AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'push_sent_at can only be set by the system';
  END IF;

  IF NEW.push_queued_at IS DISTINCT FROM OLD.push_queued_at AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'push_queued_at can only be set by the system';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.create_sleeper_nudge_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rec   RECORD;
  v_count INT := 0;
BEGIN
  PERFORM set_config('app.batch_push_pending', 'true', true);

  FOR v_rec IN
    SELECT
      u.id AS user_id,
      latest.trip_id,
      latest.trip_title
    FROM public.users u
    JOIN LATERAL (
      SELECT tm.trip_id, t.title AS trip_title
      FROM public.trip_members tm
      JOIN public.trips t ON t.id = tm.trip_id
      LEFT JOIN public.notification_preferences np
        ON np.trip_id = t.id AND np.user_id = u.id
      WHERE tm.user_id = u.id
        AND t.deleted_at IS NULL
        AND COALESCE(np.reminder, TRUE)
      ORDER BY tm.joined_at DESC
      LIMIT 1
    ) latest ON TRUE
    WHERE u.guest_upgraded_at IS NOT NULL
      AND u.guest_upgraded_at <= NOW() - INTERVAL '30 days'
      AND NOT EXISTS (
        SELECT 1 FROM public.trip_members tm2
        WHERE tm2.user_id = u.id AND tm2.role = 'organizer'
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.user_id      = u.id
          AND n.related_type = 'sleeper_nudge'
          AND n.created_at  >= NOW() - INTERVAL '30 days'
      )
  LOOP
    INSERT INTO public.notifications (
      trip_id, user_id, type, title, body, related_type, related_id, context_trip
    ) VALUES (
      v_rec.trip_id,
      v_rec.user_id,
      'reminder',
      'Ready to plan your own trip?',
      'Create one in seconds. It''s free.',
      'sleeper_nudge',
      v_rec.user_id,
      v_rec.trip_title
    );
    v_count := v_count + 1;
  END LOOP;

  PERFORM set_config('app.batch_push_pending', 'false', true);
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION private.dispatch_pending_push_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_edge_fn_url  TEXT;
  v_service_key  TEXT;
  v_rec          RECORD;
  v_count        INTEGER := 0;
BEGIN
  SELECT decrypted_secret INTO v_edge_fn_url
  FROM vault.decrypted_secrets
  WHERE name = 'push_notification_edge_fn_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_service_key
  FROM vault.decrypted_secrets
  WHERE name = 'push_notification_service_role_key'
  LIMIT 1;

  IF v_edge_fn_url IS NULL OR v_service_key IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.notifications
  SET push_sent_at = NOW()
  WHERE push_sent_at IS NULL
    AND created_at < NOW() - INTERVAL '24 hours';

  FOR v_rec IN
    SELECT id, trip_id, user_id, type, title, body, related_type, related_id,
           context_entity, context_trip, context_creator
    FROM public.notifications
    WHERE push_sent_at IS NULL
      AND (
        push_queued_at IS NULL
        OR push_queued_at < NOW() - INTERVAL '5 minutes'
      )
    ORDER BY created_at ASC
    LIMIT 200
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.notifications
    SET push_queued_at = NOW()
    WHERE id = v_rec.id;

    PERFORM net.http_post(
      url     := v_edge_fn_url,
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      body    := jsonb_build_object(
        'notification_id',  v_rec.id,
        'trip_id',          v_rec.trip_id,
        'user_id',          v_rec.user_id,
        'type',             v_rec.type,
        'title',            v_rec.title,
        'body',             v_rec.body,
        'related_type',     v_rec.related_type,
        'related_id',       v_rec.related_id,
        'context_entity',   v_rec.context_entity,
        'context_trip',     v_rec.context_trip,
        'context_creator',  v_rec.context_creator
      )
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

--------------------------------------------------------------------------------
-- 6. Service-role-only atomic helper RPCs for restore-credential & link-existing-account
--------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.restore_rate_limits (
  ip_hash      TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count    INT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.check_restore_rate_limit(
  p_ip_hash TEXT,
  p_max_requests INT DEFAULT 20,
  p_window_seconds INT DEFAULT 600
)
 RETURNS BOOLEAN
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_now   TIMESTAMPTZ := NOW();
  v_row   private.restore_rate_limits%ROWTYPE;
BEGIN
  IF p_ip_hash IS NULL OR char_length(p_ip_hash) = 0 THEN
    RETURN FALSE;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('restore_rl:' || p_ip_hash));

  SELECT * INTO v_row FROM private.restore_rate_limits WHERE ip_hash = p_ip_hash;

  IF NOT FOUND OR v_row.window_start + make_interval(secs => p_window_seconds) <= v_now THEN
    INSERT INTO private.restore_rate_limits (ip_hash, window_start, hit_count)
    VALUES (p_ip_hash, v_now, 1)
    ON CONFLICT (ip_hash) DO UPDATE
      SET window_start = v_now, hit_count = 1;
    RETURN TRUE;
  END IF;

  IF v_row.hit_count >= p_max_requests THEN
    RETURN FALSE;
  END IF;

  UPDATE private.restore_rate_limits
  SET hit_count = hit_count + 1
  WHERE ip_hash = p_ip_hash;

  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.check_restore_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_restore_rate_limit(TEXT, INT, INT) TO service_role;

CREATE OR REPLACE FUNCTION public.consume_restore_challenge(
  p_challenge TEXT,
  p_purpose TEXT,
  p_user_id UUID DEFAULT NULL
)
 RETURNS TABLE(id UUID, challenge TEXT, user_id UUID, purpose TEXT, expires_at TIMESTAMPTZ)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RETURN QUERY
  DELETE FROM public.restore_credential_challenges c
  WHERE c.challenge = p_challenge
    AND c.purpose = p_purpose
    AND c.expires_at > NOW()
    AND (p_user_id IS NULL OR c.user_id = p_user_id)
  RETURNING c.id, c.challenge, c.user_id, c.purpose, c.expires_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_restore_challenge(TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_restore_challenge(TEXT, TEXT, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.replace_restore_credential(
  p_user_id UUID,
  p_credential_id TEXT,
  p_public_key TEXT,
  p_sign_count BIGINT DEFAULT 0,
  p_aaguid TEXT DEFAULT NULL
)
 RETURNS VOID
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('restore_cred:' || p_user_id::text));

  DELETE FROM public.restore_credentials WHERE user_id = p_user_id;

  INSERT INTO public.restore_credentials (user_id, credential_id, public_key, sign_count, aaguid)
  VALUES (p_user_id, p_credential_id, p_public_key, GREATEST(0, COALESCE(p_sign_count, 0)), p_aaguid);
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_restore_credential(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_restore_credential(UUID, TEXT, TEXT, BIGINT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.find_user_by_oauth_identity(
  p_provider TEXT,
  p_provider_sub TEXT
)
 RETURNS UUID
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT i.user_id
  FROM auth.identities i
  WHERE i.provider = p_provider
    AND (i.provider_id = p_provider_sub OR i.identity_data ->> 'sub' = p_provider_sub)
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.find_user_by_oauth_identity(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_user_by_oauth_identity(TEXT, TEXT) TO service_role;
