-- v1.40.0 — Guest Conversion batch instrumentation. Adds two product-funnel event names so we can
-- measure which guest-upgrade nudge (restriction-wall, post-contribution, end-of-trip) actually
-- converts, rather than flying blind the way the previous 0%-conversion finding did.
--
-- Same DROP + re-ADD pattern as 20260908130000_add_product_funnel_events.sql. Additive +
-- permissive. Mirrored by hand in supabase/functions/track-event/index.ts (EVENT_NAMES) and
-- packages/types/src/analytics.ts (ANALYTICS_EVENT_NAME / PRODUCT_FUNNEL_EVENT) — all three must
-- move together. web-app surface only, fired via trackFeatureEvent — same privacy posture as the
-- other product-funnel events (no analytics in the native app).

ALTER TABLE public.analytics_events
  DROP CONSTRAINT analytics_events_event_name_check;

ALTER TABLE public.analytics_events
  ADD CONSTRAINT analytics_events_event_name_check
  CHECK (event_name IN (
    'page_visit',
    'play_store_click',
    'app_store_click',
    'web_app_click',
    'app_store_interest',
    'sign_up',
    'trip_created',
    'invite_sent',
    'invite_accepted',
    'expense_added',
    'guest_upgrade_prompted',
    'guest_upgrade_succeeded'
  ));
