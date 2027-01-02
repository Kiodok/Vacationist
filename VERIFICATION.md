# Formal Verification & Security Assurance (`VERIFICATION.md`)

Last updated: **2027-01-02** (following the full DB/RLS/RPC, Edge Function, Client, and physical POCO X4 GT security & correctness audit).

## 1. Tooling Architecture

| Layer | Tool | Location / Script | Purpose |
|-------|------|-------------------|---------|
| State-machine specification & simulation | **Quint** (`@informalsystems/quint@^0.35.1`) | `verification/quint/*.qnt`, `npm run verify:quint` | TLA+-style model checking for concurrency, retries, crashes, reordering, and invariants. |
| Symbolic bounded model checking | **Apalache** (via `quint verify`, JDK 24 on `F:`) | `node verification/scripts/run-quint.mjs --verify` | Exhaustive SMT-based invariant checking up to stated step bounds (`--max-steps=4`). |
| Trace replay against real TS code | **@firfi/quint-connect** (`^2.1.1`) + **Vitest** | `verification/tests/{itfReplay,driverReplay}.quint.test.ts`, `npm run verify:traces` | Both parses exported ITF traces (`verification/traces/*.itf.json`) AND runs `defineDriver` + `run` + `stateCheck` live against real `@vacationist/utils` (`settlements.ts`, `mysteryActivity.ts`). |
| Property-based testing (PBT) | **fast-check** (`^5.0.1`) + `fc.commands` + `fc.scheduler()` | `packages/utils/src/verification.pbt.test.ts`, `packages/api/src/securityAndWorkflows.pbt.test.ts`, `npm run verify:pbt` | Hypothesis-style randomized invariants, stateful model-based `fc.commands` testing, & async interleaving tests. |
| Edge Function security helpers | **Vitest** | `verification/edge-functions/helpers.test.ts`, `npm run verify:edge` | SSRF IPv6 allowlisting, HTML entity single-pass decoding, constant-time compare, prompt sanitization, PDF HTTPS validation, month-end date math. |
| Database / RLS fixed tests | **pgTAP** (`supabase test db`) | `supabase/tests/01_rls_isolation.sql` .. `06_packing_and_invites.sql` (+ existing `mystery_and_calculator.sql`) | Fixed cross-user RLS isolation, privilege lock-downs, split conservation, blind voting, doc access, account merge, packing claims. |
| Database / RLS property tests | **fast-check** + local Supabase | `verification/supabase-pbt/rls.pbt.test.ts` | Randomized multi-user RLS isolation & direct-INSERT block tests (runs automatically in CI; skipped locally when Docker is unavailable). |
| Mobile E2E smoke flows | **Maestro** | `.maestro/{smoke-navigation,offline-chat-and-sync,expense-and-voting}.yaml` | Cross-platform Android/iOS flows ready for EAS Workflows / CI. |
| CI Pipeline | **GitHub Actions** | `.github/workflows/verification.yml` | Runs unit/PBT/Edge helpers, Quint `typecheck`/`run`/`verify` + ITF trace replay, and local Supabase `pgTAP` + RLS PBT. |

> **Local cache note (Windows):** Per machine policy, Quint and Apalache caches (`~/.quint`, `~/.apalache`) are junctioned to `F:\Dev\cache\{quint,apalache}` and Apalache runs on `F:\Programme\Java\jdk-24`. Apalache's generated `_apalache-out/` directory is gitignored.

---

## 2. Complete Inventory of All 51 Stateful Workflows

Every stateful workflow in Vacationist is mapped to either a **Quint spec** or a rationale explaining why `fast-check`, `pgTAP`, or Vitest fits better.

### A. Database, RPCs, Triggers & Cron Jobs (18 workflows)

