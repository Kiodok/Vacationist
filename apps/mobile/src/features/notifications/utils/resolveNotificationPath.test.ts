import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import { resolveNotificationPath } from './resolveNotificationPath';
import type { Notification } from '@vacationist/types';

type Input = Pick<Notification, 'type' | 'trip_id' | 'related_type'> & { related_id?: string | null };

const TRIP = 'trip-abc';
const RECEIPT = 'receipt-uuid-123';

function n(type: Notification['type'], related_type: string | null = null, related_id?: string | null): Input {
  return { type, trip_id: TRIP, related_type, related_id };
}

describe('web and native reminder navigation', () => {
  const sw = readFileSync(new URL('../../../../public/sw.js', import.meta.url), 'utf8');
  const webPath = runInNewContext(sw + '\nresolvePath', { self: { addEventListener() {} } });
  it.each(['doc_expiry_trip_expired', 'doc_expiry_trip_during', 'doc_expiry_trip_window',
    'doc_expiry_standalone_expired', 'doc_expiry_standalone_soon', 'activity_reminder',
    'expense_reminder', 'voting_deadline_activity', 'voting_deadline_accommodation',
    'voting_deadline_flight', 'guest_upgrade_nudge', 'sleeper_nudge', 'trip'])('routes %s consistently', (relatedType) => {
    const tripId = relatedType.includes('standalone') ? null : TRIP;
    const native = resolveNotificationPath({ type: 'reminder', trip_id: tripId, related_type: relatedType });
    if (relatedType.startsWith('doc_expiry_')) expect(native).toBe('/(tabs)/profile');
    expect(webPath({ type: 'reminder', tripId, relatedType })).toBe(native?.replace('/(tabs)', ''));
  });
});

