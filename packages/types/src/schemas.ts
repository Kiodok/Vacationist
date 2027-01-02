import { z } from 'zod';
import { SUPPORTED_LOCALES, TRIP_STATUS, ACTIVITY_STATUS, ACCOMMODATION_STATUS, EXPENSE_RELATED_TYPE, EXPENSE_SPLIT_METHOD, SHOPPING_ITEM_STATUS, TRANSFER_FLIGHT_STATUS, TRANSFER_DIRECTION, DOCUMENT_TYPE, SHARED_PACKING_ITEM_TYPE, LOST_FOUND_CASE_TYPE, HIGHLIGHT_FORMAT, ROADMAP_STATUS } from './enums';
import type { VOTE_TYPE } from './enums';

// Structural ISO-4217 shape check only — Currency is DB-driven (public.currency_catalog),
// so Zod can't validate membership against a compile-time list. Authoritative validation
// (is this currency active/known?) happens inside the create/update_expense_with_splits RPCs.
export const currencyCodeSchema = z.string().length(3).regex(/^[A-Z]{3}$/, 'Must be a 3-letter ISO 4217 currency code');

// Timezones are no longer user-selectable (v1.39.0): times are floating wall-clock digits and the only
// consumers of a stored zone are the server-side reminder cron and analytics. The value is filled in
// silently from the device (`expo-localization`), so this only checks it looks like an IANA name — the DB
// column has no CHECK either, and an unknown name falls back to Europe/Berlin in the reminder query.
export const timezoneSchema = z.string().min(1).max(64);

export const userSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  email: z.string().email().nullable(),
  avatar_url: z.string().url().nullable(),
  locale: z.enum(SUPPORTED_LOCALES),
  timezone: timezoneSchema,
  is_guest: z.boolean(),
  created_at: z.string(),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  avatar_url: z.string().url().max(2048).nullable().optional(),
  locale: z.enum(SUPPORTED_LOCALES).optional(),
  timezone: timezoneSchema.optional(),
  preferred_currency: currencyCodeSchema.nullable().optional(),
  show_store_badges: z.boolean().optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// --- Trip schemas ---

/** Trip description limit (was 1000). There is no DB constraint on `trips.description` (plain TEXT). */
export const TRIP_DESCRIPTION_MAX_LENGTH = 5000;

/** Trip destination name/slug limit — matches CHECK constraints in 20261219100000_add_trip_destination.sql. */
export const TRIP_DESTINATION_MAX_LENGTH = 120;

const httpsUrlSchema = z
  .string()
  .max(2048)
  .refine((v) => v.startsWith('https://'), { message: 'URL must start with https://' });

export const linkPreviewSchema = z.object({
  url: httpsUrlSchema,
  title: z.string().max(200).nullable(),
  description: z.string().max(300).nullable(),
  image_url: httpsUrlSchema.nullable(),
  site_name: z.string().max(100).nullable(),
  fetched_at: z.string().max(64),
});

export type LinkPreviewInput = z.infer<typeof linkPreviewSchema>;

const nullableDateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

export const createTripSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(TRIP_DESCRIPTION_MAX_LENGTH).optional(),
  destination_name: z.string().trim().max(TRIP_DESTINATION_MAX_LENGTH).nullable().optional(),
  destination_slug: z.string().trim().max(TRIP_DESTINATION_MAX_LENGTH).nullable().optional(),
  destination_country_code: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
  start_date: nullableDateStringSchema.optional(),
  end_date: nullableDateStringSchema.optional(),
  budget_per_person: z.number().positive().nullable().optional(),
  base_currency: currencyCodeSchema,
  timezone: timezoneSchema,
}).superRefine((data, ctx) => {
  const start = data.start_date ?? null;
  const end = data.end_date ?? null;
  if (start && !end) {
    ctx.addIssue({ code: 'custom', message: 'Please set an end date or clear the start date', path: ['end_date'] });
  } else if (!start && end) {
    ctx.addIssue({ code: 'custom', message: 'Please set a start date or clear the end date', path: ['start_date'] });
  } else if (start && end && end < start) {
    ctx.addIssue({ code: 'custom', message: 'End date must be on or after start date', path: ['end_date'] });
  }
});

export const updateTripSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  description: z.string().max(TRIP_DESCRIPTION_MAX_LENGTH).nullable().optional(),
  destination_name: z.string().trim().max(TRIP_DESTINATION_MAX_LENGTH).nullable().optional(),
  destination_slug: z.string().trim().max(TRIP_DESTINATION_MAX_LENGTH).nullable().optional(),
  destination_country_code: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
  start_date: nullableDateStringSchema.optional(),
  end_date: nullableDateStringSchema.optional(),
  budget_per_person: z.number().positive().nullable().optional(),
  base_currency: currencyCodeSchema.optional(),
  timezone: timezoneSchema.optional(),
  status: z.enum(TRIP_STATUS).optional(),
}).superRefine((data, ctx) => {
  const hasStartProp = data.start_date !== undefined;
  const hasEndProp = data.end_date !== undefined;
  if (!hasStartProp && !hasEndProp) return;
  const start = data.start_date ?? null;
  const end = data.end_date ?? null;
  if (hasStartProp && hasEndProp) {
    if (start && !end) {
      ctx.addIssue({ code: 'custom', message: 'Please set an end date or clear the start date', path: ['end_date'] });
    } else if (!start && end) {
      ctx.addIssue({ code: 'custom', message: 'Please set a start date or clear the end date', path: ['start_date'] });
    } else if (start && end && end < start) {
      ctx.addIssue({ code: 'custom', message: 'End date must be on or after start date', path: ['end_date'] });
    }
  }
});