| # | Workflow | Latest Source Definition | Verification Method | Rationale |
|---|----------|--------------------------|---------------------|-----------|
| 1 | `create_expense_with_splits` (idempotent `p_id`) | `20270102180000` / live dev | **Quint** (`expense_splits_settlement.qnt`) + **pgTAP** (`02`) | Models client UUID retry idempotency & split conservation. |
| 2 | `update_expense_with_splits` (locked on settled split) | `20270102180000` | **Quint** (`expense_splits_settlement.qnt`) | Models parent row `FOR UPDATE` lock & settled-split guard. |
| 3 | `cover_split` / `uncover_split` | **`20270102190000`** (fixed via Quint!) | **Quint** (`expense_splits_settlement.qnt`) + **pgTAP** (`02`) | Discovered & fixed mutual cover-cycle €30 money-loss bug. |
| 4 | `settle_expense_split` / `unsettle_expense_split` | `20270102170000` | **Quint** (`expense_splits_settlement.qnt`) | Models payer/covered split immutability & active membership check. |
| 5 | `settle_all_expenses` / `settle_all_for_pair` | `20270102170000` + `20270102180000` | **Quint** (`expense_splits_settlement.qnt`) | Advisory lock serialization & receipt integrity. |
| 6 | Blind voting visibility & `votes_revealed_at` | `20261226220000` + `20270102180000` | **Quint** (`voting_lifecycle.qnt`) + **pgTAP** (`03`) | Models RLS hiding while open/unrevealed & auto-reveal transitions. |
| 7 | Auto-finalize voting & `group_blocker` triggers | `20270102180000` | **Quint** (`voting_lifecycle.qnt`) | `FOR UPDATE` lock on parent row + blocker removal re-evaluation. |
| 8 | Voting deadlines & `close-expired-votes` cron | `20270102150000` + `20270102180000` | **Quint** (`voting_lifecycle.qnt`) | Force-close reveals blind votes & deletes blockers; reopen clears expired deadline. |
| 9 | Mystery activity creation, conversion & masking | `20261229120000` + `20270102180000` | **Quint** (`voting_lifecycle.qnt`) + `mystery_and_calculator.sql` | `MYSTERY_HAS_VOTES` guard, creator-only reveal, non-creator masking. |
| 10 | Document access request/grant/revoke/reveal | `20270102180000` | **Quint** (`document_access.qnt`) + **pgTAP** (`04`) | 24h advisory lock serialization, `FOR UPDATE` grant lock, active membership, audit log. |
| 11 | `finalize_guest_account_upgrade` | `20270102180000` | **Quint** (`account_lifecycle.qnt`) | Role promotion (`guest -> participant`) & replica-role reset. |
| 12 | `merge_account_data` | `20270102180000` | **Quint** (`account_lifecycle.qnt`) + **pgTAP** (`05`) | Ordered advisory locks, colliding split sum preservation, `member_count` resync. |
| 13 | `delete_own_account` | `20270102180000` | **Quint** (`account_lifecycle.qnt`) + **pgTAP** (`05`) | Sentinel reassignment, solo-trip invite revocation, `member_count` sync. |
| 14 | `claim_shared_packing_item` / `unclaim` / `soft_delete` | `20270102180000` | **Quint** (`shared_packing_and_recipes.qnt`) + **pgTAP** (`06`) | `FOR UPDATE` single-claimer lock & soft-deleted personal copy restoration. |
| 15 | `redeem_invite_token` & `invite_users_to_trip` | `20270102180000` | **pgTAP** (`01`, `06`) + RLS PBT | Single-row transactional `FOR UPDATE` check on `revoked_at`, `expires_at`, `deleted_at`; SQL test directly asserts live DB semantics. |
| 16 | `dispatch_pending_push_notifications` & `SKIP LOCKED` | `20270102180000` | **Quint** (`push_notification_dispatch.qnt`) | Deferred batch flag, bounded retries, mystery title masking, preference opt-out. |
| 17 | `trip_tab_reads` unread watermarks & `set_updated_at_skip_reminder` | `20270102140000` + `20270102180000` | **Vitest** + SQL trigger check | Stateless monotonic watermark comparison; reminder timestamp exclusion verified directly in DB trigger. |
| 18 | `create_trip_from_calculator` (atomic import) | `20261229130000` | `supabase/tests/mystery_and_calculator.sql` | Single atomic transaction with UUID idempotency already covered end-to-end by SQL integration test. |