describe('resolveNotificationPath', () => {
  it('returns null when trip_id is empty string', () => {
    expect(resolveNotificationPath({ type: 'new_activity', trip_id: '', related_type: null })).toBeNull();
  });

  it('routes new_activity to Activities tab', () => {
    expect(resolveNotificationPath(n('new_activity'))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  it('routes schedule_change to Activities tab', () => {
    expect(resolveNotificationPath(n('schedule_change'))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  it('routes vote_finalized with accommodation related_type to Base tab', () => {
    expect(resolveNotificationPath(n('vote_finalized', 'accommodation'))).toBe(`/trip/${TRIP}?tab=Base`);
  });

  it('routes vote_finalized with activity related_type to Activities tab', () => {
    expect(resolveNotificationPath(n('vote_finalized', 'activity'))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  it('routes vote_finalized with null related_type to Activities tab', () => {
    expect(resolveNotificationPath(n('vote_finalized', null))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  it('routes vote_update with accommodation related_type to Base tab', () => {
    expect(resolveNotificationPath(n('vote_update', 'accommodation'))).toBe(`/trip/${TRIP}?tab=Base`);
  });

  it('routes vote_update with non-accommodation related_type to Activities tab', () => {
    expect(resolveNotificationPath(n('vote_update', 'activity'))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  it('routes expense_change to Expenses tab', () => {
    expect(resolveNotificationPath(n('expense_change'))).toBe(`/trip/${TRIP}?tab=Expenses`);
  });

  it('routes new_member to Settings tab', () => {
    expect(resolveNotificationPath(n('new_member'))).toBe(`/trip/${TRIP}?tab=Settings`);
  });

  it('routes reminder to trip root (no tab)', () => {
    expect(resolveNotificationPath(n('reminder'))).toBe(`/trip/${TRIP}`);
  });

  it('routes reminder with review_nudge related_type to trip root (tap is intercepted before this is called)', () => {
    expect(resolveNotificationPath(n('reminder', 'review_nudge'))).toBe(`/trip/${TRIP}`);
  });

  describe('activity_reminder', () => {
    it('routes reminder with activity_reminder related_type to Activities tab', () => {
      expect(resolveNotificationPath(n('reminder', 'activity_reminder'))).toBe(`/trip/${TRIP}?tab=Activities`);
    });

    it('routes reminder with activity_reminder related_type and related_id to Activities tab with highlight', () => {
      const activityId = 'activity-uuid-456';
      expect(resolveNotificationPath(n('reminder', 'activity_reminder', activityId))).toBe(
        `/trip/${TRIP}?tab=Activities&highlightId=${activityId}`,
      );
    });

    it('routes reminder with expense_reminder related_type to Expenses tab (not overridden)', () => {
      expect(resolveNotificationPath(n('reminder', 'expense_reminder'))).toBe(`/trip/${TRIP}?tab=Expenses`);
    });
  });

  it('routes reminder with sleeper_nudge related_type to trip creation', () => {
    expect(resolveNotificationPath(n('reminder', 'sleeper_nudge'))).toBe('/trip/create');
  });

  it('routes doc_expiry reminders to profile even when trip_id is null', () => {
    expect(resolveNotificationPath({ type: 'reminder', trip_id: null, related_type: 'doc_expiry_standalone_expired' })).toBe('/(tabs)/profile');
    expect(resolveNotificationPath({ type: 'reminder', trip_id: null, related_type: 'doc_expiry_standalone_soon' })).toBe('/(tabs)/profile');
    expect(resolveNotificationPath(n('reminder', 'doc_expiry_trip_window'))).toBe('/(tabs)/profile');
    expect(resolveNotificationPath(n('reminder', 'doc_expiry_trip_expired'))).toBe('/(tabs)/profile');
  });

  it('routes trip_invite to trip root (already a member by the time this exists)', () => {
    expect(resolveNotificationPath(n('trip_invite'))).toBe(`/trip/${TRIP}`);
  });

  it('routes document_access_request to profile tab (no trip_id in path)', () => {
    expect(resolveNotificationPath(n('document_access_request'))).toBe('/(tabs)/profile');
  });

  it('routes document_access_granted to Settings tab (recipient is the requesting organizer)', () => {
    expect(resolveNotificationPath(n('document_access_granted'))).toBe(`/trip/${TRIP}?tab=Settings`);
  });

  it('routes vote_finalized to trip root when no related_type matches accommodation', () => {
    expect(resolveNotificationPath(n('vote_finalized', 'flight'))).toBe(`/trip/${TRIP}?tab=Activities`);
  });

  describe('shared_packing', () => {
    it('routes to Stuff tab with stuffSegment=shared when related_id is present', () => {
      expect(resolveNotificationPath(n('shared_packing', null, RECEIPT))).toBe(
        `/trip/${TRIP}?tab=Stuff&stuffSegment=shared&sharedItemId=${RECEIPT}`,
      );
    });

    it('routes to Stuff tab with stuffSegment=shared when related_id is null', () => {
      expect(resolveNotificationPath(n('shared_packing', null, null))).toBe(
        `/trip/${TRIP}?tab=Stuff&stuffSegment=shared`,
      );
    });

    it('routes to Stuff tab with stuffSegment=shared when related_id is undefined', () => {
      expect(resolveNotificationPath(n('shared_packing'))).toBe(
        `/trip/${TRIP}?tab=Stuff&stuffSegment=shared`,
      );
    });
  });

  describe('expense_settlement', () => {
    it('routes to settlement-receipt screen when related_id is present', () => {
      expect(resolveNotificationPath(n('expense_settlement', null, RECEIPT))).toBe(
        `/trip/${TRIP}/settlement-receipt?receiptId=${RECEIPT}`,
      );
    });

    it('falls back to Expenses tab when related_id is null', () => {
      expect(resolveNotificationPath(n('expense_settlement', null, null))).toBe(
        `/trip/${TRIP}?tab=Expenses`,
      );
    });

    it('falls back to Expenses tab when related_id is undefined', () => {
      expect(resolveNotificationPath(n('expense_settlement'))).toBe(
        `/trip/${TRIP}?tab=Expenses`,
      );
    });

    it('returns null when trip_id is empty', () => {
      expect(resolveNotificationPath({ type: 'expense_settlement', trip_id: '', related_type: null, related_id: RECEIPT })).toBeNull();
    });
  });
});