export type CreateTripInput = z.infer<typeof createTripSchema>;
export type UpdateTripInput = z.infer<typeof updateTripSchema>;

// --- Activity schemas ---

export const ACTIVITY_CATEGORIES = [
  'sightseeing',
  'food',
  'nightlife',
  'outdoors',
  'culture',
  'shopping',
  'relaxation',
  'sport',
  'transport',
  'other',
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const createActivitySchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  category: z.string().max(100).optional(),
  cost_estimate: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
  external_url: httpsUrlSchema.nullable().optional(),
  maps_url: httpsUrlSchema.nullable().optional(),
  link_preview: linkPreviewSchema.nullable().optional(),
  reservation_required: z.boolean().optional(),
  auto_close: z.boolean().optional(),
  blind_voting: z.boolean().optional(),
  voting_closes_at: z.string().datetime({ offset: true }).nullable().optional(),
  is_mystery: z.boolean().optional(),
  mystery_hint: z.string().max(200).nullable().optional(),
  mystery_reveal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  mystery_reveal_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).nullable().optional(),
  documents_enabled: z.boolean().optional(),
});

export const updateActivitySchema = createActivitySchema.partial().extend({
  status: z.enum(ACTIVITY_STATUS).optional(),
});

export function createActivitySchemaForTrip(tripStartDate: string | null, tripEndDate: string | null) {
  return createActivitySchema.superRefine((data, ctx) => {
    if (!data.activity_date) return;
    if (!tripStartDate || !tripEndDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'Set trip dates first to schedule an activity on a specific day',
        path: ['activity_date'],
      });
      return;
    }
    if (data.activity_date < tripStartDate || data.activity_date > tripEndDate) {
      ctx.addIssue({
        code: 'custom',
        message: `Date must be within the trip dates (${tripStartDate} – ${tripEndDate})`,
        path: ['activity_date'],
      });
    }
  });
}

export function updateActivitySchemaForTrip(tripStartDate: string | null, tripEndDate: string | null) {
  return updateActivitySchema.superRefine((data, ctx) => {
    if (!data.activity_date) return;
    if (!tripStartDate || !tripEndDate) {
      ctx.addIssue({
        code: 'custom',
        message: 'Set trip dates first to schedule an activity on a specific day',
        path: ['activity_date'],
      });
      return;
    }
    if (data.activity_date < tripStartDate || data.activity_date > tripEndDate) {
      ctx.addIssue({
        code: 'custom',
        message: `Date must be within the trip dates (${tripStartDate} – ${tripEndDate})`,
        path: ['activity_date'],
      });
    }
  });
}

export type CreateActivityInput = z.infer<typeof createActivitySchema>;
export type UpdateActivityInput = z.infer<typeof updateActivitySchema>;

// --- Accommodation schemas ---

export const createAccommodationSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  price_total: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  is_business: z.boolean().optional(),
  external_url: httpsUrlSchema.nullable().optional(),
  maps_url: httpsUrlSchema.nullable().optional(),
  link_preview: linkPreviewSchema.nullable().optional(),
  notes: z.string().max(500).optional(),
  auto_close: z.boolean().optional(),
  blind_voting: z.boolean().optional(),
  voting_closes_at: z.string().datetime({ offset: true }).nullable().optional(),
  check_in_date: z.string().optional(),
  check_out_date: z.string().optional(),
});

export const updateAccommodationSchema = createAccommodationSchema.partial().extend({
  status: z.enum(ACCOMMODATION_STATUS).optional(),
  check_in_date: z.string().optional(),
  check_out_date: z.string().optional(),
});

// --- Shared note content schema (activity + accommodation notes) ---
// Matches the 1–1000 char CHECK constraint on both *_notes tables.

export const noteContentSchema = z.object({
  content: z.string().min(1, 'Content is required').max(1000),
});

export type NoteContentInput = z.infer<typeof noteContentSchema>;

export const createAccommodationNoteSchema = noteContentSchema;

export const updateAccommodationNoteSchema = noteContentSchema;

export type CreateAccommodationInput = z.infer<typeof createAccommodationSchema>;
export type UpdateAccommodationInput = z.infer<typeof updateAccommodationSchema>;
export type CreateAccommodationNoteInput = z.infer<typeof createAccommodationNoteSchema>;
export type UpdateAccommodationNoteInput = z.infer<typeof updateAccommodationNoteSchema>;

// --- Expense schemas ---

export const splitEntrySchema = z.object({
  user_id: z.string().uuid(),
  amount: z.number().nonnegative().optional(),
  shares: z.number().int().positive().optional(),
});

export type SplitEntry = z.infer<typeof splitEntrySchema>;

export const createExpenseSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  amount: z.number().positive(),
  currency: currencyCodeSchema,
  paid_by: z.string().uuid(),
  related_type: z.enum(EXPENSE_RELATED_TYPE),
  related_id: z.string().uuid().nullable().optional(),
  split_method: z.enum(EXPENSE_SPLIT_METHOD),
  splits: z.array(splitEntrySchema).min(1),
  is_business: z.boolean().optional(),
  // `amount` is the grand total (bill + tip); tip_amount is the portion of it that was tip. The RPC
  // enforces 0 <= tip <= amount, so the form's read-only Total can never disagree with what's stored.
  tip_amount: z.number().nonnegative().optional(),
  // v1.39.6: floating wall-clock digits (`YYYY-MM-DDTHH:mm`), not a real UTC instant — same
  // convention as transfer_flights.departure_time etc. (floating-wall-clock-times skill). Omitted
  // = the RPC defaults to NOW().
  created_at: z.string().optional(),
});

