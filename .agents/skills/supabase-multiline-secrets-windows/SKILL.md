---
name: supabase-multiline-secrets-windows
description: Use before setting any multiline Supabase Edge Function secret (PEM keys like APPLE_PRIVATE_KEY, VAPID keys, certificates) via CLI on Windows, or when debugging "expected valid PKCS#8 data" / truncated PEM secrets in Edge Functions. Explains the Windows npx/cmd.exe newline truncation trap that silently broke Apple Sign-In token exchange and Guideline 5.1.1(v) revocation on dev and prod for 4 months (Aug-Dec 2026), and how to verify secret integrity via SHA-256 digests.
---

# Multiline Supabase Secrets on Windows (`npx` Newline Truncation)

From 2026-08-10 to 2026-12-17, `APPLE_PRIVATE_KEY` on both dev (`aejywkbkcwyanhyzhrle`) and prod (`fsfsqghbejwvgxujoyne`) stored only **line 1** of the `.p8` file (`-----BEGIN PRIVATE KEY-----`, SHA-256 `3021d90eb9437b2d8f30e8363695c4418b5e5f1870801b5c317e9398ee0f572d`). Every Apple Sign-In's `apple-token-exchange` failed with `DOMExceptionDataError: expected valid PKCS#8 data` in `supabase/functions/_shared/appleClientSecret.ts`, leaving `public.user_apple_tokens` at `0` rows across `89` prod Apple identities. Fixed on 2026-12-17 using `AuthKey_U97P89Z82R.p8` (both dev and prod verified at SHA-256 `ec873d8daf082a3dab1ae233d83ba1d7ed3d0a4789080a00f64ce4b98bdaa412`) and live-tested by the Tech Lead.

**Why:**
1. On Windows, `npx` invokes `npx.cmd` (`cmd.exe`), which silently truncates command-line arguments at the first newline (`\n`). Running `npx supabase secrets set "APPLE_PRIVATE_KEY=$pem"` exits `0` while storing only the header line `-----BEGIN PRIVATE KEY-----`.
2. `importApplePrivateKey()` strips the PEM header/footer and whitespace, yielding `""` → `atob("")` → 0 bytes → `crypto.subtle.importKey('pkcs8', ...)` throws `expected valid PKCS#8 data`.
3. Because `apple-token-exchange` is best-effort (sign-in already succeeded via `signInWithIdToken`) and `revoke-apple-token` returns `204` when no stored row exists, the broken secret produced zero user-facing errors and went unnoticed for 4 months.
4. Pre-fix Apple accounts (the 89 existing prod identities) cannot be backfilled server-side: Apple's `authorizationCode` is single-use (~5 min expiry), Supabase Auth only receives the `identityToken` JWT, and Apple has no server-side API to fetch a `refresh_token` or revoke by Apple user `sub` alone. Existing users populate `public.user_apple_tokens` only on a future fresh Apple Sign-In.

**How to apply:**
- Never pass a multiline PEM/secret as a raw CLI argument to `npx supabase secrets set` on Windows. Set multiline secrets via the Supabase Dashboard (Edge Functions → Secrets) or `--env-file`.
- Immediately after setting any secret, verify integrity on both dev and prod via `npx supabase secrets list --remote=<ref>` (which prints SHA-256 digests, never plaintext) and compare against the SHA-256 of the local file/value computed in a local script.
- When multiple `AuthKey_*.p8` files exist on disk, verify companion secrets (`APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`) by SHA-256 first so the right `.p8` file is uploaded (e.g. `AuthKey_U97P89Z82R.p8` matched `APPLE_KEY_ID`, while `AuthKey_23H5634S7K.p8` did not).
- Never read or print private key contents into agent context, terminal logs, or git-tracked files — check format/WebCrypto importability (`crypto.webcrypto.subtle.importKey`) and SHA-256 digests locally without echoing key bytes.
- Cross-reference `[[create-example-trip-postgrest-bulk-insert-trap]]` and `engineering/supabase.md` (2026-12-17 entry).