### B. Edge Functions & Shared Helpers (15 workflows)

| # | Workflow | Source | Verification Method | Rationale |
|---|----------|--------|---------------------|-----------|
| 19 | `_shared/{constantTimeEqual,env,cors}.ts` | `supabase/functions/_shared/` | **Vitest** (`helpers.test.ts`) + live OPTIONS smoke tests | Pure cryptographic/header/body-limit helpers best covered by exhaustive unit tests. |
| 20 | `restore-credential` (WebAuthn Zero-Tap) | `supabase/functions/restore-credential/index.ts` | **Quint** (`restore_credential_auth.qnt`) + live smoke | Single-use challenge consume, monotonic `sign_count` CAS, banned/anon block, IP rate limit. |
| 21 | `push-notification` | `supabase/functions/push-notification/index.ts` | **Quint** (`push_notification_dispatch.qnt`) + live smoke | Retries, opt-out, mystery localization/masking, web push endpoint allowlist. |
| 22 | `link-existing-account` | `supabase/functions/link-existing-account/index.ts` | **Quint** (`account_lifecycle.qnt`) + live 401 smoke | JWKS signature check (`jose`), side-effect-free `find_user_by_oauth_identity`, delegates merge to `merge_account_data`. |
| 23 | `revoke-apple-token` | `supabase/functions/revoke-apple-token/index.ts` | **Quint** (`account_lifecycle.qnt`) + live CORS smoke | Ordering invariant (revoked before `delete_own_account`) + strict origin allowlist. |
| 24 | `apple-token-exchange` | `supabase/functions/apple-token-exchange/index.ts` | Live smoke + auth code audit | Single stateless OAuth token-exchange call to Apple. |
| 25 | `fetch-link-preview` | `supabase/functions/fetch-link-preview/index.ts` | **Vitest** (`helpers.test.ts`) + live smoke | SSRF IPv4/IPv6 allowlisting & single-pass HTML entity decoding. |
| 26 | `render-business-expense-pdf` | `supabase/functions/render-business-expense-pdf/index.ts` | **Vitest** (`helpers.test.ts`) + live smoke | HTTPS URL sanitization & `PDFHexString.fromText` escaping (stateless renderer). |
| 27 | `submit-feature-request` | `supabase/functions/submit-feature-request/index.ts` | **Vitest** (`helpers.test.ts`) + atomic SQL RPC | Prompt injection tag stripping + atomic advisory-locked quota in DB. |
| 28 | `notify-roadmap-requester` | `supabase/functions/notify-roadmap-requester/index.ts` | Live smoke + unit header sanitization | Admin-gated single-shot Resend email trigger. |
| 29 | `toggle-roadmap-upvote` | `supabase/functions/toggle-roadmap-upvote/index.ts` | Live smoke + SQL `toggle_roadmap_upvote_v2` | Salted IP-hash advisory-locked toggle; DB enforces uniqueness & burst limits. |
| 30 | `track-event` | `supabase/functions/track-event/index.ts` | Live 413 body-limit smoke + CORS | Stateless analytics ingestion capped at 4 KB. |
| 31 | `attribution-capi` | `supabase/functions/attribution-capi/index.ts` | Live smoke + payload audit | Stateless server-to-server Reddit CAPI forwarder. |
| 32 | `fetch-exchange-rates` | `supabase/functions/fetch-exchange-rates/index.ts` | Live 401 secret-gate smoke | Scheduled idempotent daily FX upsert gated by constant-time secret. |
| 33 | `create-example-trip` | `supabase/functions/create-example-trip/index.ts` | **Vitest** (`edgeFunctionBulkInsert.test.ts`) + `helpers.test.ts` | Bulk-insert AST regression guard + month-end date overflow test + live 401 smoke. |