// currency was added in Phase 15 (multi-currency support) — editing an expense can now
// also correct its currency, re-freezing the exchange rate at edit time (see
// update_expense_with_splits in supabase/migrations/20260809100006_update_expense_rpcs_fx.sql).
// related_type and description became editable in v1.33.0 (see
// 20260901100000_add_expense_description_and_category_edit.sql) — both optional here since the
// RPC treats an omitted value as "keep existing", but the app always sends the current value on
// every edit submit (this is a full-replace update, not a partial patch).
export const updateExpenseWithSplitsSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  amount: z.number().positive(),
  currency: currencyCodeSchema,
  paid_by: z.string().uuid(),
  related_type: z.enum(EXPENSE_RELATED_TYPE).optional(),
  split_method: z.enum(EXPENSE_SPLIT_METHOD),
  splits: z.array(splitEntrySchema).min(1),
  is_business: z.boolean().optional(),
  // Omitted = the RPC keeps the stored tip (clamped to the new amount); the app always sends it.
  tip_amount: z.number().nonnegative().optional(),
  // v1.39.6: see createExpenseSchema's created_at — same floating convention. Omitted = unchanged.
  created_at: z.string().optional(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseWithSplitsInput = z.infer<typeof updateExpenseWithSplitsSchema>;

// v1.39.2 task 2: once any non-payer split is settled, amount/currency/tip/paid_by/
// split_method/splits are locked (EditExpenseSheet's hasSettledSplit) — only these fields
// stay editable, via update_expense_metadata (which never touches expense_splits).
export const updateExpenseMetadataSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  related_type: z.enum(EXPENSE_RELATED_TYPE).optional(),
  is_business: z.boolean().optional(),
  // v1.39.6: see createExpenseSchema's created_at — same floating convention. Omitted = unchanged.
  // This is the path used once a non-payer split is settled, and created_at must stay editable
  // there too (it's metadata, not a locked money field).
  created_at: z.string().optional(),
});

export type UpdateExpenseMetadataInput = z.infer<typeof updateExpenseMetadataSchema>;

// --- Shopping schemas ---

export const createShoppingListSchema = z.object({
  title: z.string().min(1).max(100),
});

export const updateShoppingListSchema = z.object({
  title: z.string().min(1).max(100),
});

export type CreateShoppingListInput = z.infer<typeof createShoppingListSchema>;
export type UpdateShoppingListInput = z.infer<typeof updateShoppingListSchema>;

export const createShoppingItemSchema = z.object({
  title: z.string().min(1).max(100),
});

export const updateShoppingItemSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  quantity: z.number().nonnegative().nullable().optional(),
  unit: z.string().max(50).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  status: z.enum(SHOPPING_ITEM_STATUS).optional(),
  position: z.number().int().nonnegative().optional(),
});

export type CreateShoppingItemInput = z.infer<typeof createShoppingItemSchema>;
export type UpdateShoppingItemInput = z.infer<typeof updateShoppingItemSchema>;

// --- Recipe schemas ---

export const createRecipeSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(1000).nullable().optional(),
  servings: z.number().int().positive(),
});

export const updateRecipeSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  description: z.string().max(1000).nullable().optional(),
  servings: z.number().int().positive().optional(),
});

export const createRecipeIngredientSchema = z.object({
  title: z.string().min(1).max(100),
  quantity: z.number().nonnegative().nullable().optional(),
  unit: z.string().max(50).nullable().optional(),
});

export const updateRecipeIngredientSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  quantity: z.number().nonnegative().nullable().optional(),
  unit: z.string().max(50).nullable().optional(),
  sort_order: z.number().int().nonnegative().optional(),
});

export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;
export type UpdateRecipeInput = z.infer<typeof updateRecipeSchema>;
export type CreateRecipeIngredientInput = z.infer<typeof createRecipeIngredientSchema>;
export type UpdateRecipeIngredientInput = z.infer<typeof updateRecipeIngredientSchema>;

// --- Prework schemas ---

export const preworkFilterSchema = z.object({
  label: z.string().min(1).max(100),
  weight: z.number().int().min(1).max(100),
});

export const upsertPreworkPreferencesSchema = z.object({
  filters: z.array(preworkFilterSchema).refine(
    (filters) => {
      if (filters.length === 0) return true;
      const sum = filters.reduce((acc, f) => acc + f.weight, 0);
      return sum <= 100;
    },
    { message: 'Total credits must not exceed 100' }
  ).refine(
    (filters) => filters.every((f) => f.weight >= 1),
    { message: 'Every filter must have at least 1 credit' }
  ),
});

export const createPreworkTopicSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(500).nullable().optional(),
  seeded_labels: z.array(z.string().min(1).max(100)).max(20).optional(),
});

export const updatePreworkTopicSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  description: z.string().max(500).nullable().optional(),
  seeded_labels: z.array(z.string().min(1).max(100)).max(20).optional(),
});

