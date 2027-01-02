import { createClient } from 'jsr:@supabase/supabase-js@2';
import { constantTimeEqual } from '../_shared/constantTimeEqual.ts';
import { getServiceRoleKey, getSupabaseUrl, readBoundedText } from '../_shared/env.ts';

const supabase = createClient(
  getSupabaseUrl(),
  getServiceRoleKey(),
  { auth: { persistSession: false } }
);

// Best-effort seeding: this function must never fail the user's signup over a missing
// demo entity, so individual step failures are logged, not thrown. Steps whose result
// feeds a later step already guard on `if (data)` below; this helper additionally logs
// the `error` so a failure (e.g. an RLS/constraint change) is visible in Edge Function
// logs instead of silently vanishing — the trip_messages bug this file used to have
// (direct plaintext insert into a BYTEA column, failing on every call, unnoticed for
// weeks) is exactly the failure mode this guards against.
function logIfError(step: string, error: { message: string } | null): void {
  if (error) console.error(`[create-example-trip] step "${step}" failed:`, error.message);
}

// Constant-time string comparison — same helper as push-notification/index.ts, prevents a
// timing oracle on the shared secret.
function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  // Shared-secret Bearer header auth — uses SHA-256 constant-time compare to avoid length leakage.
  const authHeader = req.headers.get('Authorization');
  const exampleTripSecret = Deno.env.get('CREATE_EXAMPLE_TRIP_SECRET');
  if (!authHeader || !exampleTripSecret || !(await constantTimeEqual(authHeader, `Bearer ${exampleTripSecret}`))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const bodyResult = await readBoundedText(req, 4_096);
  if (!bodyResult.ok) {
    return new Response(bodyResult.reason === 'too_large' ? 'Payload Too Large' : 'Bad Request', {
      status: bodyResult.reason === 'too_large' ? 413 : 400,
    });
  }

  let userId: string;
  try {
    const body = JSON.parse(bodyResult.text);
    userId = typeof body?.user_id === 'string' ? body.user_id.trim() : '';
    if (!userId) throw new Error('missing user_id');
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  // Guard: skip if the user already has a trip (e.g. re-trigger after account link)
  const { count, error: countErr } = await supabase
    .from('trips')
    .select('id', { count: 'exact', head: true })
    .eq('created_by', userId)
    .is('deleted_at', null);
  if (countErr) {
    console.error('[create-example-trip] existing trip count failed:', countErr.message);
    return new Response('Internal Server Error', { status: 500 });
  }
  if ((count ?? 0) > 0) {
    return new Response('Already has trips', { status: 200 });
  }

  // Dates: example trip starts on the 1st of the month 3 months from now, lasts 7 days.
  // setDate(1) MUST run before setMonth() to avoid month-end overflow (e.g. Nov 30 + 3mo -> Mar 2).
  const start = new Date();
  start.setDate(1);
  start.setMonth(start.getMonth() + 3);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const startStr = start.toISOString().split('T')[0];
  const endStr = end.toISOString().split('T')[0];

  // Helper: offset a date string by N days
  function dateOffset(base: string, days: number): string {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  }

  try {
    // 1. Trip
    const { data: trip, error: tripErr } = await supabase
      .from('trips')
      .insert({
        title: 'Barcelona Weekend 🇪🇸',
        description: 'An example trip to explore Vacationist. Edit or delete anything!',
        destination_name: 'Barcelona, Spain',
        destination_slug: 'barcelona-es',
        destination_country_code: 'ES',
        start_date: startStr,
        end_date: endStr,
        budget_per_person: 600,
        base_currency: 'EUR',
        timezone: 'Europe/Madrid',
        status: 'planning',
        // Growth Plan Q4 2026, Phase 0: marks this as the auto-seeded demo trip so
        // the web app's product-funnel analytics (trackFeatureEvent) don't count a
        // user exploring it as real activation. See 20260908120000_add_trips_is_example.sql.
        is_example: true,
        created_by: userId,
      })
      .select('id')
      .single();
    if (tripErr || !trip) throw tripErr ?? new Error('no trip');

    const tripId = trip.id;

    // Step 2 used to explicitly insert the organizer trip_members row here, but
    // public.trips has an AFTER INSERT trigger (on_trip_created -> handle_new_trip(),
    // see 20260511000002_create_trips_members_invites.sql) that already does this for every
    // trip, any caller — the explicit insert above was a redundant duplicate of the exact
    // same (trip_id, user_id) row the trigger had already created moments earlier as part of
    // the INSERT INTO trips statement itself, and it violated trip_members' unique
    // constraint on every single invocation (logIfError swallowed it, so it never broke
    // signup, but it logged a real error on every fresh sign-up). Removed — the trigger
    // already covers this.

    // 3. Activities
    const { data: activities, error: activitiesErr } = await supabase
      .from('activities')
      .insert([
        {
          trip_id: tripId,
          title: 'Sagrada Família',
          description: 'Gaudí\'s iconic basilica — book tickets in advance!',
          category: 'Sightseeing',
          cost_estimate: 26,
          currency: 'EUR',
          activity_date: dateOffset(startStr, 1),
          start_time: '10:00',
          end_time: '12:30',
          status: 'planned',
          voting_open: true,
          reservation_required: true,
          // Showcases the per-person document toggle (v1.39.3) — no activity_documents row is
          // seeded (same deliberate omission as expense_documents/transfer_documents below: a
          // metadata row with no uploaded file would render a document card whose signed-URL
          // fetch 404s), but the toggle itself and its empty-state UI are now visible.
          documents_enabled: true,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Barceloneta Beach',
          description: 'Relax on the beach and grab lunch at a chiringuito.',
          category: 'Beach',
          cost_estimate: 0,
          currency: 'EUR',
          activity_date: dateOffset(startStr, 2),
          start_time: '11:00',
          end_time: '16:00',
          status: 'planned',
          voting_open: true,
          // Explicit false, not omitted: PostgREST's bulk insert derives one shared column
          // list from the union of keys across the whole array (the Sagrada Família row above
          // sets reservation_required and documents_enabled), so any key omitted here becomes an
          // explicit NULL in the generated INSERT — which overrides the column's DEFAULT FALSE
          // and fails the NOT NULL constraint for the entire batch, not just this row. Missing
          // reservation_required/is_business cost new signups every seeded activity AND expense
          // for ~2.5 months (2026-09 to 2026-12-14), and missing documents_enabled broke the
          // activities batch again until 2026-12-17.
          reservation_required: false,
          documents_enabled: false,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Park Güell',
          description: 'Colorful mosaic park with panoramic city views.',
          category: 'Sightseeing',
          cost_estimate: 10,
          currency: 'EUR',
          activity_date: dateOffset(startStr, 3),
          start_time: '09:00',
          end_time: '11:00',
          status: 'planned',
          voting_open: true,
          reservation_required: false,
          documents_enabled: false,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'La Boqueria Market',
          description: 'Famous market — try the fresh fruit and pintxos.',
          category: 'Food',
          cost_estimate: 15,
          currency: 'EUR',
          activity_date: dateOffset(startStr, 0),
          start_time: '09:30',
          end_time: '11:00',
          status: 'planned',
          voting_open: true,
          reservation_required: false,
          documents_enabled: false,
          created_by: userId,
        },
      ])
      .select('id, title');
    logIfError('activities', activitiesErr);

    // 4. Activity note on the first activity
    if (activities && activities.length > 0) {
      const { error } = await supabase.from('activity_notes').insert({
        activity_id: activities[0].id,
        trip_id: tripId,
        created_by: userId,
        content: 'Tip: the morning slot (10:00) has the shortest queues. Skip the audio guide — the app is better.',
      });
      logIfError('activity_notes', error);
    }

    // 5. Accommodations
    {
      const { error } = await supabase.from('accommodations').insert([
        {
          trip_id: tripId,
          title: 'Hotel Arts Barcelona',
          description: '5-star beachfront hotel in the Olympic Port area.',
          price_total: 840,
          currency: 'EUR',
          notes: 'Breakfast included. Check-in from 15:00.',
          status: 'suggested',
          voting_open: true,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Airbnb in El Born',
          description: 'Cozy apartment in the trendy El Born neighbourhood.',
          price_total: 560,
          currency: 'EUR',
          notes: 'Close to Picasso Museum. 4 bedrooms.',
          status: 'suggested',
          voting_open: true,
          created_by: userId,
        },
      ]);
      logIfError('accommodations', error);
    }

    // 6. Transfer flights (outbound + inbound)
    {
      const { error } = await supabase.from('transfer_flights').insert([
        {
          trip_id: tripId,
          title: 'Flight to Barcelona',
          direction: 'outbound',
          airline: 'Vueling',
          departure_airport: 'BER',
          arrival_airport: 'BCN',
          departure_time: `${startStr}T06:30:00+02:00`,
          arrival_time: `${startStr}T09:10:00+02:00`,
          price_per_person: 89,
          currency: 'EUR',
          status: 'suggested',
          voting_open: true,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Return Flight Home',
          direction: 'return',
          airline: 'Vueling',
          departure_airport: 'BCN',
          arrival_airport: 'BER',
          departure_time: `${endStr}T18:45:00+02:00`,
          arrival_time: `${endStr}T21:20:00+02:00`,
          price_per_person: 94,
          currency: 'EUR',
          status: 'suggested',
          voting_open: true,
          created_by: userId,
        },
      ]);
      logIfError('transfer_flights', error);
    }

    // 7. Transfer vehicle (carpool from airport to hotel)
    const { data: vehicle, error: vehicleErr } = await supabase
      .from('transfer_vehicles')
      .insert({
        trip_id: tripId,
        title: 'Carpool — Airport to Hotel',
        direction: 'outbound',
        notes: 'Fits 5 people. Meet at Arrivals exit B after luggage pickup.',
        created_by: userId,
      })
      .select('id')
      .single();
    logIfError('transfer_vehicles', vehicleErr);

    if (vehicle) {
      const { error } = await supabase.from('transfer_vehicle_passengers').insert({
        vehicle_id: vehicle.id,
        trip_id: tripId,
        user_id: userId,
        is_driver: true,
      });
      logIfError('transfer_vehicle_passengers', error);
    }

    // 8. Transfer rental (car for day trips)
    {
      const { error } = await supabase.from('transfer_rentals').insert({
        trip_id: tripId,
        title: 'Rental Car — Montserrat Day Trip',
        company: 'Europcar',
        pickup_location: 'BCN Airport Terminal 2',
        dropoff_location: 'BCN Airport Terminal 2',
        pickup_date: dateOffset(startStr, 2),
        dropoff_date: dateOffset(startStr, 3),
        price_total: 75,
        currency: 'EUR',
        notes: 'Compact class. Booking includes GPS and full insurance.',
        created_by: userId,
      });
      logIfError('transfer_rentals', error);
    }

    // 8b. Transfer public transport (train day trip) + a passenger, so a new user can see the
    // passenger list and the passenger-gated cost behaviour (v1.34.1 task 4).
    {
      const { data: pt, error } = await supabase.from('transfer_public_transport').insert({
        trip_id: tripId,
        title: 'Day Trip to Girona by Train',
        company: 'Renfe',
        departure_location: 'Barcelona Sants',
        arrival_location: 'Girona',
        departure_time: `${dateOffset(startStr, 4)}T08:00:00+02:00`,
        arrival_time: `${dateOffset(startStr, 4)}T09:10:00+02:00`,
        booking_reference: 'RENFE-7X29KQ',
        price_total: 18,
        currency: 'EUR',
        external_url: 'https://www.renfe.com',
        notes: 'Round-trip tickets. Seat reservation not required.',
        created_by: userId,
      })
        .select('id')
        .single();
      logIfError('transfer_public_transport', error);

      if (pt) {
        const { error: paxErr } = await supabase.from('transfer_public_transport_passengers').insert({
          public_transport_id: pt.id,
          trip_id: tripId,
          user_id: userId,
        });
        logIfError('transfer_public_transport_passengers', paxErr);
      }
    }

    // 9. Shopping list + items
    const { data: list, error: listErr } = await supabase
      .from('shopping_lists')
      .insert({
        trip_id: tripId,
        title: 'Groceries & Snacks',
        created_by: userId,
      })
      .select('id')
      .single();
    logIfError('shopping_lists', listErr);

    if (list) {
      const { error } = await supabase.from('shopping_items').insert([
        { shopping_list_id: list.id, title: 'Sunscreen SPF 50', quantity: 2, unit: 'bottle', created_by: userId },
        { shopping_list_id: list.id, title: 'Reusable water bottles', quantity: 4, unit: 'pcs', created_by: userId },
        { shopping_list_id: list.id, title: 'Snacks for the flight', quantity: 1, unit: 'bag', created_by: userId },
      ]);
      logIfError('shopping_items', error);
    }

    // 10. Recipe
    const { data: recipe, error: recipeErr } = await supabase
      .from('recipes')
      .insert({
        trip_id: tripId,
        title: 'Picnic Tortilla Española',
        description: 'Classic Spanish omelette — perfect for a beach picnic.',
        servings: 4,
        created_by: userId,
      })
      .select('id')
      .single();
    logIfError('recipes', recipeErr);

    if (recipe) {
      const { error } = await supabase.from('recipe_ingredients').insert([
        { recipe_id: recipe.id, title: 'Eggs', quantity: 6, unit: 'pcs' },
        { recipe_id: recipe.id, title: 'Potatoes', quantity: 500, unit: 'g' },
        { recipe_id: recipe.id, title: 'Olive oil', quantity: 100, unit: 'ml' },
        { recipe_id: recipe.id, title: 'Onion', quantity: 1, unit: 'pcs' },
        { recipe_id: recipe.id, title: 'Salt', quantity: null, unit: null },
      ]);
      logIfError('recipe_ingredients', error);
    }

    // 11. Expenses
    //
    // "Airport transfer" is deliberately flagged is_business — this is what makes the
    // Business summary header action appear at all (gated on useHasBusinessExpenses(tripId)),
    // so without it the whole business-expense feature is invisible in the demo trip.
    // The fourth expense (accommodation) exists purely so the Balances category donut renders
    // four slices instead of three — a near-empty ring reads worse than no chart at all.
    //
    // Not seeded here: expense_documents / transfer_documents. Both point at private Storage
    // objects, and a metadata row with no uploaded file would render a document card whose
    // signed-URL fetch 404s — worse than showing nothing. Seeding them for real would mean
    // uploading placeholder bytes per new signup, which the Tech Lead decided against (Storage
    // cost on every signup) — deliberate omission, not an oversight.
    const { data: expenses, error: expensesErr } = await supabase
      .from('expenses')
      .insert([
        {
          trip_id: tripId,
          title: 'Airport transfer',
          description: 'Taxi from BCN airport to the apartment — receipt kept for reimbursement.',
          amount: 32,
          currency: 'EUR',
          exchange_rate: 1,
          converted_amount: 32,
          related_type: 'transport',
          is_business: true,
          paid_by: userId,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Group dinner — El Xampanyet',
          description: 'Tapas and cava for the whole group after the first day of sightseeing.',
          amount: 120,
          currency: 'EUR',
          exchange_rate: 1,
          converted_amount: 120,
          related_type: 'manual',
          // Explicit false, not omitted — see reservation_required comment on the activities
          // insert above: the "Airport transfer" row above sets is_business, so an omitted key
          // here becomes an explicit NULL (overriding DEFAULT FALSE) and fails the NOT NULL
          // constraint for the whole batch, not just this row.
          is_business: false,
          paid_by: userId,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Sagrada Família tickets',
          description: 'Timed-entry tickets booked in advance for the whole group.',
          amount: 52,
          currency: 'EUR',
          exchange_rate: 1,
          converted_amount: 52,
          related_type: 'activity',
          is_business: false,
          paid_by: userId,
          created_by: userId,
        },
        {
          trip_id: tripId,
          title: 'Apartment cleaning fee',
          description: 'One-time cleaning fee charged by the host on arrival.',
          amount: 45,
          currency: 'EUR',
          exchange_rate: 1,
          converted_amount: 45,
          related_type: 'accommodation',
          is_business: false,
          paid_by: userId,
          created_by: userId,
        },
      ])
      .select('id, amount');
    logIfError('expenses', expensesErr);

    // Add expense splits (just the creator for now — a solo example)
    if (expenses) {
      for (const exp of expenses) {
        const { error } = await supabase.from('expense_splits').insert({
          expense_id: exp.id,
          user_id: userId,
          amount_owed: exp.amount,
          status: 'open',
        });
        logIfError('expense_splits', error);
      }
    }

    // 12. Private packing items
    {
      const { error } = await supabase.from('packing_items').insert([
        { trip_id: tripId, user_id: userId, category: 'Documents', title: 'Passport',          is_packed: false },
        { trip_id: tripId, user_id: userId, category: 'Documents', title: 'Travel insurance',  is_packed: false },
        { trip_id: tripId, user_id: userId, category: 'Clothes',   title: 'Swimwear',          is_packed: false },
        { trip_id: tripId, user_id: userId, category: 'Clothes',   title: 'Light jacket',      is_packed: false },
        { trip_id: tripId, user_id: userId, category: 'Tech',      title: 'Phone charger',     is_packed: true  },
        { trip_id: tripId, user_id: userId, category: 'Tech',      title: 'EU travel adapter', is_packed: false },
        { trip_id: tripId, user_id: userId, category: 'Toiletries', title: 'Sunscreen SPF 50', is_packed: false },
      ]);
      logIfError('packing_items', error);
    }

    // 13. Shared packing item (who_has — the most interesting type)
    {
      const { error } = await supabase.from('shared_packing_items').insert({
        trip_id: tripId,
        title: 'First-aid kit',
        item_type: 'who_has',
        notes: 'Does anyone have one to bring?',
        created_by: userId,
      });
      logIfError('shared_packing_items', error);
    }

    // 14. Lost & Found case
    {
      const { error } = await supabase.from('lost_found_cases').insert({
        trip_id: tripId,
        created_by: userId,
        case_type: 'lost_unknown',
        title: 'Blue water bottle',
        description: 'Left behind at La Boqueria — 1L Nalgene, blue with a sticker on it. If anyone picks it up please let us know!',
        is_resolved: false,
      });
      logIfError('lost_found_cases', error);
    }

    // 15. Trip note
    {
      const { error } = await supabase.from('trip_notes').insert({
        trip_id: tripId,
        created_by: userId,
        title: 'Welcome to your example trip!',
        description: 'This trip was created automatically so you can explore every feature of Vacationist. Feel free to edit, vote, add expenses, and invite friends. Delete this trip whenever you\'re ready.',
      });
      logIfError('trip_notes', error);
    }

    // 16. Trip chat messages — seeded via the seed_trip_message RPC (service-role-only,
    // see 20260727110000_lock_down_trip_messages_rls.sql), which encrypts the text
    // before insert. trip_messages.text is BYTEA; a direct `.from('trip_messages')
    // .insert(...)` with a plain string here would (a) no longer be possible at all
    // now that trip_messages RLS denies direct writes, and (b) previously failed
    // silently on every call once the column became BYTEA, because this insert's
    // `error` was never checked — new users got zero example chat messages with no
    // logged failure. Both are fixed by routing through the RPC and checking `error`.
    for (const text of [
      'Welcome to the trip chat! Every trip has one — perfect for quick questions and updates without leaving the app.',
      'Once your friends join via the invite link, they can chat here too. Try it out!',
    ]) {
      const { error } = await supabase.rpc('seed_trip_message', {
        p_trip_id: tripId,
        p_user_id: userId,
        p_text: text,
      });
      logIfError('trip_messages', error);
    }

    return new Response(JSON.stringify({ trip_id: tripId }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('create-example-trip error:', err);
    return new Response('Internal Server Error', { status: 500 });
  }
});
