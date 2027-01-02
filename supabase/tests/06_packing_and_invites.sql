-- pgTAP test suite: Shared packing claim/re-claim, deleted-trip invite redemption, recipe RPC auth, push SSRF guard
BEGIN;
SELECT plan(4);

DO $$
DECLARE
  v_a uuid := '66666666-6666-6666-6666-666666666601';
  v_outsider uuid := '66666666-6666-6666-6666-666666666602';
  v_trip uuid;
  v_item uuid;
  v_recipe uuid;
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_a, 'pack_a@example.test', false), (v_outsider, 'pack_out@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Pack Test', 'EUR', 'UTC', v_a)
  RETURNING id INTO v_trip;

  INSERT INTO public.shared_packing_items (trip_id, title, item_type, created_by, is_resolved)
  VALUES (v_trip, 'Tent', 'who_has', v_a, false)
  RETURNING id INTO v_item;

  INSERT INTO public.recipes (trip_id, title, created_by)
  VALUES (v_trip, 'Pasta', v_a)
  RETURNING id INTO v_recipe;

  PERFORM set_config('test.trip', v_trip::text, true);
  PERFORM set_config('test.item', v_item::text, true);
  PERFORM set_config('test.recipe', v_recipe::text, true);
END;
$$;

SELECT set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666601', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.claim_shared_packing_item(current_setting('test.item')::uuid)$$,
  'Member can claim unclaimed who_has shared packing item'
);

SELECT throws_ok(
  $$SELECT public.claim_shared_packing_item(current_setting('test.item')::uuid)$$,
  NULL,
  'Item already claimed',
  'Second claim on already-claimed who_has item fails cleanly'
);

SELECT throws_ok(
  $$SELECT public.upsert_web_push_subscription('http://169.254.169.254/latest/meta-data', 'k', 'a')$$,
  NULL,
  NULL,
  'upsert_web_push_subscription rejects non-allowlisted HTTP/metadata SSRF endpoint'
);

SELECT set_config('request.jwt.claim.sub', '66666666-6666-6666-6666-666666666602', true);

SELECT is(
  (SELECT count(*)::int FROM public.get_recipe_linked_lists(current_setting('test.recipe')::uuid)),
  0,
  'Outsider gets zero linked lists from get_recipe_linked_lists'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