export type PreworkFilterInput = z.infer<typeof preworkFilterSchema>;
export type UpsertPreworkPreferencesInput = z.infer<typeof upsertPreworkPreferencesSchema>;
export type CreatePreworkTopicInput = z.infer<typeof createPreworkTopicSchema>;
export type UpdatePreworkTopicInput = z.infer<typeof updatePreworkTopicSchema>;

// --- Transfer schemas ---

const flightBaseSchema = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  direction: z.enum(TRANSFER_DIRECTION),
  airline: z.string().max(100).optional(),
  departure_airport: z.string().max(100).optional(),
  arrival_airport: z.string().max(100).optional(),
  departure_time: z.string().nullable().optional(),
  arrival_time: z.string().nullable().optional(),
  return_departure_airport: z.string().max(100).optional(),
  return_arrival_airport: z.string().max(100).optional(),
  return_departure_time: z.string().nullable().optional(),
  return_arrival_time: z.string().nullable().optional(),
  price_per_person: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  is_business: z.boolean().optional(),
  external_url: httpsUrlSchema.nullable().optional(),
  notes: z.string().max(500).optional(),
  auto_close: z.boolean().optional(),
  voting_closes_at: z.string().datetime({ offset: true }).nullable().optional(),
});

export const createTransferFlightSchema = flightBaseSchema.superRefine((data, ctx) => {
  if (data.departure_time && data.arrival_time && data.arrival_time < data.departure_time) {
    ctx.addIssue({ code: 'custom', message: 'Arrival cannot be before departure', path: ['arrival_time'] });
  }
  if (data.direction === 'outbound-return') {
    if (data.return_departure_time && data.arrival_time && data.return_departure_time < data.arrival_time) {
      ctx.addIssue({ code: 'custom', message: 'Return departure cannot be before outbound arrival', path: ['return_departure_time'] });
    }
    if (data.return_departure_time && data.return_arrival_time && data.return_arrival_time < data.return_departure_time) {
      ctx.addIssue({ code: 'custom', message: 'Return arrival cannot be before return departure', path: ['return_arrival_time'] });
    }
  }
});

export const updateTransferFlightSchema = flightBaseSchema.partial().extend({
  status: z.enum(TRANSFER_FLIGHT_STATUS).optional(),
}).superRefine((data, ctx) => {
  if (data.departure_time && data.arrival_time && data.arrival_time < data.departure_time) {
    ctx.addIssue({ code: 'custom', message: 'Arrival cannot be before departure', path: ['arrival_time'] });
  }
  if (data.direction === 'outbound-return') {
    if (data.return_departure_time && data.arrival_time && data.return_departure_time < data.arrival_time) {
      ctx.addIssue({ code: 'custom', message: 'Return departure cannot be before outbound arrival', path: ['return_departure_time'] });
    }
    if (data.return_departure_time && data.return_arrival_time && data.return_arrival_time < data.return_departure_time) {
      ctx.addIssue({ code: 'custom', message: 'Return arrival cannot be before return departure', path: ['return_arrival_time'] });
    }
  }
});

export const bookTransferFlightSchema = z.object({
  // For a one-way flight this is the only number; for `direction === 'outbound-return'` it's the
  // outbound number and `return_flight_number` holds the return leg. Both optional — booking
  // never blocks on flight numbers (they're often filled in later from the airline email).
  flight_number: z.string().max(20).optional(),
  return_flight_number: z.string().max(20).optional(),
  booking_reference: z.string().max(50).optional(),
});

export type CreateTransferFlightInput = z.infer<typeof createTransferFlightSchema>;
export type UpdateTransferFlightInput = z.infer<typeof updateTransferFlightSchema>;
export type BookTransferFlightInput = z.infer<typeof bookTransferFlightSchema>;

export const createTransferVehicleSchema = z.object({
  title: z.string().min(1).max(100),
  direction: z.enum(TRANSFER_DIRECTION),
  notes: z.string().max(500).optional(),
});

export const updateTransferVehicleSchema = createTransferVehicleSchema.partial();

export type CreateTransferVehicleInput = z.infer<typeof createTransferVehicleSchema>;
export type UpdateTransferVehicleInput = z.infer<typeof updateTransferVehicleSchema>;

export const createTransferRentalSchema = z.object({
  title: z.string().min(1).max(100),
  company: z.string().max(100).optional(),
  pickup_location: z.string().max(200).optional(),
  dropoff_location: z.string().max(200).optional(),
  pickup_date: z.string().nullable().optional(),
  dropoff_date: z.string().nullable().optional(),
  booking_reference: z.string().max(50).optional(),
  price_total: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  is_business: z.boolean().optional(),
  external_url: httpsUrlSchema.nullable().optional(),
  notes: z.string().max(500).optional(),
});

export const updateTransferRentalSchema = createTransferRentalSchema.partial();

export type CreateTransferRentalInput = z.infer<typeof createTransferRentalSchema>;
export type UpdateTransferRentalInput = z.infer<typeof updateTransferRentalSchema>;

export const createTransferPublicTransportSchema = z.object({
  title: z.string().min(1).max(100),
  company: z.string().max(100).optional(),
  departure_location: z.string().max(200).optional(),
  arrival_location: z.string().max(200).optional(),
  departure_time: z.string().nullable().optional(),
  arrival_time: z.string().nullable().optional(),
  booking_reference: z.string().max(50).optional(),
  price_total: z.number().nonnegative().nullable().optional(),
  currency: currencyCodeSchema,
  is_business: z.boolean().optional(),
  external_url: httpsUrlSchema.nullable().optional(),
  notes: z.string().max(500).optional(),
});