### C. Client & Shared Packages (18 workflows)

| # | Workflow | Source | Verification Method | Rationale |
|---|----------|--------|---------------------|-----------|
| 34 | Offline mutation queue (`MUTATION_QUEUE_v1`) | `apps/mobile/src/utils/mutationQueue.ts` + `mutationDefaults.ts` | **Quint** (`offline_mutation_queue.qnt`) + `persistedMutationKeys.test.ts` | Scope FIFO (`shopping`, `expenses`, `chat`, `voting`), crash/kill hydrate, duplicate UUID retries, sign-out/user-switch purge. |
| 35 | Recipe-to-shopping-list merge & ingredient propagation | `packages/api/src/recipes.ts` | **Quint** (`shared_packing_and_recipes.qnt`) + **fast-check** (`fc.scheduler()`) | Prevents manual-item tagging/deletion & same-recipe duplicate rows. |
| 36 | `computeSettlements` & split status predicates | `packages/utils/src/settlements.ts` | **fast-check** (`verification.pbt.test.ts`) + **ITF replay** | Net conservation, `<= N - 1` transfers, sign accuracy, negligible threshold. |
| 37 | Auth boot & offline 7-day window (`useAuthInit`, `authSnapshot`) | `apps/mobile/src/features/auth/` | **Vitest** (`session.test.ts`, `restoreCredential.test.ts`) + live POCO offline test | Storage-unavailable non-logout, `userId` mismatch -> `'needs-extend'`. |
| 38 | Sign-out & delete account local purge | `clearLocalAuthArtifacts.ts`, `useSignOut.ts`, `useDeleteAccount.ts` | **Quint** (`offline_mutation_queue.qnt`, `account_lifecycle.qnt`) | Zero residual queue/draft/failed-chat/cache state across user switch or delete. |
| 39 | `trustEmptyList` / `trustNullResult` anon-key-fallback guard | `packages/api/src/session.ts` + domain reads | **fast-check** (`securityAndWorkflows.pbt.test.ts`) + `session.test.ts` | Never caches false empty/null when stored session is expired/missing. |
| 40 | `useLinkExistingAccount` Apple fast-path & `needsRelink` | `apps/mobile/src/features/auth/hooks/useLinkExistingAccount.ts` | Typecheck + code audit | Prevents re-calling `commitAccountLink` on cancelled 2nd prompt. |
| 41 | Captcha redirect allowlist (`captcha-redirect.tsx`) | `apps/mobile/src/features/auth/utils/captchaRedirect.ts` | **Vitest** (`captchaRedirect.test.ts`) | Blocks `javascript:`, `data:`, external `https://`, control chars. |
| 42 | `TurnstileWidget` WebView origin guard | `apps/mobile/src/features/auth/components/TurnstileWidget.tsx` | Code audit + typecheck | Restricts `originWhitelist` + `onShouldStartLoadWithRequest`. |
| 43 | `sw.js` vs `resolveNotificationPath.ts` routing parity | `apps/mobile/public/sw.js` | **Vitest** (`resolveNotificationPath.test.ts`, 41 tests) | VM-loads `sw.js` and asserts identical routes across all reminder/notification types including `guest_upgrade_nudge` & `sleeper_nudge`. |
| 44 | Sentry URL redaction & sensitive-screen screenshot strip | `apps/mobile/src/utils/sentry.ts`, `MemberDocumentsSheet.tsx` | **Vitest** (`sentryRedaction.test.ts`) + `sentryFilters.test.ts` | Redacts `token`/`access_token`/`refresh_token`/`code`/`turnstile_token`; nested enter/leave counter never goes negative. |
| 45 | Activity status & overnight midnight crossing | `packages/utils/src/activityStatus.ts` | **fast-check** (`verification.pbt.test.ts`) + `securityFixes.test.ts` | `ongoing && completed === false`, `ongoing => live`, `completed => !live`. |
| 46 | Voting deadline local split/combine & overflow rejection | `packages/utils/src/votingDeadline.ts` | **fast-check** (`verification.pbt.test.ts`) + `securityFixes.test.ts` | Round-trips valid dates and rejects `2026-02-29`, `2026-04-31`, etc. |
| 47 | Mystery activity client masking | `packages/utils/src/mysteryActivity.ts` | **fast-check** (`verification.pbt.test.ts`) + **ITF replay** | Never masks creator, revealed, or non-mystery activities. |
| 48 | `mmkvStorage.web.ts` typed web storage | `apps/mobile/src/utils/mmkvStorage.web.ts` | **Vitest** (`mmkvStorage.web.test.ts`) | `getBoolean`, `getNumber`, quota-eviction fallback. |
| 49 | Chat failed-message retry & optimistic dedupe | `useTripMessages.ts`, `failedChatMessagesStore.ts`, `queuedFailure.ts` | **Vitest** (`failedChatMessagesStore.test.ts`, `messageCache.test.ts`) + live POCO | `networkMode: 'always'` + `byTripId` deduplication. |
| 50 | Transient-offline recovery probe (`NetworkProvider` + `queryClient`) | `NetworkProvider.tsx`, `queryClient.ts` | Live POCO offline/reconnect test + `useOfflineAwareQuery.test.ts` | Bounded `[5s, 15s, 30s]` `NetInfo.fetch()` probe; offline chip appears & clears cleanly. |
| 51 | Store rating nudge & highlight/vote card selection | `openStoreReview.ts`, `highlightSelection.ts`, `voteCardData.ts` | **Vitest** (`openStoreReview.test.ts`, `storeReviewState.test.ts`, etc.) | Deterministic pure selection & cooldown state machines. |

