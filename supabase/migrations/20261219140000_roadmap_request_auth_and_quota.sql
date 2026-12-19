-- v1.43.0 — Option 1 security hardening for Public Feature Roadmap requests:
--   - Require a registered (non-guest) authenticated account to submit feature requests
--   - Track submitted_by_user_id for per-user rate limiting (3 / 24h), cleared on account deletion
--   - Track email_sent for global Resend circuit breaker (15 / 24h) so Auth Magic Links stay safe

ALTER TABLE public.roadmap_feature_requests
  ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID DEFAULT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email_sent BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_roadmap_feature_requests_user_recent
  ON public.roadmap_feature_requests (submitted_by_user_id, created_at DESC)
  WHERE submitted_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_roadmap_feature_requests_email_recent
  ON public.roadmap_feature_requests (created_at DESC)
  WHERE email_sent = true;
