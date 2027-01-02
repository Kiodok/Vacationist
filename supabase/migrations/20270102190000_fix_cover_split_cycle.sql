-- Fix mutual cover-split cycle & €30 money-loss bug discovered by Quint formal
-- verification (verification/quint/expense_splits_settlement.qnt) and reproduced
-- live on dev (`aejywkbkcwyanhyzhrle`) on 2027-01-02:
--   Carol covers Bob (30 EUR) -> Bob (covered_by=carol) covers Carol (60 EUR) ->
--   Carol uncovers Bob -> Carol's row is deleted (0 - 30 <= 0) and Bob is reset
--   to 30 EUR, silently losing 30 EUR from a 90 EUR expense.
--
-- Prod check confirmed 0 existing cover chains/cycles across all 126 covered rows.
-- Exact same function signature (zero overloads introduced).

CREATE OR REPLACE FUNCTION public.cover_split(p_split_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller            UUID := auth.uid();
  v_expense_id        UUID;
  v_split_user        UUID;
  v_paid_by           UUID;
  v_trip_id           UUID;
  v_amount            NUMERIC(10,2);
  v_covering_id       UUID;
  v_caller_covered_by UUID;
  v_role              TEXT;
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

  -- Reject cover chains/cycles: target cannot already be covering another split on this expense.
  IF EXISTS (
    SELECT 1 FROM public.expense_splits
     WHERE expense_id = v_expense_id
       AND covered_by = v_split_user
  ) THEN
    RAISE EXCEPTION 'Cannot cover a member who is already covering another split';
  END IF;

  -- Reject cover chains/cycles: caller cannot cover another split while their own split is covered.
  SELECT id, covered_by INTO v_covering_id, v_caller_covered_by
    FROM public.expense_splits
   WHERE expense_id = v_expense_id AND user_id = v_caller
   FOR UPDATE;

  IF v_caller_covered_by IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot cover another split while your own split is covered';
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

REVOKE ALL ON FUNCTION public.cover_split(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cover_split(UUID) TO authenticated, service_role;