---

## 3. Plain-Language Invariants (All 8 Quint Specs)

1. **`expense_splits_settlement.qnt`**
   - *Sum conservation*: Total `amount_owed` across all splits of an expense always equals `expense.amount`.
   - *Non-negative owed*: No split ever drops below zero owed.
   - *Payer always settled*: If the payer has a split row, its status is always `settled`.
   - *Covered consistency*: A covered split always has `owed == 0`, `status == "settled"`, and `originalAmount > 0`.
   - *Zero debt erasure*: When a non-payer covers another member's split, the coverer's own split is re-opened (never silently left `settled` while holding new debt).
   - *Idempotent create*: Replaying the same client UUID never creates a second expense row.
2. **`voting_lifecycle.qnt`**
   - *Mystery has no voting*: A mystery activity never has open voting, auto-close, blind voting, deadlines, or votes.
   - *Blind vote secrecy*: Unrevealed blind votes cannot be observed by other members while voting is open.
   - *Mystery secrecy*: Unrevealed mystery details cannot be observed by non-creators.
   - *Deadline clears blockers*: When a voting deadline cron force-closes a poll, no `group_blocker` vote remains.
   - *Auto-close respects blockers*: Auto-close never closes a poll while a `group_blocker` vote exists (unless forced by deadline).
3. **`document_access.qnt`**
   - *No unauthorized reveal*: Revoked, expired, or removed-member grants can never be decrypted/revealed.
   - *Audit parity*: Every successful reveal appends exactly one entry to `document_access_audit_log`.
   - *Activated grant expiry*: Once activated, a grant always carries a non-negative expiry bound.
4. **`offline_mutation_queue.qnt`**
   - *Per-scope FIFO*: Within each TanStack Query scope (`shopping`, `expenses`, `chat`, `voting`), queued mutations execute strictly in enqueue order even across crashes/restarts.
   - *No cross-user replay*: A mutation queued by User A can never execute while User B is active.
   - *Owner alignment (memory & disk)*: Every entry in both the live queue and `MUTATION_QUEUE_v1` belongs strictly to `activeUser`.
   - *Idempotent creates*: Re-delivering an already-created client UUID never creates duplicate rows.
