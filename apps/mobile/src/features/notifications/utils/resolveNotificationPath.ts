import type { Notification } from '@vacationist/types';

export function resolveNotificationPath(
  notification: Pick<Notification, 'type' | 'trip_id' | 'related_type'> & { related_id?: string | null }
): string | null {
  const { type, trip_id, related_type, related_id } = notification;

  // review_nudge is handled before this function is called (opens the global
  // StoreRatingSheet via useStoreRatingSheetStore) — it does not navigate to
  // a screen, so it has no path of its own here.

  // trip_deleted routes to home regardless of trip_id — the trip no longer exists
  if (type === 'trip_deleted') return '/(tabs)';

  // Document expiry reminders can be trip-independent (trip_id = NULL) and always
  // route to Profile where Travel Documents live.
  if (type === 'reminder' && related_type?.startsWith('doc_expiry_')) {
    return '/(tabs)/profile';
  }

  if (!trip_id) return null;

  const highlight = related_id ? `&highlightId=${related_id}` : '';

  switch (type) {
    case 'new_activity':
    case 'schedule_change':
    case 'activity_note':
      return `/trip/${trip_id}?tab=Activities${highlight}`;
    case 'vote_finalized':
    case 'vote_update':
      if (related_type === 'accommodation') return `/trip/${trip_id}?tab=Base${highlight}`;
      if (related_type === 'transfer_flight') return `/trip/${trip_id}?tab=Transfer${highlight}`;
      return `/trip/${trip_id}?tab=Activities${highlight}`;
    case 'expense_change':
      return `/trip/${trip_id}?tab=Expenses${highlight}`;
    case 'expense_settlement':
      return related_id
        ? `/trip/${trip_id}/settlement-receipt?receiptId=${related_id}`
        : `/trip/${trip_id}?tab=Expenses`;
    case 'new_member':
    case 'member_left':
      return `/trip/${trip_id}?tab=Settings`;
    case 'reminder':
      if (related_type === 'expense_reminder') return `/trip/${trip_id}?tab=Expenses`;
      if (related_type === 'activity_reminder') return `/trip/${trip_id}?tab=Activities${highlight}`;
      if (related_type === 'voting_deadline_activity') return `/trip/${trip_id}?tab=Activities${highlight}`;
      if (related_type === 'voting_deadline_accommodation') return `/trip/${trip_id}?tab=Base${highlight}`;
      if (related_type === 'voting_deadline_flight') return `/trip/${trip_id}?tab=Transfer${highlight}`;
      // Guest Conversion batch (v1.40.0), Item 4 — routes to the Profile tab (where
      // GuestUpgradeBanner already lives) rather than the trip itself, since the action
      // this nudge asks for (upgrade the account) isn't on the trip screen.
      if (related_type === 'guest_upgrade_nudge') return '/(tabs)/profile';
      // Growth Loop batch (v1.41.0), Item 2.4 — the CTA is "create your first trip," not
      // this nudge's FK-only trip_id (the user's most-recently-joined trip, unrelated to
      // the action).
      if (related_type === 'sleeper_nudge') return '/trip/create';
      return `/trip/${trip_id}`;
    case 'document_access_request':
      return '/(tabs)/profile';
    // Recipient here is the organizer who made the request — the "View Documents" action
    // lives on the trip's Settings tab, unlike document_access_request (routed above),
    // whose recipient is the member who still needs to respond, on their Profile tab.
    case 'document_access_granted':
      return `/trip/${trip_id}?tab=Settings`;
    case 'lost_found':
      return `/trip/${trip_id}?tab=Stuff${highlight}`;
    case 'shared_packing':
      return `/trip/${trip_id}?tab=Stuff&stuffSegment=shared${related_id ? `&sharedItemId=${related_id}` : ''}`;
    case 'new_chat_message':
      return `/trip/${trip_id}?tab=Chat`;
    default:
      return `/trip/${trip_id}`;
  }
}
