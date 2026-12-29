-- The client-generated UUID doubles as the new trip ID. Lock before
-- checking for a retry so concurrent calls cannot create two imports.
-- Invoker privileges preserve the ordinary trip and note insert policies.
CREATE FUNCTION public.create_trip_from_calculator(
  p_import_id uuid, p_trip jsonb, p_payload jsonb, p_notes jsonb
) RETURNS public.trips
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  caller uuid := auth.uid();
  result public.trips;
  expense jsonb;
  note jsonb;
  source_currency text := p_payload->>'currency';
BEGIN
  IF caller IS NULL OR p_import_id IS NULL THEN RAISE EXCEPTION 'Invalid import identity'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_import_id::text, 0));
  SELECT * INTO result FROM public.trips
    WHERE id = p_import_id AND created_by = caller AND deleted_at IS NULL;
  IF FOUND THEN RETURN result; END IF;

  IF (jsonb_typeof(p_trip) = 'object' AND jsonb_typeof(p_payload) = 'object'
      AND p_payload->'v' = '1'::jsonb AND p_payload->>'source' IN ('budget','split')
      AND octet_length(p_payload::text) <= 65536
      AND coalesce((p_payload->>'budget_per_person')::numeric, 1) BETWEEN 0.01 AND 1000000
      AND char_length(trim(p_trip->>'title')) BETWEEN 1 AND 100
      AND source_currency ~ '^[A-Z]{3}$'
      AND jsonb_typeof(p_notes) = 'array' AND jsonb_array_length(p_notes) BETWEEN 1 AND 64
      AND EXISTS (SELECT FROM public.currency_catalog WHERE code = source_currency AND is_active)
    ) IS NOT TRUE THEN RAISE EXCEPTION 'Invalid calculator import'; END IF;

  INSERT INTO public.trips (id, title, description, destination_name, destination_slug,
    destination_country_code, start_date, end_date, budget_per_person, base_currency, timezone, created_by)
  VALUES (p_import_id, p_trip->>'title', p_trip->>'description', p_trip->>'destination_name',
    p_trip->>'destination_slug', p_trip->>'destination_country_code',
    (p_trip->>'start_date')::date, (p_trip->>'end_date')::date,
    (p_trip->>'budget_per_person')::numeric, p_trip->>'base_currency', p_trip->>'timezone', caller)
  RETURNING * INTO result;

  IF p_payload->>'source' = 'split' THEN
    IF (jsonb_array_length(p_payload->'expenses') BETWEEN 1 AND 50
        AND jsonb_array_length(p_payload->'people') BETWEEN 1 AND 30
        AND coalesce(jsonb_array_length(p_payload->'settlements'), 0) <= 50)
       IS NOT TRUE THEN RAISE EXCEPTION 'Invalid split import'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements_text(p_payload->'people') AS person(name)
               WHERE coalesce(char_length(trim(name)), 0) NOT BETWEEN 1 AND 60)
       OR EXISTS (SELECT FROM jsonb_array_elements(p_payload->'settlements') AS payment
               WHERE (char_length(trim(payment->>'from')) BETWEEN 1 AND 60
                  AND char_length(trim(payment->>'to')) BETWEEN 1 AND 60
                  AND (payment->>'amount')::numeric BETWEEN 0.01 AND 10000000) IS NOT TRUE)
    THEN RAISE EXCEPTION 'Invalid people or settlements'; END IF;
    FOR expense IN SELECT value FROM jsonb_array_elements(p_payload->'expenses') LOOP
      IF (jsonb_typeof(expense->'amount') = 'number'
          AND (expense->>'amount')::numeric BETWEEN 0.01 AND 10000000
          AND char_length(trim(expense->>'title')) BETWEEN 1 AND 120
          AND char_length(trim(expense->>'paidBy')) BETWEEN 1 AND 60
          AND jsonb_array_length(expense->'splitAmong') BETWEEN 1 AND 30
          AND NOT EXISTS (SELECT FROM jsonb_array_elements_text(expense->'splitAmong') AS person(name)
                          WHERE coalesce(char_length(trim(name)), 0) NOT BETWEEN 1 AND 60)
          AND char_length(expense->>'metadata') <= 500)
        IS NOT TRUE THEN RAISE EXCEPTION 'Invalid imported expense'; END IF;
      PERFORM public.create_expense_with_splits(
        p_trip_id => result.id, p_title => left(expense->>'title',100),
        p_amount => (expense->>'amount')::numeric, p_currency => source_currency,
        p_paid_by => caller, p_related_type => 'manual', p_related_id => NULL,
        p_split_method => 'even', p_splits => jsonb_build_array(jsonb_build_object('user_id', caller)),
        p_description => expense->>'metadata');
    END LOOP;
  ELSIF ((p_payload->>'travelers')::int BETWEEN 1 AND 100
      AND (p_payload->>'nights')::int BETWEEN 1 AND 365
      AND (p_payload->>'budget_per_person')::numeric BETWEEN 0.01 AND 1000000
      AND (p_payload->>'total_budget')::numeric BETWEEN 0.01 AND 100000000
      AND coalesce((p_payload->>'buffer_percent')::numeric,0) BETWEEN 0 AND 100
      AND jsonb_array_length(p_payload->'categories') <= 20
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(p_payload->'categories') AS category
        WHERE (char_length(trim(category->>'key')) BETWEEN 1 AND 40
          AND char_length(trim(category->>'label')) BETWEEN 1 AND 80
          AND (category->>'amount')::numeric BETWEEN 0 AND 100000000) IS NOT TRUE))
      IS NOT TRUE THEN RAISE EXCEPTION 'Invalid budget import'; END IF;

  FOR note IN SELECT value FROM jsonb_array_elements(p_notes) LOOP
    IF (char_length(trim(note->>'title')) BETWEEN 1 AND 100
        AND char_length(note->>'description') BETWEEN 1 AND 1000)
      IS NOT TRUE THEN RAISE EXCEPTION 'Invalid breakdown note'; END IF;
    INSERT INTO public.trip_notes(trip_id, created_by, title, description)
    VALUES (result.id, caller, note->>'title', note->>'description');
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.create_trip_from_calculator FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_trip_from_calculator TO authenticated;