5. **`account_lifecycle.qnt`**
   - *Money conservation*: Total split value (including the Deleted User sentinel) stays exactly constant across merges and deletions.
   - *Member count accuracy*: `trips.member_count` always equals the real count of `trip_members` rows.
   - *Canonical lock order*: `merge_account_data` always acquires advisory locks in `LEAST < GREATEST` order (deadlock-free).
   - *Solo-trip invites revoked*: When a solo trip is soft-deleted during account deletion, zero active invite tokens remain.
   - *No orphaned memberships*: Deleted accounts hold zero active memberships or non-sentinel split balances.
   - *Apple revocation ordering*: Accounts with an Apple refresh token always revoke before account deletion proceeds.
6. **`push_notification_dispatch.qnt`**
   - *No mystery leak*: Unrevealed mystery activity titles never leak to non-creators in push payloads.
   - *Opt-out respected*: Users who disabled reminders/notifications never receive push deliveries.
   - *Bounded retries*: Dispatch attempts never exceed `MAX_RETRIES`.
7. **`restore_credential_auth.qnt`**
   - *Single-use challenge*: Every register/authenticate challenge is consumed at most once.
   - *Monotonic `sign_count`*: Assertion verification strictly increases `sign_count` (no replay).
   - *No invalid token issuance*: Banned or anonymous accounts never receive a magic-link `tokenHash`.
   - *Rate limit respected*: Unauthenticated auth hits never exceed `maxRateHits`.
8. **`shared_packing_and_recipes.qnt`**
   - *Single claimer*: At most one member holds a claim on a `who_has` shared packing item.
   - *Manual item ownership preserved*: Pre-existing manual shopping items are never tagged with a recipe's `source_recipe_id`.
   - *Manual item protected from recipe deletes*: Deleting a recipe ingredient never soft-deletes a manual shopping item.
   - *No duplicate active titles*: Active shopping rows never duplicate the same `(title, unit)`.

---

## 4. Verification Bounds, Commands & Results

| Spec | `quint run` (2,000 samples × 12 steps, seed 42) | `quint verify` (Apalache, JDK 24, `--max-steps=4`) | ITF Replay (`itfReplay.quint.test.ts`) |
|------|------------------------------------------------|---------------------------------------------------|----------------------------------------|
| `account_lifecycle.qnt` | PASS (`1,420ms`, 1,408 traces/s) | PASS (`78.5s` solver) | PASS |
| `document_access.qnt` | PASS (`694ms`, 2,882 traces/s) | PASS (`9.0s` solver / `11.2s` total) | PASS |
| `expense_splits_settlement.qnt` | PASS (`1,018ms`, 1,965 traces/s) | PASS (`54.2s` solver / `57.4s` total) | PASS (live `settlements.ts`) |
| `offline_mutation_queue.qnt` | PASS (`1,004ms`, 1,992 traces/s, `MAX_QUEUE_LEN=4`) | PASS (`14.0s` solver / `18.4s` total) | PASS |
| `push_notification_dispatch.qnt` | PASS (`611ms`, 3,273 traces/s) | PASS (`10.2s` solver / `13.3s` total) | PASS |
| `restore_credential_auth.qnt` | PASS (`765ms`, 2,614 traces/s) | PASS (`9.5s` solver / `11.8s` total) | PASS |
| `shared_packing_and_recipes.qnt` | PASS (`714ms`, 2,801 traces/s) | PASS (`15.0s` solver / `18.9s` total) | PASS |
| `voting_lifecycle.qnt` | PASS (`871ms`, 2,296 traces/s) | PASS (`12.6s` solver / `16.9s` total) | PASS (live `mysteryActivity.ts`) |

