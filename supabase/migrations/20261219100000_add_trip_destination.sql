-- v1.42.1 (A2): Add optional structured destination fields to public.trips.
-- Strictly additive & nullable: 100% backwards-compatible with live clients.
-- No user FK added, so delete_own_account() / merge_account_data() need no change.
-- Public.trips triggers (on_trip_created, on_trip_update_restrict_base_currency,
-- trips_updated_at) do not whitelist columns and remain unaffected.

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS destination_name TEXT DEFAULT NULL
    CHECK (destination_name IS NULL OR char_length(destination_name) <= 120),
  ADD COLUMN IF NOT EXISTS destination_slug TEXT DEFAULT NULL
    CHECK (destination_slug IS NULL OR char_length(destination_slug) <= 120),
  ADD COLUMN IF NOT EXISTS destination_country_code TEXT DEFAULT NULL
    CHECK (destination_country_code IS NULL OR destination_country_code ~ '^[A-Z]{2}$');

CREATE INDEX IF NOT EXISTS idx_trips_destination_slug
  ON public.trips (destination_slug)
  WHERE destination_slug IS NOT NULL AND deleted_at IS NULL;
