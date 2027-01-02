-- pgTAP test suite: Travel document access serialization, revoke, and active-membership checks
BEGIN;
SELECT plan(3);

DO $$
DECLARE
  v_org uuid := '44444444-4444-4444-4444-444444444401';
  v_bob uuid := '44444444-4444-4444-4444-444444444402';
  v_trip uuid;
  v_req uuid;
BEGIN
  INSERT INTO auth.users (id, email, is_anonymous)
  VALUES (v_org, 'doc_org@example.test', false), (v_bob, 'doc_bob@example.test', false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.trips (title, base_currency, timezone, created_by)
  VALUES ('Doc Test', 'EUR', 'UTC', v_org)
  RETURNING id INTO v_trip;
  INSERT INTO public.trip_members (trip_id, user_id, role)
  VALUES (v_trip, v_bob, 'participant')
  ON CONFLICT (trip_id, user_id) DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_org::text, true);
  SET LOCAL ROLE authenticated;
  v_req := public.create_document_access_request(v_trip, 15);
  PERFORM set_config('test.trip', v_trip::text, true);
  PERFORM set_config('test.req', v_req::text, true);
  RESET ROLE;
END;
$$;

SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444401', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.create_document_access_request(current_setting('test.trip')::uuid, 15)$$,
  NULL,
  'There is already an active document access request for this trip',
  'Cannot create overlapping document access request within 24h window'
);

SELECT throws_ok(
  $$SELECT * FROM public.reveal_member_documents(current_setting('test.trip')::uuid, '44444444-4444-4444-4444-444444444402')$$,
  NULL,
  'No active document access grant for this member',
  'Organizer cannot reveal member docs without an active grant'
);

RESET ROLE;

SELECT is(
  (SELECT count(*)::int FROM public.document_access_audit_log WHERE trip_id = current_setting('test.trip')::uuid),
  0,
  'Rejected reveal appends zero audit log rows'
);

SELECT * FROM finish();
ROLLBACK;