export const updateTransferPublicTransportSchema = createTransferPublicTransportSchema.partial();

export type CreateTransferPublicTransportInput = z.infer<typeof createTransferPublicTransportSchema>;
export type UpdateTransferPublicTransportInput = z.infer<typeof updateTransferPublicTransportSchema>;

// --- Invite schemas ---

const INVITE_EXPIRY = ['1h', '24h', '7d'] as const;

export const createInviteSchema = z.object({
  expires_in: z.enum(INVITE_EXPIRY),
  max_uses: z.number().int().positive().nullable().optional(),
});

export type InviteExpiry = (typeof INVITE_EXPIRY)[number];
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const inviteUsersToTripSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(20),
});

export type InviteUsersToTripInput = z.infer<typeof inviteUsersToTripSchema>;

// --- Travel document schemas ---

export const upsertTravelDocumentSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPE),
  full_legal_name: z.string().min(1, 'Required').max(200),
  document_number: z.string().min(1, 'Required').max(50),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
    .nullable()
    .optional(),
  nationality: z
    .string()
    .length(2, 'Must be a 2-letter ISO country code')
    .toUpperCase()
    .nullable()
    .optional(),
  issuing_country: z
    .string()
    .length(2, 'Must be a 2-letter ISO country code')
    .toUpperCase()
    .nullable()
    .optional(),
  expiry_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
    .nullable()
    .optional(),
  notes: z.string().max(500).nullable().optional(),
});

export type UpsertTravelDocumentInput = z.infer<typeof upsertTravelDocumentSchema>;

export const createDocumentAccessRequestSchema = z.object({
  trip_id: z.string().uuid(),
  duration_minutes: z
    .number()
    .refine((v): v is 15 | 30 | 60 => [15, 30, 60].includes(v), {
      message: 'Duration must be 15, 30, or 60 minutes',
    }),
});

export type CreateDocumentAccessRequestInput = z.infer<typeof createDocumentAccessRequestSchema>;

// --- Notification preference schemas ---

export const updateNotificationPreferencesSchema = z.object({
  new_activity:    z.boolean().optional(),
  vote_update:     z.boolean().optional(),
  expense_change:  z.boolean().optional(),
  new_member:      z.boolean().optional(),
  schedule_change: z.boolean().optional(),
  reminder:          z.boolean().optional(),
  lost_found:        z.boolean().optional(),
  shared_packing:    z.boolean().optional(),
  activity_reminder: z.boolean().optional(),
  new_chat_message:  z.boolean().optional(),
});

export type UpdateNotificationPreferencesInput = z.infer<typeof updateNotificationPreferencesSchema>;

// --- Trip note schemas ---

export const createTripNoteSchema = z.object({
  title: z.string().min(1, 'Title is required').max(100),
  description: z.string().max(1000).nullable().optional(),
});

export const updateTripNoteSchema = z.object({
  title: z.string().min(1, 'Title is required').max(100).optional(),
  description: z.string().max(1000).nullable().optional(),
  is_done: z.boolean().optional(),
});

export type CreateTripNoteInput = z.infer<typeof createTripNoteSchema>;
export type UpdateTripNoteInput = z.infer<typeof updateTripNoteSchema>;

// --- Trip message schemas ---

export const createTripMessageSchema = z.object({
  text: z.string().min(1, 'Message is required').max(2000),
});

export const updateTripMessageSchema = z.object({
  text: z.string().min(1, 'Message is required').max(2000),
});

export type CreateTripMessageInput = z.infer<typeof createTripMessageSchema>;
export type UpdateTripMessageInput = z.infer<typeof updateTripMessageSchema>;

// --- Activity note schemas (aliases of the shared note content schema) ---

export const createActivityNoteSchema = noteContentSchema;

export const updateActivityNoteSchema = noteContentSchema;

export type CreateActivityNoteInput = z.infer<typeof createActivityNoteSchema>;
export type UpdateActivityNoteInput = z.infer<typeof updateActivityNoteSchema>;

// --- Packing item schemas (private) ---

export const createPackingItemSchema = z.object({
  category: z.string().min(1).max(100),
  title: z.string().min(1).max(100),
  notes: z.string().max(500).nullable().optional(),
});

export const updatePackingItemSchema = z.object({
  category: z.string().min(1).max(100).optional(),
  title: z.string().min(1).max(100).optional(),
  is_packed: z.boolean().optional(),
  notes: z.string().max(500).nullable().optional(),
  sort_order: z.number().int().nonnegative().optional(),
});

export type CreatePackingItemInput = z.infer<typeof createPackingItemSchema>;
export type UpdatePackingItemInput = z.infer<typeof updatePackingItemSchema>;

export type CreatePackingItemVariables = { tripId: string; input: CreatePackingItemInput };
export type UpdatePackingItemVariables = { itemId: string; tripId: string; input: UpdatePackingItemInput };
export type DeletePackingItemVariables = { itemId: string; tripId: string };
export type CopyPackingListVariables = { sourceTripId: string; targetTripId: string };

// --- Shared packing item schemas ---

export const createSharedPackingItemSchema = z.object({
  title: z.string().min(1).max(100),
  item_type: z.enum(SHARED_PACKING_ITEM_TYPE),
  notes: z.string().max(500).nullable().optional(),
});