- **Rollback-only SQL assertion check on dev (`aejywkbkcwyanhyzhrle`) covering `supabase/tests/01..06_*.sql`:** `ALL_PGTAP_ASSERTIONS_PASSED: 15/15`.
- **CI SQL split (`.github/workflows/verification.yml`):** Runs `supabase test db supabase/tests/0*.sql` for pgTAP files and `psql -v ON_ERROR_STOP=1 -f supabase/tests/mystery_and_calculator.sql` for the non-TAP integration test.
- **fast-check PBT suites:**
  - `packages/utils/src/verification.pbt.test.ts`: **6/6 passed** (including stateful `fc.commands` model-based test of `settle`/`unsettle`/`cover` with the `20270102190000` cycle guard, 150–400 runs per property).
  - `packages/api/src/securityAndWorkflows.pbt.test.ts`: **3/3 passed** (including `fc.scheduler()` interleaving test).
- **`@firfi/quint-connect` driver replay (`verification/tests/driverReplay.quint.test.ts`):** **1/1 passed** (`5/5` live traces replayed step-by-step via `defineDriver` + `run` + `stateCheck` against `settlements.ts` in `25.0s`).
- **Resolved advisor diff (`authenticated_security_definer_function_executable`):** `147` dev vs `148` prod; exact 1-function diff confirmed as **`rls_auto_enable()`** (Supabase's built-in event trigger helper function installed on prod).
- **Physical POCO X4 GT (`OZAULBKFSOCULBHE`) extended QA:** Verified all 5 bottom tabs (`Trips`, `Calendar`, `Alerts`, `Analytics`, `Profile`), `New Trip`, `Summer in Greece` (`Menu` with red unread dot on `Activities`, `Overview`, `Chat`, `Base`, `Expenses`), offline mode toggle (Offline chip shown, cached chat intact, no logout/spinner, Wi-Fi/data restored `1`/`1`), and live theme switching (`Colorful`, `Light`, `Dark`) with zero `ReactNativeJS:E` or `AndroidRuntime:E` errors in `logcat`.

Commands:
```bash
npm run verify:quint                          # typecheck + quint run (all 8 specs)
node verification/scripts/run-quint.mjs --verify  # Apalache symbolic check (--max-steps=4)
npm run verify:traces                         # @firfi/quint-connect ITF replay in Vitest
npm run verify:pbt                            # fast-check PBT suites
npm run verify:edge                           # Edge Function security helper unit tests
```

---

## 5. Mutation-Testing Proof Table (8 / 8 Caught)

Every spec had a deliberate realistic bug injected and checked with `quint run --max-samples=1000 --max-steps=12 --invariant=allInvariants --seed=42`. All 8 were caught cleanly, then restored to the verified green spec.

| Spec | Injected Bug | Result | Detection Time | Repro Seed |
|------|--------------|--------|----------------|------------|
| `expense_splits_settlement.qnt` | Remove `cover_split` cycle guard (**reproduces real 2027-01-02 prod bug!**) | **CAUGHT** (`allInvariants`) | `293ms` | `0xa6d` |
| `voting_lifecycle.qnt` | Allow blind vote read while open & unrevealed | **CAUGHT** (`allInvariants`) | `113ms` | `0x188` |
| `document_access.qnt` | Skip active trip-membership check on `reveal_member_documents` | **CAUGHT** (`allInvariants`) | `91ms` | `0x7a` |
| `offline_mutation_queue.qnt` | Skip queue purge on user switch (cross-user replay leak) | **CAUGHT** (`allInvariants`) | `81ms` | `0x99` |
| `account_lifecycle.qnt` | Drop colliding split on merge instead of summing | **CAUGHT** (`allInvariants`) | `92ms` | `0x2a` |
| `push_notification_dispatch.qnt` | Leak unrevealed mystery title to non-creators | **CAUGHT** (`allInvariants`) | `90ms` | `0x107` |
| `restore_credential_auth.qnt` | Allow non-monotonic `sign_count` replay | **CAUGHT** (`allInvariants`) | `98ms` | `0xc5` |
| `shared_packing_and_recipes.qnt` | Tag pre-existing manual shopping item with `source_recipe_id` | **CAUGHT** (`allInvariants`) | `80ms` | `0x2a` |

---

## 6. Real-Code Reproduction & Remediation Log

### Quint-Discovered Critical Bug: Mutual `cover_split` Cycle (€30 Loss)
- **Found by:** `expense_splits_settlement.qnt` (`invCoveredConsistent` / `invSumConservation`) in 90ms.
- **Reproduced live on dev (`aejywkbkcwyanhyzhrle`):**
  1. Alice creates a 90.00 EUR even 3-way dinner split (Alice 30 settled, Bob 30 open, Carol 30 open).
  2. Carol covers Bob's 30.00 EUR split (Carol owes 60.00 EUR, Bob owes 0.00 EUR `covered_by=carol`).
  3. Bob covers Carol's 60.00 EUR split (Bob's row became `owed=60.00, status='open', covered_by=carol`!).
  4. Carol uncovers Bob's split -> Carol's row deleted (`0 - 30 <= 0`), Bob reset to 30.00 EUR -> **total dropped from 90.00 EUR to 60.00 EUR**.
