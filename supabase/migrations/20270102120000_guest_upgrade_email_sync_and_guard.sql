-- Fix guest_upgraded_at lifecycle:
-- 1. Sync email (and placeholder name / missing avatar_url) from auth.users when
--    finalize_guest_account_upgrade() runs.
-- 2. Guard guest_upgraded_at in restrict_user_self_update() alongside is_guest.
-- 3. Idempotent backfill:
--    a) Populate missing email / avatar_url on already-upgraded guests.
--    b) Heal pre-v1.40.0 users who linked a real auth identity before
--       finalize_guest_account_upgrade() existed (still stuck at is_guest = true).

-- Based on latest body: 20261212110000_guest_upgraded_at_sleeper_nudge.sql
CREATE OR REPLACE FUNCTION public.finalize_guest_account_upgrade()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
END;
$$;

-- Based on latest body: 20260523195339_fix_is_guest_self_elevation.sql
CREATE OR REPLACE FUNCTION public.restrict_user_self_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_guest IS DISTINCT FROM OLD.is_guest THEN
    RAISE EXCEPTION 'is_guest cannot be changed by the user';
  END IF;
  IF NEW.guest_upgraded_at IS DISTINCT FROM OLD.guest_upgraded_at THEN
    RAISE EXCEPTION 'guest_upgraded_at cannot be changed by the user';
  END IF;
  RETURN NEW;
END;
$$;

-- Idempotent backfill for already-upgraded guests missing email/avatar and pre-v1.40.0 stuck rows.
DO $$
DECLARE
  v_stuck_ids UUID[];
BEGIN
  SET LOCAL session_replication_role = 'replica';

  -- (a) Sync missing email / avatar_url on users already marked guest_upgraded_at.
  UPDATE public.users u
  SET
    email = COALESCE(u.email, au.email),
    avatar_url = COALESCE(u.avatar_url, au.raw_user_meta_data ->> 'avatar_url', au.raw_user_meta_data ->> 'picture')
  FROM auth.users au
  WHERE au.id = u.id
    AND u.guest_upgraded_at IS NOT NULL
    AND (
      (u.email IS NULL AND au.email IS NOT NULL)
      OR (u.avatar_url IS NULL AND COALESCE(au.raw_user_meta_data ->> 'avatar_url', au.raw_user_meta_data ->> 'picture') IS NOT NULL)
    );

  -- (b) Heal pre-v1.40.0 users stuck with is_guest = true despite having a real auth identity.
  SELECT COALESCE(array_agg(u.id), ARRAY[]::UUID[])
  INTO v_stuck_ids
  FROM public.users u
  JOIN auth.users au ON au.id = u.id
  WHERE u.is_guest = true
    AND COALESCE(au.is_anonymous, false) = false;

  IF array_length(v_stuck_ids, 1) > 0 THEN
    UPDATE public.users u
    SET
      is_guest = false,
      guest_upgraded_at = COALESCE(
        u.guest_upgraded_at,
        (SELECT MIN(i.created_at) FROM auth.identities i WHERE i.user_id = u.id),
        au.updated_at,
        NOW()
      ),
      email = COALESCE(u.email, au.email),
      avatar_url = COALESCE(u.avatar_url, au.raw_user_meta_data ->> 'avatar_url', au.raw_user_meta_data ->> 'picture')
    FROM auth.users au
    WHERE au.id = u.id
      AND u.id = ANY(v_stuck_ids);

    UPDATE public.trip_members
    SET role = 'participant'
    WHERE user_id = ANY(v_stuck_ids)
      AND role = 'guest';
  END IF;
END;
$$;