export const updateSharedPackingItemSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  notes: z.string().max(500).nullable().optional(),
});

export type CreateSharedPackingItemInput = z.infer<typeof createSharedPackingItemSchema>;
export type UpdateSharedPackingItemInput = z.infer<typeof updateSharedPackingItemSchema>;

export type CreateSharedPackingItemVariables = { tripId: string; input: CreateSharedPackingItemInput };
export type UpdateSharedPackingItemVariables = { itemId: string; tripId: string; input: UpdateSharedPackingItemInput };
export type ClaimSharedPackingItemVariables = { itemId: string; tripId: string };
export type UnclaimSharedPackingItemVariables = { itemId: string; tripId: string };
export type DeleteSharedPackingItemVariables = { itemId: string; tripId: string };

// --- Lost & Found schemas ---

export const createLostFoundCaseSchema = z.object({
  case_type: z.enum(LOST_FOUND_CASE_TYPE),
  title: z.string().min(1).max(100),
  description: z.string().max(1000).nullable().optional(),
  target_user: z.string().uuid().nullable().optional(),
});

export type CreateLostFoundCaseInput = z.infer<typeof createLostFoundCaseSchema>;

export const updateLostFoundCaseSchema = z.object({
  title: z.string().min(1).max(100).optional(),
  description: z.string().max(1000).nullable().optional(),
  case_type: z.enum(LOST_FOUND_CASE_TYPE).optional(),
  target_user: z.string().uuid().nullable().optional(),
});
export type UpdateLostFoundCaseInput = z.infer<typeof updateLostFoundCaseSchema>;

export type CreateLostFoundCaseVariables = { tripId: string; input: CreateLostFoundCaseInput };
export type UpdateLostFoundCaseVariables = { caseId: string; tripId: string; input: UpdateLostFoundCaseInput };
export type ResolveLostFoundCaseVariables = { caseId: string; tripId: string };
export type UnresolveLostFoundCaseVariables = { caseId: string; tripId: string };
export type DeleteLostFoundCaseVariables = { caseId: string; tripId: string };

// --- Mutation variable types ---
// These carry all context needed for offline mutation replay (no closure dependencies).

export type UpdateTripVariables = { tripId: string; input: UpdateTripInput };

export type CreateActivityVariables = { tripId: string; input: CreateActivityInput };
export type UpdateActivityVariables = { activityId: string; tripId: string; input: UpdateActivityInput };
export type DeleteActivityVariables = { activityId: string; tripId: string };
export type CloseActivityVotingVariables = { activityId: string; tripId: string };
export type ReopenActivityVotingVariables = { activityId: string; tripId: string };
export type RevealActivityVotesVariables = { activityId: string; tripId: string };
export type RevealMysteryActivityVariables = { activityId: string; tripId: string };
export type CastActivityVoteVariables = { vote: (typeof VOTE_TYPE)[number]; activityId: string; tripId: string };
export type RemoveActivityVoteVariables = { activityId: string; tripId: string };
export type CastAccommodationVoteVariables = { vote: (typeof VOTE_TYPE)[number]; accommodationId: string; tripId: string };
export type RemoveAccommodationVoteVariables = { accommodationId: string; tripId: string };
export type CreateAccommodationVariables = { tripId: string; input: CreateAccommodationInput };
export type UpdateAccommodationVariables = { accommodationId: string; tripId: string; input: UpdateAccommodationInput };
export type DeleteAccommodationVariables = { accommodationId: string; tripId: string };
export type BookAccommodationVariables = { accommodationId: string; tripId: string };
export type UnbookAccommodationVariables = { accommodationId: string; tripId: string };
export type CloseAccommodationVotingVariables = { accommodationId: string; tripId: string };
export type ReopenAccommodationVotingVariables = { accommodationId: string; tripId: string };
export type RevealAccommodationVotesVariables = { accommodationId: string; tripId: string };
export type CastTransferFlightVoteVariables = { vote: (typeof VOTE_TYPE)[number]; flightId: string; tripId: string };
export type RemoveTransferFlightVoteVariables = { flightId: string; tripId: string };

// --- Transfer mutation variables ---
export type CreateTransferFlightVariables = { tripId: string; input: CreateTransferFlightInput };
export type UpdateTransferFlightVariables = { flightId: string; tripId: string; input: UpdateTransferFlightInput };
export type DeleteTransferFlightVariables = { flightId: string; tripId: string };
export type CloseTransferFlightVotingVariables = { flightId: string; tripId: string };
export type ReopenTransferFlightVotingVariables = { flightId: string; tripId: string };
export type BookTransferFlightVariables = { flightId: string; tripId: string; input: BookTransferFlightInput };
export type CreateTransferVehicleVariables = { tripId: string; input: CreateTransferVehicleInput };
export type UpdateTransferVehicleVariables = { vehicleId: string; tripId: string; input: UpdateTransferVehicleInput };
export type DeleteTransferVehicleVariables = { vehicleId: string; tripId: string };
export type CreateTransferRentalVariables = { tripId: string; input: CreateTransferRentalInput };
export type UpdateTransferRentalVariables = { rentalId: string; tripId: string; input: UpdateTransferRentalInput };
export type DeleteTransferRentalVariables = { rentalId: string; tripId: string };