- **Exact dev proof output:** `REPRO_PROOF: after_cycle_sum=90.00, after_cycle_bob=(covered_by_carol=t, status=open), after_uncover=(alice=30.00, bob=30.00, carol=<NULL>, sum=60.00)`.
- **Fix:** `supabase/migrations/20270102190000_fix_cover_split_cycle.sql` (applied to dev + prod after verifying `chain_or_cycle_rows: 0` across 126 covered prod rows).
- **Post-fix dev proof:** `FIX_PROOF: err1=Cannot cover a member who is already covering another split, err2=Cannot cover another split while your own split is covered, sum_after=90.00`.
- **Regression test:** `supabase/tests/02_expense_splits_and_settlements.sql` + `expense_splits_settlement.qnt`.

### Earlier 2027-01-02 Security & Correctness Fixes (Verified Live)
- **DB Migrations `20270102170000` & `20270102180000` (dev + prod):**
  - Revoked `anon` execute on `merge_account_data`, `get_recipe_linked_lists`, legacy `toggle_roadmap_upvote`, `consume_restore_challenge`; restricted `find_user_by_oauth_identity` to `service_role`.
  - Blocked direct client `INSERT` on `trip_members` and `expenses`.
  - Reconciled drifted trip `member_count` rows (`27 -> 0` on prod).
  - Enforced `auth.uid()` + trip membership in `get_recipe_linked_lists`, `FOR UPDATE` locking on voting/document/cover RPCs, and SSRF allowlist on `upsert_web_push_subscription`.
  - Zero mutable `search_path` functions (`0`), zero duplicate function overloads (`0`), only 4 allowlisted `anon` `SECURITY DEFINER` RPCs.
- **All 14 Edge Functions + `_shared/{constantTimeEqual,env,cors}.ts` (dev + prod):** Identical SHA-256 deployments; 14/14 live smoke tests passed (`403` evil CORS, `401` unauth, `413` oversized body).
- **Client & Shared Package Fixes:** Strict captcha redirect allowlist (`captchaRedirect.test.ts`), auth artifact purge on sign-out/user-switch, Sentry URL redaction & sensitive-screen screenshot stripping (`sentryRedaction.test.ts`), `anon-key-fallback-guard` sweep across `packages/api/src/`, recipe merge ownership fix (`securityAndWorkflows.pbt.test.ts`), `CHAT_SCOPE`/`VOTING_SCOPE` + missing invalidations, `isMutationBusy()` replacements, `sw.js` parity (`guest_upgrade_nudge`, `sleeper_nudge`), midnight-crossing `isActivityHappeningNow`, calendar-overflow rejection in `combineLocalDeadline`, `mmkvStorage.web.ts` typed getters, removed all 3 `as any` casts in `packages/api/src/`, fixed hardcoded colors in `+not-found.tsx`, `EditNoteSheet.tsx`, `SearchInput.tsx`.
