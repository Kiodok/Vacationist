export const TRIP_STATUS = ['planning', 'active', 'completed', 'archived'] as const;
export type TripStatus = (typeof TRIP_STATUS)[number];

export const MEMBER_ROLE = ['organizer', 'participant', 'guest'] as const;
export type MemberRole = (typeof MEMBER_ROLE)[number];

export const VOTE_TYPE = ['must_do', 'like', 'open', 'skip', 'group_blocker'] as const;
export type VoteType = (typeof VOTE_TYPE)[number];

export const ACTIVITY_STATUS = ['planned', 'reserved', 'completed', 'skipped'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUS)[number];

export const ACCOMMODATION_STATUS = ['suggested', 'requested', 'reserved', 'booked', 'completed'] as const;
export type AccommodationStatus = (typeof ACCOMMODATION_STATUS)[number];

// The expense "category". The first five predate v1.39.0; the last six (food_drink … souvenirs) have
// no entity counterpart, so cost-summary precedence treats them like `manual`/`shopping`. The value
// list is ALSO enforced by the expenses CHECK constraint and by create/update_expense_with_splits
// (20260920100000) — keep all three in sync.
export const EXPENSE_RELATED_TYPE = [
  'accommodation',
  'activity',
  'transport',
  'shopping',
  'manual',
  'food_drink',
  'groceries',
  'fuel_parking',
  'tickets_entry',
  'health',
  'souvenirs',
] as const;
export type ExpenseRelatedType = (typeof EXPENSE_RELATED_TYPE)[number];

export const EXPENSE_SPLIT_METHOD = ['even', 'exact', 'shares', 'cover'] as const;
export type ExpenseSplitMethod = (typeof EXPENSE_SPLIT_METHOD)[number];

export const EXPENSE_SPLIT_STATUS = ['open', 'settled'] as const;
export type ExpenseSplitStatus = (typeof EXPENSE_SPLIT_STATUS)[number];

export const SHOPPING_ITEM_STATUS = ['open', 'bought'] as const;
export type ShoppingItemStatus = (typeof SHOPPING_ITEM_STATUS)[number];

// Currency is now DB-driven (public.currency_catalog), not a compile-time literal union —
// the whole point of Phase 15's multi-currency support is that the supported currency list
// changes (a currency added/removed from the daily FX feed, e.g. a country adopting the
// euro) without an app deploy. Client currency pickers fetch the live list via
// useCurrencies() (apps/mobile/src/features/currencies/hooks) instead of iterating a
// hardcoded array. Authoritative validation lives in the create/update_expense_with_splits
// RPCs (checked against currency_catalog.is_active); Zod only checks the ISO-4217 shape —
// see createExpenseSchema / createTripSchema in schemas.ts.
export type Currency = string;

export const NOTIFICATION_TYPE = [
  'new_activity',
  'vote_update',
  'expense_change',
  'new_member',
  'schedule_change',
  'reminder',
  'vote_finalized',
  'document_access_request',
  'lost_found',
  'shared_packing',
  'activity_note',
  'expense_settlement',
  'trip_deleted',
  'member_left',
  'new_chat_message',
  'document_access_granted',
  'trip_invite',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPE)[number];

export const SHARED_PACKING_ITEM_TYPE = ['i_got_it', 'who_has', 'everyone'] as const;
export type SharedPackingItemType = (typeof SHARED_PACKING_ITEM_TYPE)[number];

export const LOST_FOUND_CASE_TYPE = ['lost_unknown', 'lost_known', 'found_unknown', 'found_owner_known'] as const;
export type LostFoundCaseType = (typeof LOST_FOUND_CASE_TYPE)[number];

export const TRANSFER_FLIGHT_STATUS = ['suggested', 'booked', 'completed'] as const;
export type TransferFlightStatus = (typeof TRANSFER_FLIGHT_STATUS)[number];

export const TRANSFER_DIRECTION = ['outbound', 'return', 'outbound-return'] as const;
export type TransferDirection = (typeof TRANSFER_DIRECTION)[number];

export const DOCUMENT_TYPE = ['passport', 'id_card'] as const;
export type DocumentType = (typeof DOCUMENT_TYPE)[number];

export const ACCESS_REQUEST_DURATION = [15, 30, 60] as const;
export type AccessRequestDuration = (typeof ACCESS_REQUEST_DURATION)[number];

export const SUPPORTED_LOCALES = ['en', 'de'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const HIGHLIGHT_FORMAT = ['square', 'story'] as const;
export type HighlightFormat = (typeof HIGHLIGHT_FORMAT)[number];

export const SHARE_CARD_MODE = ['highlights', 'votes'] as const;
export type ShareCardMode = (typeof SHARE_CARD_MODE)[number];

export const ROADMAP_STATUS = ['idea', 'planned', 'in_progress', 'shipped'] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUS)[number];

export const ROADMAP_REQUEST_STATUS = ['pending', 'approved', 'rejected'] as const;
export type RoadmapRequestStatus = (typeof ROADMAP_REQUEST_STATUS)[number];