export type CreateTransferPublicTransportVariables = { tripId: string; input: CreateTransferPublicTransportInput };
export type UpdateTransferPublicTransportVariables = { publicTransportId: string; tripId: string; input: UpdateTransferPublicTransportInput };
export type DeleteTransferPublicTransportVariables = { publicTransportId: string; tripId: string };
export type AddPublicTransportPassengerVariables = { publicTransportId: string; tripId: string; userId: string };
export type RemovePublicTransportPassengerVariables = { publicTransportId: string; tripId: string; userId: string };

// --- Expense mutation variables ---
// `id` on the three create-variables below is a CLIENT-generated UUID (v1.39.0). Minting it in the
// variables — not on the server — is what makes an offline create addressable: the optimistic row, the
// persisted queue entry and the replayed insert all share one id, so follow-up edits/deletes/child
// creates queued behind it (an item in an offline-created list) target a row the server will really have.
// Optional only so legacy queue entries persisted by an older build still replay.
export type CreateExpenseVariables = { tripId: string; input: CreateExpenseInput; id?: string };
export type UpdateExpenseWithSplitsVariables = { expenseId: string; tripId: string; input: UpdateExpenseWithSplitsInput };
export type UpdateExpenseMetadataVariables = { expenseId: string; tripId: string; input: UpdateExpenseMetadataInput };
export type ArchiveExpenseVariables = { expenseId: string; tripId: string };
export type UnarchiveExpenseVariables = { expenseId: string; tripId: string };
export type SettleExpenseSplitVariables = { splitId: string; expenseId: string; tripId: string };
export type UnsettleExpenseSplitVariables = { splitId: string; expenseId: string; tripId: string };
export type CoverSplitVariables = { splitId: string; expenseId: string; tripId: string };
export type UncoverSplitVariables = { splitId: string; expenseId: string; tripId: string };
export type SettleAllExpensesVariables = { tripId: string };

// --- Shopping list mutation variables ---
export type CreateShoppingListVariables = { tripId: string; input: CreateShoppingListInput; id?: string };
export type UpdateShoppingListVariables = { listId: string; tripId: string; input: UpdateShoppingListInput };
export type ArchiveShoppingListVariables = { listId: string; tripId: string };
export type UnarchiveShoppingListVariables = { listId: string; tripId: string };
export type DeleteShoppingListVariables = { listId: string; tripId: string };

// --- Shopping item mutation variables ---
export type CreateShoppingItemVariables = { listId: string; tripId: string; input: CreateShoppingItemInput; id?: string };
export type UpdateShoppingItemVariables = { itemId: string; listId: string; tripId: string; input: UpdateShoppingItemInput };
export type UpdateShoppingItemGlobalVariables = { itemId: string; tripId: string; input: UpdateShoppingItemInput };
export type DeleteShoppingItemVariables = { itemId: string; listId: string; tripId: string };

// --- Trip note mutation variables ---
export type CreateTripNoteVariables = { tripId: string; input: CreateTripNoteInput };
export type UpdateTripNoteVariables = { noteId: string; tripId: string; input: UpdateTripNoteInput };
export type DeleteTripNoteVariables = { noteId: string; tripId: string };
export type ToggleTripNoteDoneVariables = { noteId: string; tripId: string; isDone: boolean };

// --- Trip message mutation variables ---
export type CreateTripMessageVariables = { tripId: string; input: CreateTripMessageInput; localId?: string };
export type UpdateTripMessageVariables = { messageId: string; tripId: string; input: UpdateTripMessageInput };
export type DeleteTripMessageVariables = { messageId: string; tripId: string };

// --- Notification mutation variables ---
export type MarkNotificationReadVariables = { notificationId: string };
export type MarkAllNotificationsReadVariables = { tripId?: string };
export type DeleteNotificationVariables = { notificationId: string; tripId?: string };
export type DeleteAllNotificationsVariables = { tripId?: string };

// --- Trip highlight sharing (client-side MMKV persistence) ---

export const highlightSelectionSchema = z.object({
  accommodationId: z.string().nullable(),
  activityIds: z.array(z.string()),
  flightIds: z.array(z.string()),
  vehicleIds: z.array(z.string()),
  rentalIds: z.array(z.string()),
  recipeIds: z.array(z.string()),
  showMembers: z.boolean(),
  showStats: z.boolean(),
  showShoppingStat: z.boolean(),
});

export type HighlightSelection = z.infer<typeof highlightSelectionSchema>;

export const persistedHighlightSelectionSchema = z.object({
  v: z.literal(1),
  format: z.enum(HIGHLIGHT_FORMAT),
  selection: highlightSelectionSchema,
});

export type PersistedHighlightSelection = z.infer<typeof persistedHighlightSelectionSchema>;

// --- Web Push (v1.34.0 item 1 — Phase 12) ---

export const webPushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  p256dhKey: z.string().min(1),
  authKey: z.string().min(1),
  userAgent: z.string().optional(),
});

export type WebPushSubscriptionInput = z.infer<typeof webPushSubscriptionSchema>;

// --- Android Restore Credentials / Zero-Tap Sign-In (Phase 17) ---
// The registration/authentication option blobs and the browser responses are all opaque
// WebAuthn JSON strings — validated as non-empty strings here, parsed only in the Edge Function.

export const restoreRegistrationOptionsResponseSchema = z.object({
  registrationJson: z.string().min(1),
});

export const restoreRegistrationVerifySchema = z.object({
  registrationResponseJson: z.string().min(1),
});

