-- v1.40.0 — Guest Conversion batch, Item 0 (blocking prerequisite for the rest of the batch).
--
-- Found while investigating why 0 guests converted in a 60-day window: linkGuestWithGoogle /
-- linkGuestWithApple / linkGuestWithMagicLink (packages/api/src/auth.ts) successfully change the
-- Supabase auth identity, but nothing ever flips public.users.is_guest — trg_restrict_user_self_update
-- (20260523195339) unconditionally blocks that column from every caller, and nothing bypasses it.
-- Separately, check_organizer_role_change (20261007100000) unconditionally rejects any trip_members
-- role change touching 'guest' on either side, so even a successfully-upgraded account's existing
-- trip memberships stayed role='guest' forever. Net effect: a "guest upgrade" changed nothing in the
-- data model a guest-restriction check (role = 'guest' / users.is_guest) could see.
--
-- This RPC is the one place allowed to do both atomically, using the same
-- session_replication_role = 'replica' pattern delete_own_account() already uses to bypass its own
-- table's triggers. It is intentionally narrow: scoped to auth.uid() only (never another user), and
-- gated on the caller's JWT already showing a real (non-anonymous) identity — a still-anonymous
-- session can never satisfy that, so this cannot be used to self-elevate ahead of actually linking
-- a real identity. Idempotent — safe to call more than once (no-ops once already finalized).

CREATE OR REPLACE FUNCTION public.finalize_guest_account_upgrade()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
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

  SET LOCAL session_replication_role = 'replica';

  UPDATE public.users SET is_guest = false WHERE id = v_caller;
  UPDATE public.trip_members SET role = 'participant' WHERE user_id = v_caller AND role = 'guest';
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_guest_account_upgrade() TO authenticated;
