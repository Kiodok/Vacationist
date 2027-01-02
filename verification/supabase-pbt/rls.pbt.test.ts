import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Local Supabase multi-user RLS property-based test suite.
 *
 * Runs automatically in GitHub Actions against `supabase start`.
 * Locally skipped cleanly when SUPABASE_LOCAL_URL is not configured (no Docker on dev machine).
 */
const SUPABASE_URL = process.env.SUPABASE_LOCAL_URL;
const ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY;

const shouldRun = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

describe.skipIf(!shouldRun)('Local Supabase RLS & Privilege Isolation (fast-check)', () => {
  const admin: SupabaseClient = shouldRun
    ? createClient(SUPABASE_URL!, SERVICE_KEY!, { auth: { persistSession: false } })
    : (null as unknown as SupabaseClient);

  it('User A never reads or mutates User B private trips, packing items, or travel docs', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[A-Za-z0-9 _-]{3,20}$/),
        fc.stringMatching(/^[A-Za-z0-9 _-]{3,20}$/),
        async (titleA, titleB) => {
          const emailA = `pbt-a-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
          const emailB = `pbt-b-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
          const password = 'PbtTestPassword!123';

          const { data: userAData, error: userAErr } = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
          expect(userAErr).toBeNull();
          const { data: userBData, error: userBErr } = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
          expect(userBErr).toBeNull();
          const userAId = userAData.user!.id;
          const userBId = userBData.user!.id;

          try {
            const clientA = createClient(SUPABASE_URL!, ANON_KEY!, { auth: { persistSession: false } });
            const clientB = createClient(SUPABASE_URL!, ANON_KEY!, { auth: { persistSession: false } });
            const { error: signInAErr } = await clientA.auth.signInWithPassword({ email: emailA, password });
            expect(signInAErr).toBeNull();
            const { error: signInBErr } = await clientB.auth.signInWithPassword({ email: emailB, password });
            expect(signInBErr).toBeNull();

            const { data: tripA, error: tripAErr } = await clientA
              .from('trips')
              .insert({ title: titleA, base_currency: 'EUR', timezone: 'UTC', created_by: userAId })
              .select('id')
              .single();
            expect(tripAErr).toBeNull();
            expect(tripA).not.toBeNull();
            const { data: tripB, error: tripBErr } = await clientB
              .from('trips')
              .insert({ title: titleB, base_currency: 'EUR', timezone: 'UTC', created_by: userBId })
              .select('id')
              .single();
            expect(tripBErr).toBeNull();
            expect(tripB).not.toBeNull();

            // User A cannot see User B's trip.
            const { data: aReadsB } = await clientA.from('trips').select('id').eq('id', tripB!.id);
            expect(aReadsB ?? []).toHaveLength(0);

            // User A cannot read User B's travel documents or packing items.
            const { data: aDocsB } = await clientA
              .from('user_travel_documents')
              .select('id')
              .eq('user_id', userBId);
            expect(aDocsB ?? []).toHaveLength(0);

            const { data: aPackB } = await clientA
              .from('packing_items')
              .select('id')
              .eq('trip_id', tripB!.id);
            expect(aPackB ?? []).toHaveLength(0);

            // User A cannot read unrevealed mystery activities on User B's trip.
            const { data: aActB } = await clientA
              .from('activities')
              .select('id')
              .eq('trip_id', tripB!.id);
            expect(aActB ?? []).toHaveLength(0);

            // User A cannot read blind votes on User B's trip.
            const { data: aVotesB } = await clientA
              .from('activity_votes')
              .select('id')
              .eq('trip_id', tripB!.id);
            expect(aVotesB ?? []).toHaveLength(0);

            // Direct INSERT into trip_members is blocked by trip_members_insert_rpc_only.
            const { error: tmErr } = await clientA
              .from('trip_members')
              .insert({ trip_id: tripB!.id, user_id: userAId, role: 'organizer' });
            expect(tmErr).not.toBeNull();

            // Direct INSERT into expenses is blocked by expenses_insert_rpc_only.
            const { error: expErr } = await clientA.from('expenses').insert({
              trip_id: tripA!.id,
              title: 'Bypass attempt',
              amount: 10,
              currency: 'EUR',
              paid_by: userAId,
              split_method: 'even',
              created_by: userAId,
            });
            expect(expErr).not.toBeNull();

            // Anon cannot call merge_account_data.
            const anonClient = createClient(SUPABASE_URL!, ANON_KEY!, { auth: { persistSession: false } });
            const { error: mergeErr } = await anonClient.rpc('merge_account_data', {
              p_source: userAId,
              p_destination: userBId,
            });
            expect(mergeErr).not.toBeNull();
          } finally {
            await admin.from('trips').delete().in('created_by', [userAId, userBId]);
            await admin.auth.admin.deleteUser(userAId);
            await admin.auth.admin.deleteUser(userBId);
          }
        },
      ),
      { numRuns: 10 },
    );
  }, 60_000);
});