export const restoreAuthenticationOptionsResponseSchema = z.object({
  authenticationJson: z.string().min(1),
});

export const restoreAuthenticationVerifySchema = z.object({
  assertionResponseJson: z.string().min(1),
});

export const restoreAuthenticationVerifyResponseSchema = z.object({
  tokenHash: z.string().min(1),
});

export type RestoreAuthenticationVerifyResponse = z.infer<typeof restoreAuthenticationVerifyResponseSchema>;

// --- Public Feature Roadmap (v1.43.0) ---

export const ROADMAP_TITLE_MAX_LENGTH = 120;
export const ROADMAP_DESCRIPTION_MAX_LENGTH = 4000;
export const ROADMAP_VERSION_MAX_LENGTH = 32;

const roadmapSingleLineTitleSchema = z
  .string()
  .transform((v) => v.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1).max(ROADMAP_TITLE_MAX_LENGTH));

const roadmapOptionalSingleLineTitleSchema = z
  .string()
  .transform((v) => v.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim())
  .transform((v) => (v.length === 0 ? null : v))
  .pipe(z.string().max(ROADMAP_TITLE_MAX_LENGTH).nullable());

const roadmapOptionalDescriptionSchema = z
  .string()
  .transform((v) => v.trim())
  .transform((v) => (v.length === 0 ? null : v))
  .pipe(z.string().max(ROADMAP_DESCRIPTION_MAX_LENGTH).nullable());

export const submitFeatureRequestSchema = z.object({
  title: roadmapSingleLineTitleSchema,
  description: z.string().trim().min(1).max(ROADMAP_DESCRIPTION_MAX_LENGTH),
  requester_email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254)
    .optional()
    .or(z.literal('')),
  locale: z.enum(SUPPORTED_LOCALES).default('en'),
  /** Honeypot field — always empty for real users. */
  website: z.string().optional(),
});

export type SubmitFeatureRequestInput = z.infer<typeof submitFeatureRequestSchema>;

export const createRoadmapFeatureSchema = z.object({
  title: roadmapSingleLineTitleSchema,
  description: z.string().trim().min(1).max(ROADMAP_DESCRIPTION_MAX_LENGTH),
  title_de: roadmapOptionalSingleLineTitleSchema.nullable().optional(),
  description_de: roadmapOptionalDescriptionSchema.nullable().optional(),
  status: z.enum(ROADMAP_STATUS).default('idea'),
  target_version: z.string().trim().max(ROADMAP_VERSION_MAX_LENGTH).nullable().optional(),
  sort_order: z.number().int().min(-10000).max(10000).optional(),
});

export type CreateRoadmapFeatureInput = z.infer<typeof createRoadmapFeatureSchema>;

export const updateRoadmapFeatureSchema = z.object({
  title: roadmapSingleLineTitleSchema.optional(),
  description: z.string().trim().min(1).max(ROADMAP_DESCRIPTION_MAX_LENGTH).optional(),
  title_de: roadmapOptionalSingleLineTitleSchema.nullable().optional(),
  description_de: roadmapOptionalDescriptionSchema.nullable().optional(),
  status: z.enum(ROADMAP_STATUS).optional(),
  target_version: z.string().trim().max(ROADMAP_VERSION_MAX_LENGTH).nullable().optional(),
  sort_order: z.number().int().min(-10000).max(10000).optional(),
});

export type UpdateRoadmapFeatureInput = z.infer<typeof updateRoadmapFeatureSchema>;

// Open-web calculator → Vacationist trip import payload (v1.43.3)
export const calculatorImportBudgetSchema = z.object({
  v: z.literal(1),
  source: z.literal('budget'),
  title: z.string().trim().max(100).optional(),
  currency: currencyCodeSchema,
  travelers: z.number().int().min(1).max(100),
  nights: z.number().int().min(1).max(365),
  budget_per_person: z.number().finite().positive().max(1_000_000),
  total_budget: z.number().finite().positive().max(100_000_000),
  categories: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(40),
        label: z.string().trim().min(1).max(80),
        amount: z.number().finite().nonnegative().max(100_000_000),
      }),
    )
    .max(20),
  buffer_percent: z.number().finite().min(0).max(100).optional(),
});

export const calculatorImportSplitSchema = z.object({
  v: z.literal(1),
  source: z.literal('split'),
  title: z.string().trim().max(100).optional(),
  currency: currencyCodeSchema,
  people: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
  expenses: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        amount: z.number().finite().positive().max(10_000_000),
        paidBy: z.string().trim().min(1).max(60),
        splitAmong: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
      }),
    )
    .min(1)
    .max(50),
  settlements: z
    .array(
      z.object({
        from: z.string().trim().min(1).max(60),
        to: z.string().trim().min(1).max(60),
        amount: z.number().finite().positive().max(10_000_000),
      }),
    )
    .max(50)
    .optional(),
  budget_per_person: z.number().finite().positive().max(1_000_000).optional(),
});

export const calculatorImportSchema = z.discriminatedUnion('source', [
  calculatorImportBudgetSchema,
  calculatorImportSplitSchema,
]);

export type BudgetCalculatorImportPayload = z.infer<typeof calculatorImportBudgetSchema>;
export type SplitCalculatorImportPayload = z.infer<typeof calculatorImportSplitSchema>;
export type CalculatorImportPayload = z.infer<typeof calculatorImportSchema>;
